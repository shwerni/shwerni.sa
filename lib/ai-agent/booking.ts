import "server-only";

// shwerni ai agent: the booking tools' logic. free times come from the website's own queries
// (getConsultantAvailableTimes for a day's list, isBookableSlot for one slot), the price from
// quoteBooking (the same as Pay), and prepareBooking saves a draft with that price. nothing here
// creates an order or a payment link: that is the confirm endpoint (lib/ai-agent/confirm.ts)

// prisma data
import { isBookableSlot } from "@/data/booking/slots";
import { resolveConsultantPricing } from "@/data/event";
import { getConsultantAvailableTimes } from "@/data/consultant";
import { getFinanceConfig } from "@/data/admin/settings/finance";
import { getAgentBookableConsultant } from "@/data/ai-agent/consultants";
import { createAgentDraft, ownUnpaidOrders } from "@/data/ai-agent/drafts";

// handlers
import { quoteBooking } from "@/handlers/admin/order/booking-quote";

// constants
import { BOOKING_WINDOW_DAYS } from "@/constants/booking";
import {
  AI_AGENT_DRAFT_MINUTES,
  AI_AGENT_DRAFTS_PER_CLIENT_DAY,
  AI_AGENT_DRAFTS_PER_IP_DAY,
  MAX_SLOT_ALTERNATIVES,
} from "@/constants/ai-agent/limits";
import { LIMITER_UNAVAILABLE } from "@/constants/ai-agent/copy";

// utils
import { withTax } from "@/utils/tax";
import { normalizeCouponCode } from "@/utils/coupon";
import {
  add25Minutes,
  dateToWeekDay,
  getDatesAhead,
  getDayName,
  meetingDateTime,
  timeToArabic,
  timeZone,
} from "@/utils/date";

// lib
import { moneyRateLimit } from "@/lib/rate-limit";
import { slotLabel, type Slot } from "@/lib/ai-agent/ranking";
import {
  AGENT_PAYMENT_METHODS,
  type AgentPaymentMethod,
  type getAvailableTimesInput,
  type getAvailableTimesOutput,
  type prepareBookingInput,
  type prepareBookingOutput,
  type PREPARE_BOOKING_REASONS,
} from "@/lib/ai-agent/schemas";

// types
import type { z } from "zod";
import type { AgentClient } from "@/lib/ai-agent/client";

type TimesInput = z.infer<typeof getAvailableTimesInput>;
type TimesOutput = z.infer<typeof getAvailableTimesOutput>;
type PrepareInput = z.infer<typeof prepareBookingInput>;
type PrepareOutput = z.infer<typeof prepareBookingOutput>;
type PrepareReason = (typeof PREPARE_BOOKING_REASONS)[number];
type LabeledSlot = Slot & { label: string };

const PERIODS = ["late", "day", "noon", "night"] as const;
type Periods = Record<(typeof PERIODS)[number], string[]>;

// a coupon code's length on the website's booking form (reservationSchema)
const COUPON_LENGTH = 6;

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

// ─── slots ────────────────────────────────────────────────────────────────────

// the bookable days: the website date step's window (from riyadh now + 25 minutes)
export const bookingDays = (): string[] => getDatesAhead(BOOKING_WINDOW_DAYS, add25Minutes().iso);

/**
 * a consultant's free times on one day, by day part: the website date step's query and lead time
 * @param date yyyy-MM-dd (riyadh)
 */
export async function freeTimes(cid: number, date: string): Promise<Periods> {
  const lead = add25Minutes();
  // the weekday of that calendar day, independent of the server's time zone
  const weekday = dateToWeekDay(new Date(`${date}T12:00:00Z`));
  const found = (await getConsultantAvailableTimes(
    cid,
    date,
    weekday,
    date === lead.date ? lead.time : undefined,
  )) as Partial<Periods>;
  return {
    late: found.late ?? [],
    day: found.day ?? [],
    noon: found.noon ?? [],
    night: found.night ?? [],
  };
}

/**
 * the free slots nearest to a wanted one with the same consultant, across the bookable days:
 * the closest MAX_SLOT_ALTERNATIVES (the wanted slot itself left out), in time order
 * @param wanted the slot the client asked for (time "00:00" for "that day, any time")
 */
export async function nearestSlots(cid: number, wanted: Slot): Promise<LabeledSlot[]> {
  const days = bookingDays();
  const perDay = await Promise.all(days.map((date) => freeTimes(cid, date)));
  const target = meetingDateTime(wanted.date, wanted.time).getTime();
  const { date: today } = timeZone();

  return days
    .flatMap((date, i) => PERIODS.flatMap((p) => perDay[i][p].map((time) => ({ date, time }))))
    .filter((s) => !(s.date === wanted.date && s.time === wanted.time))
    .map((s) => ({ ...s, distance: Math.abs(meetingDateTime(s.date, s.time).getTime() - target) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_SLOT_ALTERNATIVES)
    .sort((a, b) => meetingDateTime(a.date, a.time).getTime() - meetingDateTime(b.date, b.time).getTime())
    .map(({ date, time }) => ({ date, time, label: slotLabel({ date, time }, today) }));
}

// the payment methods the finance config allows that the agent can offer
const offeredMethods = (payments: readonly string[]): AgentPaymentMethod[] =>
  AGENT_PAYMENT_METHODS.filter((m) => payments.includes(m));

// ─── getAvailableTimes ────────────────────────────────────────────────────────

/**
 * a consultant's free times on a day, his session lengths and the payment methods; the nearest
 * free slots when the asked time is taken or the day has none
 * @param input the tool's input (validated)
 */
export async function agentAvailableTimes(input: TimesInput): Promise<TimesOutput> {
  const empty: TimesOutput = {
    consultant: null,
    date: input.date,
    dayLabel: getDayName(input.date),
    periods: { late: [], day: [], noon: [], night: [] },
    requested: null,
    alternatives: [],
    durations: [],
    methods: [],
    note: null,
  };

  const consultant = await getAgentBookableConsultant(input.cid);
  if (!consultant) return { ...empty, note: "not_found" };

  const [pricing, finance] = await Promise.all([resolveConsultantPricing(input.cid), getFinanceConfig()]);
  const durations = (pricing?.durations ?? [])
    .filter((m) => typeof pricing?.cost[String(m)] === "number")
    .slice(0, 6);
  const base = {
    ...empty,
    consultant: { cid: consultant.cid, name: clip(consultant.name, 120) },
    durations,
    methods: offeredMethods(finance?.payments ?? []),
  };

  if (!bookingDays().includes(input.date)) return { ...base, note: "outside_window" };

  const times = await freeTimes(input.cid, input.date);
  const periods = {
    late: times.late.map((time) => ({ time, label: timeToArabic(time) })),
    day: times.day.map((time) => ({ time, label: timeToArabic(time) })),
    noon: times.noon.map((time) => ({ time, label: timeToArabic(time) })),
    night: times.night.map((time) => ({ time, label: timeToArabic(time) })),
  };
  const all = PERIODS.flatMap((p) => times[p]);
  const requested = input.time ? { time: input.time, free: all.includes(input.time) } : null;

  // the asked time is taken, or the day has nothing: the nearest free slots
  const alternatives =
    (requested && !requested.free) || all.length === 0
      ? await nearestSlots(input.cid, { date: input.date, time: input.time ?? "00:00" })
      : [];

  return {
    ...base,
    periods,
    requested,
    alternatives,
    note: all.length === 0 ? "no_times" : null,
  };
}

// ─── prepareBooking ───────────────────────────────────────────────────────────

// quoteBooking's failure steps as the tool's reasons
const quoteReason = (step: string): PrepareReason =>
  step === "duration" ? "duration" : step === "coupon" ? "coupon" : step === "blocked" ? "blocked" : "unavailable";

const refuse = (reason: PrepareReason, message: string | null = null, alternatives: LabeledSlot[] = []): PrepareOutput => ({
  draft: null,
  reason,
  message: message ? clip(message, 200) : null,
  alternatives,
});

/**
 * check a booking against the database and save its draft: a bookable consultant, a free slot
 * (the client's own unpaid orders don't hold it), an offered length, an allowed method, the
 * coupon (strict, as Pay) and the daily caps. the price is quoteBooking's, tax included. only a
 * signed-in client books: the session is the draft's owner and gives the phone (and the name,
 * unless it doesn't fit the booking: then the card asks for it)
 * @param input the tool's input (validated)
 * @param client the request's client (lib/ai-agent/client.ts)
 */
export async function prepareAgentBooking(input: PrepareInput, client: AgentClient): Promise<PrepareOutput> {
  // a draft needs a signed-in client, with a phone the booking can use
  if (client.mode !== "client" || !client.userId) return refuse("sign_in");
  if (!client.phone) return refuse("phone");

  const consultant = await getAgentBookableConsultant(input.cid);
  if (!consultant) return refuse("not_found");
  if (!bookingDays().includes(input.date)) return refuse("outside_window");

  const own = await ownUnpaidOrders(input.cid, client.userId, client.phone);
  if (!(await isBookableSlot(input.cid, input.date, input.time, own))) {
    return refuse("slot_taken", null, await nearestSlots(input.cid, input));
  }

  // the website form's coupon rule first (6 characters), then quoteBooking's
  const coupon = input.coupon ? normalizeCouponCode(input.coupon) : "";
  if (coupon && coupon.length !== COUPON_LENGTH) return refuse("coupon", "عذراً، الكود الذي أدخلته غير صحيح.");

  const quote = await quoteBooking(
    {
      order: "consultant",
      cid: input.cid,
      duration: input.duration,
      couponCode: coupon || undefined,
      user: client.userId,
      // the block check: the account's phone
      phone: client.phone,
    },
    { strictCoupon: true },
  );
  if (!quote.state) return refuse(quoteReason(quote.step), quote.message);
  if (!offeredMethods(quote.finance.payments).includes(input.paymentMethod)) return refuse("method");

  // the daily caps: this client, and this ip. a counter over its cap refuses (limit); one that
  // can't answer after its retry refuses with the busy line (limiter_unavailable), never unchecked
  const caps = await Promise.all([
    moneyRateLimit(`ai-agent:draft:user:${client.userId}`, { limit: AI_AGENT_DRAFTS_PER_CLIENT_DAY, window: "1 d" }),
    moneyRateLimit(`ai-agent:draft-ip:${client.ip}`, { limit: AI_AGENT_DRAFTS_PER_IP_DAY, window: "1 d" }),
  ]);
  if (caps.includes("limited")) return refuse("limit");
  if (caps.includes("unavailable")) return refuse(LIMITER_UNAVAILABLE);

  const { id } = await createAgentDraft({
    userId: client.userId,
    guestKey: null,
    cid: input.cid,
    date: input.date,
    time: input.time,
    duration: input.duration,
    method: input.paymentMethod,
    couponCode: quote.coupon?.code ?? null,
    base: quote.base,
    cost: quote.cost,
    total: quote.total,
    expiresAt: new Date(Date.now() + AI_AGENT_DRAFT_MINUTES * 60_000),
  });

  const price = withTax(quote.base);
  const { date: today } = timeZone();

  return {
    draft: {
      draftId: id,
      consultant: { cid: consultant.cid, name: clip(consultant.name, 120) },
      date: input.date,
      time: input.time,
      dateLabel: slotLabel({ date: input.date, time: input.time }, today),
      duration: input.duration,
      method: input.paymentMethod,
      prices: {
        price,
        discount: Math.max(0, price - quote.total),
        total: quote.total,
        couponPercent: quote.coupon?.percent ?? null,
        campaign: quote.campaign ? clip(quote.campaign.label, 120) : null,
      },
      contact: client.name ? "none" : "name",
      expiresInMinutes: AI_AGENT_DRAFT_MINUTES,
    },
    reason: null,
    message: null,
    alternatives: [],
  };
}
