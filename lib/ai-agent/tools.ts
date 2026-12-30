import "server-only";

// shwerni ai agent: the tools. every output is a whitelist of public fields, shaped by
// lib/ai-agent/schemas.ts; the model sees a smaller view (toModelOutput) without prices, coupon
// codes, image urls or draft ids, and the cards render the full output. the only write is
// prepareBooking's draft (lib/ai-agent/booking.ts) and the consultant's pending changes
// (lib/ai-agent/changes.ts); no tool creates an order or a payment link, or applies a change.
// the order tools (getMyOrders, getMyOrder, prepareReview) only read the signed-in client's own
// orders (lib/ai-agent/orders.ts); their cards' buttons go through the link checker, never a link in
// the output, and a review is sent only by its card's تأكيد (lib/ai-agent/reviews.ts). the
// consultant tools (consultant-tools.ts) only read and propose for the session consultant's own
// account. each request gets only its mode's tools (toolsForMode)

// packages
import { jsonSchema, tool, zodSchema } from "ai";

// prisma data
import { getConsultant } from "@/data/consultant";
import { getFinanceConfig } from "@/data/admin/settings/finance";
import { getActiveCampaignFor, resolveConsultantPricing } from "@/data/event";
import { getNextSlots } from "@/data/mobile/next-slots";
import { getAgentCandidates, getAgentNextSlots, type AgentCandidateRow } from "@/data/ai-agent/consultants";
import { searchAgentArticles } from "@/data/ai-agent/articles";
import { getAgentActiveDiscounts, getAgentCoupons } from "@/data/ai-agent/offers";

// constants
import { getAvailableServices } from "@/constants/ai-agent/services";
import { safetyCard } from "@/constants/ai-agent/safety";
import {
  AGENT_LOGIN_URL,
  AGENT_REGISTER_URL,
  LIMITER_UNAVAILABLE,
  LIMITER_UNAVAILABLE_LINE,
  LIMIT_REASONS,
  ORDER_ACTION_LABELS,
  PAYMENT_METHOD_LABELS,
  REVIEW_ERRORS,
  SUPPORT_LABEL,
  SUPPORT_WHATSAPP,
  limitLine,
} from "@/constants/ai-agent/copy";
import {
  BUDGET_PRICED_POOL,
  CANDIDATE_POOL,
  MAX_ARTICLE_CARDS,
  MAX_ARTICLE_KEYWORDS,
  MAX_CONSULTANT_CARDS,
  MAX_OFFER_COUPONS,
  MAX_PREPARE_BOOKING_CALLS,
  MAX_SEARCH_CONSULTANTS_CALLS,
  PRICED_POOL,
  PRICING_BATCH,
  REVIEW_WINDOW_DAYS,
  SCORE_BAND,
  SLOT_POOL,
  SOON_HOURS,
  VISIBLE_CONSULTANT_CARDS,
} from "@/constants/ai-agent/limits";

// prisma types
import { Gender, GenderPreference } from "@/lib/generated/prisma/enums";

// utils
import { riyadhDateString, timeZone } from "@/utils/date";
import { htmlToText, minutesToRead, totalAfterTax } from "@/utils";
import { articleImage } from "@/utils/article";

// lib
import { arabicKeywords, givenChoices, nameKey } from "@/lib/ai-agent/arabic";
import { agentAvailableTimes, agentConsultantPackages, bookingDays, prepareAgentBooking } from "@/lib/ai-agent/booking";
import { dbChangeSource, type AgentChangeSource } from "@/lib/ai-agent/changes";
import { dbConsultantSource, type AgentConsultantSource } from "@/lib/ai-agent/consultant";
import { createConsultantTools } from "@/lib/ai-agent/consultant-tools";
import { stripContacts } from "@/lib/ai-agent/contact-scrub";
import {
  dbOrderSource,
  orderCards,
  orderDetails,
  withinOrderLookups,
  type AgentOrderSource,
} from "@/lib/ai-agent/orders";
import {
  TIME_WINDOWS,
  availabilityScore,
  exposurePenalty,
  hoursUntil,
  priceScore,
  ratingScore,
  slotLabel,
  totalScore,
  whyLine,
  type Slot,
} from "@/lib/ai-agent/ranking";
import { recentShows, shownConsultants } from "@/lib/ai-agent/recommend";
import { clientTexts, dbReviewSource, prepareAgentReview, type AgentReviewSource } from "@/lib/ai-agent/reviews";
import { focusNeed, parseNeed, specialtyMatch, type SpecialtyMatch } from "@/lib/ai-agent/topics";
import {
  AGENT_MODE_TOOLS,
  type AgentMode,
  type AgentOrderAction,
  type AgentToolName,
  getActiveOffersInput,
  getActiveOffersOutput,
  getAvailableTimesInput,
  getAvailableTimesOutput,
  getConsultantInput,
  getConsultantOutput,
  getConsultantPackagesInput,
  getConsultantPackagesOutput,
  getMyOrderInput,
  getMyOrderOutput,
  getMyOrdersInput,
  getMyOrdersOutput,
  getServicesInput,
  getServicesOutput,
  getSupportInput,
  getSupportOutput,
  prepareBookingInput,
  prepareBookingOutput,
  prepareReviewInput,
  prepareReviewOutput,
  searchArticlesInput,
  searchArticlesOutput,
  searchConsultantsInput,
  searchConsultantsOutput,
  showSafetyInput,
  showSafetyOutput,
  showSignInInput,
  showSignInOutput,
} from "@/lib/ai-agent/schemas";

// types
import type { z } from "zod";
import type { AgentClient } from "@/lib/ai-agent/client";
import type { agentOrderBrief } from "@/lib/ai-agent/schemas";
type AgentConsultant = z.infer<typeof searchConsultantsOutput>["consultants"][number];
type AgentSearchNote = NonNullable<z.infer<typeof searchConsultantsOutput>["note"]>;
type Price = AgentConsultant["price"];
type OrderBrief = z.infer<typeof agentOrderBrief>;

// ─── helpers ──────────────────────────────────────────────────────────────────

// a string cut to the schema's length
const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/**
 * a consultant's starting price: the cheapest length he offers, the running campaign applied
 * (resolveConsultantPricing), before tax, plus the same price with tax as the cards show it
 * (CurrencyLabel → totalAfterTax). null when he has no priced length
 * @param cid a listable consultant
 * @param tax the finance tax (getFinanceConfig)
 */
async function startingPrice(cid: number, tax: number): Promise<{ price: Price; discountLabel: string | null }> {
  const pricing = await resolveConsultantPricing(cid);
  if (!pricing) return { price: null, discountLabel: null };

  const offered = pricing.durations.filter((m) => typeof pricing.cost[String(m)] === "number");
  if (offered.length === 0) return { price: null, discountLabel: null };

  const minutes = offered.reduce((best, m) =>
    pricing.cost[String(m)] < pricing.cost[String(best)] ? m : best,
  );
  const from = pricing.cost[String(minutes)];
  const before = pricing.original[String(minutes)];
  const discounted = !!pricing.discount?.durations.includes(minutes) && before > from;

  return {
    price: {
      from,
      original: discounted ? before : null,
      minutes,
      tax,
      withTax: Number(totalAfterTax(from, tax, "number")),
    },
    discountLabel: pricing.discount ? clip(pricing.discount.label, 120) : null,
  };
}

// prices for many consultants, PRICING_BATCH at a time (each one is two small queries)
async function startingPrices(cids: number[], tax: number) {
  const out = new Map<number, Awaited<ReturnType<typeof startingPrice>>>();
  for (let i = 0; i < cids.length; i += PRICING_BATCH) {
    const batch = cids.slice(i, i + PRICING_BATCH);
    const prices = await Promise.all(batch.map((cid) => startingPrice(cid, tax)));
    batch.forEach((cid, j) => out.set(cid, prices[j]));
  }
  return out;
}

// a found slot ({ cid, date, time } with date and time set) as the card's slot
const toSlot = (slot: Slot | null, today: string) =>
  slot ? { date: slot.date, time: slot.time, label: slotLabel(slot, today) } : null;

/**
 * a candidate row to the card's public fields
 * @param row the candidate
 * @param priced his starting price
 * @param slot his next free slot
 * @param today riyadh today
 * @param match a search's topic match: the matched specialties lead the chips, and the why line
 */
function toAgentConsultant(
  row: Pick<
    AgentCandidateRow,
    "cid" | "name" | "title" | "image" | "gender" | "audience" | "category" | "rate" | "reviews" | "years" | "specialties"
  >,
  priced: { price: Price; discountLabel: string | null },
  slot: Slot | null,
  today: string,
  match?: SpecialtyMatch,
): AgentConsultant {
  const reason = match ? whyLine(match.matched, row.gender === Gender.FEMALE) : undefined;
  return {
    cid: row.cid,
    name: clip(row.name, 120),
    // the consultant's own text: no contact details or off-platform requests (contact-scrub.ts)
    title: clip(stripContacts(row.title), 200),
    image: row.image,
    gender: row.gender,
    audience: row.audience,
    category: row.category,
    specialties: (match?.ordered ?? row.specialties).slice(0, 4).map((s) => clip(s, 80)),
    rate: row.rate && row.rate > 0 ? Math.min(5, row.rate) : null,
    reviews: Number(row.reviews) || 0,
    years: Number(row.years) || 1,
    price: priced.price,
    discountLabel: priced.discountLabel,
    nextSlot: toSlot(slot, today),
    hasSlotToday: slot?.date === today,
    profileUrl: `/consultants/${row.cid}`,
    ...(reason !== undefined ? { reason: reason === null ? null : clip(reason, 200) } : {}),
  };
}

// what the model reads of a consultant: no image, price or url (the card shows them). today: a
// search for now or today, the only one that reads hasSlotToday
const consultantForModel = (c: AgentConsultant, today = false) => ({
  cid: c.cid,
  name: c.name,
  title: c.title,
  // who the consultant serves: WOMEN_ONLY, MEN_ONLY or BOTH
  audience: c.audience,
  category: c.category,
  specialties: c.specialties,
  rate: c.rate,
  reviews: c.reviews,
  nextSlot: c.nextSlot?.label ?? null,
  ...(today && c.hasSlotToday !== undefined ? { hasSlotToday: c.hasSlotToday } : {}),
  hasDiscount: c.discountLabel !== null,
});

/**
 * what a search for now or today may say about today: all the shown cards today, only some (never
 * "they are free today"), or none (the plain line with the real soonest time)
 * @param consultants the result's consultants (the first VISIBLE_CONSULTANT_CARDS are shown)
 */
export function todayInstruction(consultants: AgentConsultant[]): string | null {
  if (consultants.length === 0) return null;
  const shown = consultants.slice(0, VISIBLE_CONSULTANT_CARDS);
  if (shown.every((c) => c.hasSlotToday))
    return "Every card shown has a free time today (hasSlotToday true): you may say they are free today (متوفرين اليوم).";
  if (consultants.some((c) => c.hasSlotToday))
    return "Only some of these have a free time today (hasSlotToday true), not all: never say the consultants are free today (no متوفرين اليوم about the cards). Say only that some have times today (بعضهم عنده مواعيد اليوم), or say متوفر اليوم about one by name only when their hasSlotToday is true.";
  const soonest = consultants
    .map((c) => c.nextSlot)
    .filter((s): s is NonNullable<AgentConsultant["nextSlot"]> => s !== null)
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))[0];
  const line = soonest ? `ما فيه مواعيد اليوم، أقرب موعد ${soonest.label}` : "ما فيه مواعيد اليوم";
  return `No consultant here has a free time today (hasSlotToday is false for all). Never say متوفر اليوم, متاحين اليوم or anything that puts them today. Say it plainly in one line: «${line}», then the instant booking card is the way to a session right now.`;
}

/**
 * what the model may say about today from one consultant's times on today
 * @param output getAvailableTimes' output
 */
export function timesTodayInstruction(output: { hasSlotToday?: boolean; alternatives: { label: string }[] }): string | null {
  if (output.hasSlotToday !== false) return null;
  const line = output.alternatives[0] ? `ما فيه مواعيد اليوم، أقرب موعد ${output.alternatives[0].label}` : "ما فيه مواعيد اليوم";
  return `This consultant has no free time today (hasSlotToday false). Never say they are free today: say it plainly, «${line}», and offer the alternatives.`;
}

// the words of an asked name searched one by one when no one has the whole name
const MAX_NAME_WORDS = 3;

// the cards behind the «اقتراحات أكثر» chip: the client opens them without a message
const MORE_INSTRUCTION =
  "The client sees the cards in consultants; the ones in more are behind the «اقتراحات أكثر» chip under them, opened by the client without a message. Never mention or name the ones in more unless the client asks about one of them. When the client asks for more or other suggestions (اقتراحات أكثر، غيرهم، فيه غيرهم؟), call searchConsultants again with the same input: it never repeats a consultant already shown.";

// a consultant who serves one gender only: said before booking, and a clear mismatch is never booked
const AUDIENCE_INSTRUCTION =
  "This consultant serves one gender only (audience). Before preparing a booking, say so in one line (للنساء فقط or للرجال فقط). If the client's own gender is clear from the conversation and doesn't match, say so in one line and offer other consultants instead (searchConsultants with clientGender); never prepare that booking.";

// a consultant in the result who doesn't serve the client's (clear) gender: told, never booked
const MISMATCH_INSTRUCTION =
  "The consultants in audienceMismatch don't serve this client's gender (see their audience). Say so in one line (للنساء فقط or للرجال فقط) and ask one question: which kind of session they need, so you can show other consultants (searchConsultants with the category and clientGender). Never prepare a booking with them and never say they can book them.";

/**
 * the cids in a result that don't serve the client
 * @param clientGender the client's gender as the model set it
 * @param consultants the result's consultants
 */
function audienceMismatch(clientGender: string, consultants: { cid: number; audience: GenderPreference }[]): number[] {
  const other = clientGender === "MALE" ? GenderPreference.WOMEN_ONLY : clientGender === "FEMALE" ? GenderPreference.MEN_ONLY : null;
  return other ? consultants.filter((c) => c.audience === other).map((c) => c.cid) : [];
}

// what the model does with a search result: the cards carry the names, a missing name is said once
function searchInstruction(note: AgentSearchNote | null, shown: number): string | null {
  if (note === "search_limit")
    return "Search limit reached for this message. Answer now with what you already have, or ask the client one question.";
  if (note === "name_close")
    return "No consultant has exactly the name the client asked for; these cards share part of it. Say so in one line and ask one question: is one of them the one they meant? Never search that name again.";
  if (note === "name_not_found")
    return "No consultant has the name the client asked for. Say so in one line and ask once which kind of session they need. Never search that name again.";
  if (note === "ask_topic")
    return "No topic yet, so no consultants are shown. Your whole reply is one short line ending with the Flow's question 1: وش الموضوع باختصار؟ Never ask the consultant's gender or the time in this reply, and give no advice. If the client already refused to say it, or said anyone will do, search again with soon true.";
  if (note === "no_more")
    return "Every consultant who fits this search was already shown in this conversation (the earlier cards). Say so in one line and ask one question: whether one of the earlier ones suits them, or a different day, time or consultant gender.";
  const cards =
    "The cards show these consultants with their names. Don't list or repeat the names in your text: one short line and the one question أي واحد يناسبك؟ with no other question after it.";
  if (note === "not_soon")
    return `No one is free within the next few hours; these cards have the soonest times. Say so in that line; the instant booking card (getServices with "instant") is the way to a session right now. ${cards}`;
  if (shown > 1) return cards;
  if (shown === 1)
    return "The card shows this consultant. If you name the consultant, copy the name exactly from the name field. nextSlot is only the earliest free time: if the client named a day or time, call getAvailableTimes with it now, and never call that time taken without it. If the client asked about packages, or wants several sessions or ongoing support with this consultant, call getConsultantPackages with this cid now, in this same reply.";
  return null;
}

// ─── orders ───────────────────────────────────────────────────────────────────

// what the model reads of an order: the brief only (the cards carry the buttons; no link or token
// exists in any output)
const orderForModel = (o: OrderBrief) => ({
  oid: o.oid,
  consultant: o.consultantName,
  session: o.session,
  day: o.dateLabel,
  time: o.timeLabel,
  duration: o.duration,
  status: o.status,
  isPackage: o.isPackage,
  ...(o.sessionsLeft !== undefined ? { sessionsLeft: o.sessionsLeft } : {}),
});

/**
 * what the model does with the order cards: the order a question points to is named (the cards come
 * soonest upcoming first, then the latest), so it opens that one instead of asking
 * @param orders the cards, in their order
 */
function ordersInstruction(orders: OrderBrief[]): string {
  if (orders.length === 0)
    return "No paid order is in the client's account. Say so in one line and offer to help them find a consultant. If they say they have one (for example booked with another number), call getSupport with reason \"other\".";
  const next = orders.find((o) => o.status === "upcoming" || o.status === "now");
  const picks = [
    next ? `a session link, joining, or the next session's day or time → call getMyOrder with oid ${next.oid} now` : null,
    "a review or rating of a session → call prepareReview (with no oid unless they named the order)",
    "a missed session or anything to change → getSupport",
  ].filter(Boolean);
  return `The cards show these orders; tapping one asks about it. Don't ask which order they mean when the question fits one of these: ${picks.join("; ")}. Otherwise ask in one short line which order they mean, without listing them (the cards show them).`;
}

const ORDER_LIMIT_INSTRUCTION = `The daily order lookups are used up; the customer service card is shown. Write exactly these two lines and nothing else: "${limitLine(LIMIT_REASONS.orders)}". Don't call getSupport.`;

/**
 * what the model says about one order: the question answered from the brief, the button that fits,
 * and customer service where the card has nothing for it
 * @param order the order's brief
 * @param actions the card's buttons
 */
function orderInstruction(
  order: OrderBrief & { gift: boolean; refunded: boolean },
  actions: AgentOrderAction[],
): string {
  const lines = [
    "The order card is shown with its buttons (buttons). In one short line, answer the client's question from these fields only and point to the button that fits (for example: \"رابط الجلسة في زر دخول الجلسة بالبطاقة.\"). Never write a link, and never mention a button that isn't in buttons.",
  ];
  if (order.refunded)
    lines.push("This order is refunded: it has no buttons. Say so in one line; a question about the refund goes to customer service (getSupport with reason \"refund\").");
  else if (order.gift && actions.length === 0)
    lines.push("This is a gift the client paid for someone else: its links went to that person's WhatsApp. Say so in one line.");
  else if (order.status === "missed")
    lines.push("This session passed without being completed. Use the missed-session reply and call getSupport with reason \"missed_session\" in this same reply.");
  else if ((order.status === "upcoming" || order.status === "now") && !actions.includes("join"))
    lines.push("The session link isn't available here. Say so in one line and call getSupport with reason \"other\" in this same reply.");
  else if (order.status === "completed" && !actions.includes("review"))
    lines.push(`A review opens only within ${REVIEW_WINDOW_DAYS} days after a completed session. If they want to review, say so in one line.`);
  if (actions.includes("review"))
    lines.push(`To review this session here, call prepareReview with oid ${order.oid}: it asks for the stars and the comment.`);
  if (actions.includes("nextSession"))
    lines.push("The package's next session is booked only from the احجز الجلسة القادمة button, with the same consultant: never offer to choose a consultant, a day or a time for it here, and never call prepareBooking for it.");
  lines.push("Rescheduling, cancelling or a refund is never through a button: customer service only (getSupport). End with your one line: no question about anything else (no أي خدمة ثانية؟).");
  return lines.join(" ");
}

// ─── tools ────────────────────────────────────────────────────────────────────

// searchConsultants' input: validated by its zod schema (a skipped clientGender becomes UNKNOWN, so
// the search never fails on it), while the json schema the model reads still lists clientGender as
// required (with the default alone it would be optional, and the model then leaves it out)
const searchConsultantsBase = zodSchema(searchConsultantsInput);
export const searchConsultantsModelInput = jsonSchema<z.infer<typeof searchConsultantsInput>>(
  async () => {
    const schema = await searchConsultantsBase.jsonSchema;
    return { ...schema, required: [...new Set([...(schema.required ?? []), "clientGender"])] };
  },
  {
    validate: (value) => {
      // "no preference" for the consultant's gender written as a value (UNKNOWN, like clientGender)
      // is no gender filter, never a failed search
      const v = value as { gender?: unknown } | null;
      let input = value;
      if (v && typeof v === "object" && ["UNKNOWN", "ANY", "BOTH", null].includes(v.gender as string | null)) {
        input = { ...v };
        delete (input as { gender?: unknown }).gender;
      }
      const parsed = searchConsultantsInput.safeParse(input);
      return parsed.success ? { success: true, value: parsed.data } : { success: false, error: parsed.error };
    },
  },
);

// the request's saved chat, filled in by the chat route after the client's message is saved
export type AgentChatContext = { conversationId: string | null };

// ─── reviews ──────────────────────────────────────────────────────────────────

type ReviewOutput = z.infer<typeof prepareReviewOutput>;

const reviewSessionForModel = (s: ReviewOutput["sessions"][number]) => ({
  oid: s.oid,
  session: s.session,
  consultant: s.consultant,
  day: s.dateLabel,
});

// a refusal's reply: its fixed line only (the review card's own copy), no other tool, no question
const reviewRefusal = (line: string, why: string) =>
  `${why} Write exactly this line and nothing else: "${line}". Call no other tool and ask nothing; never say or suggest that a review was received.`;

// what the model does when there is no review card yet: each reason's one step
const REVIEW_INSTRUCTIONS: Record<NonNullable<ReviewOutput["reason"]>, string> = {
  not_found: reviewRefusal(
    REVIEW_ERRORS.not_found,
    "This number is not one of the client's orders (never say whether such an order exists, never repeat the number).",
  ),
  not_paid: reviewRefusal(REVIEW_ERRORS.not_paid, "This order isn't paid, so it can't be reviewed."),
  not_completed: reviewRefusal(REVIEW_ERRORS.not_completed, "That session isn't completed yet."),
  too_late: reviewRefusal(REVIEW_ERRORS.too_late, `A review opens only within ${REVIEW_WINDOW_DAYS} days after a completed session.`),
  not_allowed: reviewRefusal(REVIEW_ERRORS.not_allowed, "This order can't be reviewed from the chat."),
  duplicate: reviewRefusal(REVIEW_ERRORS.duplicate, "This session is already reviewed: one review per session."),
  none: "No session of theirs can be reviewed now (a review opens after a completed session, for a few days). Say so in one line; never guess an order.",
  pick_session:
    "Several sessions can be reviewed. List them in one short line each (consultant and day; a package's session number) and ask which one. Then call prepareReview with that oid and session.",
  need_rate:
    "Ask in one short line how many stars they give this session, from 1 to 5 (name the consultant). Never suggest a number.",
  need_comment:
    "Ask in one short line for their comment about the session, in their own words. Never suggest or write a comment for them.",
  comment:
    "The comment must be the client's own words exactly as they typed them in this chat. Ask them to write their comment (at least a few letters); never write, shorten, correct or translate it yourself.",
  limit: "",
};

/**
 * the model's view of prepareReview: the card's fields, or the reason's one step
 * @param output the tool's output
 */
function reviewForModel(output: ReviewOutput) {
  if (output.review)
    return {
      ready: true,
      consultant: output.review.consultant,
      day: output.review.dateLabel,
      rate: output.review.rate,
      instruction:
        "The review card is shown with the stars, the comment and the name shown with it. Write no text after it and ask nothing: the client presses تأكيد or types «تأكيد». Never say the review was sent or published.",
    };
  if (output.reason === "limit") return { ready: false, reason: "limit", instruction: ORDER_LIMIT_INSTRUCTION };
  return {
    ready: false,
    reason: output.reason,
    sessions: output.sessions.map(reviewSessionForModel),
    instruction: output.reason ? REVIEW_INSTRUCTIONS[output.reason] : "",
  };
}

// what the model reads of a slot list: the date and time to pass on, and the label to copy
const slotsForModel = (slots: { date: string; time: string; label: string }[]) =>
  slots.map((s) => ({ date: s.date, time: s.time, label: s.label }));

/**
 * the agent's tools for one request. the closure counts searchConsultants and prepareBooking
 * calls: past their caps they answer with a note instead of running
 * @param client the request's client (the booking and order tools' owner); null: booking is unavailable
 * @param options.orders where the order tools read (the database; the eval passes in-memory orders)
 * @param options.reviews where prepareReview reads an order's reviews (the database; the eval
 * passes in-memory ones)
 * @param options.consultant where the consultant tools read (the database; the eval passes
 * in-memory data)
 * @param options.random the search's random share of SCORE_BAND, 0..1 (tests pass a fixed one)
 * @param options.chat the saved chat of this request: the chat route fills in its id once the
 * client's message is saved (before the model runs), so a booking draft keeps where it came from;
 * null while the chat isn't saved
 */
export function createAgentTools(
  client: AgentClient | null = null,
  {
    orders = dbOrderSource,
    reviews = dbReviewSource,
    consultant = dbConsultantSource,
    changes = dbChangeSource,
    random = Math.random,
    chat = { conversationId: null },
  }: {
    orders?: AgentOrderSource;
    reviews?: AgentReviewSource;
    consultant?: AgentConsultantSource;
    changes?: AgentChangeSource;
    random?: () => number;
    chat?: AgentChatContext;
  } = {},
) {
  let searches = 0;
  let prepares = 0;

  return {
    searchConsultants: tool({
      description:
        "Find listable Shwerni consultants for the client, ranked by how well their specialties fit the topic, then availability, rating and budget. The client sees the best 3 and can open 3 more. Set clientGender from the client's own words every time (زوجي → FEMALE, زوجتي → MALE, otherwise UNKNOWN). The cards show photo, price, discount, why each fits and the next time to the client.",
      inputSchema: searchConsultantsModelInput,
      outputSchema: searchConsultantsOutput,
      execute: async (input, { messages }) => {
        searches += 1;
        if (searches > MAX_SEARCH_CONSULTANTS_CALLS)
          return { consultants: [], note: "search_limit" as const };

        // the topic: what the need is about and what the client said it is not about
        const parsed = parseNeed(input.need, input.notNeed);

        // the Flow asks the topic before any card: no topic, no name and no "now / anyone" (soon)
        // shows no one yet, and the model asks the question instead
        if (!input.name && !input.soon && !input.notNeed && parsed.positive.length === 0 && parsed.words.length === 0)
          return { consultants: [], note: "ask_topic" as const };

        // a name is a name: neither the category the model guessed nor the client's gender hides
        // the consultant asked for (a mismatch is told to the model instead, toModelOutput). no
        // category from the model: the first topic's
        const clientGender = input.clientGender === "UNKNOWN" ? undefined : input.clientGender;
        const filters = { gender: input.gender, limit: CANDIDATE_POOL };
        const category = input.category ?? parsed.positive[0]?.category;
        const need = focusNeed(parsed, category);
        let rows = await getAgentCandidates(
          input.name ? { ...filters, name: input.name } : { ...filters, clientGender, category },
        );
        // no one has that name: the closest are those sharing one of its words (3 letters or more)
        let nameNote: "name_close" | null = null;
        if (input.name && rows.length === 0) {
          const words = nameKey(input.name)
            .split(" ")
            .filter((w) => w.length >= 3)
            .slice(0, MAX_NAME_WORDS);
          const close = new Map<number, AgentCandidateRow>();
          for (const word of words)
            for (const row of await getAgentCandidates({ ...filters, name: word })) close.set(row.cid, row);
          if (close.size === 0) return { consultants: [], note: "name_not_found" as const };
          rows = [...close.values()];
          nameNote = "name_close";
        }
        if (rows.length === 0) return { consultants: [], note: "no_match" as const };

        // a new search never shows a consultant this conversation already showed (a name search
        // does: the client asked for that one)
        if (!input.name) {
          const shown = shownConsultants(messages);
          rows = rows.filter((r) => !shown.has(r.cid));
          if (rows.length === 0) return { consultants: [], note: "no_more" as const };
        }

        // each consultant's fixed share of the score for this search: a random 0..SCORE_BAND (close
        // scores swap places between searches) less his exposure penalty (shown very often lately)
        const shows = await recentShows();
        const { iso: now, date: today } = timeZone();
        const rated = rows.filter((r) => r.rate && r.rate > 0);
        const average = rated.length > 0 ? rated.reduce((s, r) => s + (r.rate ?? 0), 0) / rated.length : 4;
        const scored = rows.map((row) => {
          const match = specialtyMatch(need, row.specialties, row.title);
          return {
            row,
            match,
            specialty: match.score,
            rating: ratingScore(row.rate, Number(row.reviews) || 0, average),
            share: random() * SCORE_BAND - exposurePenalty(shows.get(row.cid) ?? 0),
          };
        });

        // first cut: specialty and rating (availability and price neutral), the best SLOT_POOL
        const best = scored
          .map((s) => ({ ...s, cut: totalScore({ ...s, availability: 0.5, price: 0.5 }) + s.share }))
          .sort((a, b) => b.cut - a.cut)
          .slice(0, SLOT_POOL);

        // next free slot, inside the asked days and hours when there are any
        const windowed = (input.weekdays?.length ?? 0) > 0 || !!input.timeWindow;
        const bounds = input.timeWindow ? TIME_WINDOWS[input.timeWindow] : { from: null, to: null };
        const slots = await getAgentNextSlots(
          best.map((b) => b.row.cid),
          { weekdays: input.weekdays, from: bounds.from, to: bounds.to },
        );
        const slotOf = new Map<number, Slot>();
        for (const s of slots) if (s.date && s.time) slotOf.set(s.cid, { date: s.date, time: s.time });

        let pool = windowed ? best.filter((b) => slotOf.has(b.row.cid)) : best;
        if (pool.length === 0) return { consultants: [], note: "no_slot_in_window" as const };

        // "now": only those free within SOON_HOURS; none: the soonest anyway, said to the model
        let soonNote: "not_soon" | null = null;
        if (input.soon) {
          const soon = pool.filter((b) => (hoursUntil(slotOf.get(b.row.cid) ?? null, now) ?? Infinity) <= SOON_HOURS);
          if (soon.length > 0) pool = soon;
          else soonNote = "not_soon";
        }

        // first pass: specialty, availability and rating (no price yet)
        const first = pool
          .map((b) => ({ ...b, availability: availabilityScore(slotOf.get(b.row.cid) ?? null, now) }))
          .sort((a, b) => totalScore({ ...b, price: 0.5 }) + b.share - (totalScore({ ...a, price: 0.5 }) + a.share))
          .slice(0, input.maxPrice !== undefined ? BUDGET_PRICED_POOL : PRICED_POOL);

        // second pass: the starting price (campaign applied), the budget, the price fit
        const finance = await getFinanceConfig();
        const prices = await startingPrices(first.map((f) => f.row.cid), finance.tax);
        let ranked = first.map((f) => {
          const priced = prices.get(f.row.cid) ?? { price: null, discountLabel: null };
          const price = priceScore(priced.price?.withTax ?? null, input.maxPrice);
          return { ...f, priced, score: totalScore({ ...f, price }) + f.share };
        });
        if (input.maxPrice !== undefined) {
          ranked = ranked.filter((r) => r.priced.price !== null && r.priced.price.withTax <= input.maxPrice!);
          if (ranked.length === 0) return { consultants: [], note: "over_budget" as const };
        }

        const consultants = ranked
          .sort((a, b) => b.score - a.score)
          .slice(0, MAX_CONSULTANT_CARDS)
          .map((r) => toAgentConsultant(r.row, r.priced, slotOf.get(r.row.cid) ?? null, today, r.match));

        return { consultants, note: nameNote ?? soonNote };
      },
      toModelOutput: ({ input, output }) => ({
        type: "json",
        value: {
          note: output.note,
          budgetApplied: input.maxPrice !== undefined,
          // the cards the client sees, then the ones behind «اقتراحات أكثر»
          consultants: output.consultants.slice(0, VISIBLE_CONSULTANT_CARDS).map((c) => consultantForModel(c, !!input.soon)),
          ...(output.consultants.length > VISIBLE_CONSULTANT_CARDS
            ? {
                more: output.consultants.slice(VISIBLE_CONSULTANT_CARDS).map((c) => consultantForModel(c, !!input.soon)),
                moreCards: MORE_INSTRUCTION,
              }
            : {}),
          ...(searchInstruction(output.note, Math.min(output.consultants.length, VISIBLE_CONSULTANT_CARDS))
            ? { instruction: searchInstruction(output.note, Math.min(output.consultants.length, VISIBLE_CONSULTANT_CARDS)) }
            : {}),
          // a search for now or today (soon): today only where a slot is today
          ...(input.soon && todayInstruction(output.consultants) ? { today: todayInstruction(output.consultants) } : {}),
          // a name search keeps a consultant who doesn't serve the client: the model says so
          ...(audienceMismatch(input.clientGender, output.consultants).length > 0
            ? { audienceMismatch: audienceMismatch(input.clientGender, output.consultants), audience: MISMATCH_INSTRUCTION }
            : {}),
          // a guest books only after signing in: the reminder where the model decides
          ...(client?.mode === "guest"
            ? {
                signIn:
                  'The client is not signed in. If they asked to book, also call showSignIn with reason "booking" in this same reply, under these cards.',
              }
            : {}),
        },
      }),
    }),

    getConsultant: tool({
      description:
        "Get one listable consultant by cid (from a searchConsultants result), with a short bio, starting price and next free time. Use it when the client picks a consultant or asks to book with one.",
      inputSchema: getConsultantInput,
      outputSchema: getConsultantOutput,
      execute: async ({ cid }) => {
        // getConsultant reads listable platform consultants only (status, PUBLISHED, APPROVED, no center)
        const consultant = await getConsultant(cid);
        if (!consultant) return { consultant: null };

        const [slots, finance] = await Promise.all([
          getNextSlots([cid]).catch(() => []),
          getFinanceConfig(),
        ]);
        const priced = await startingPrice(cid, finance.tax);
        const next = slots[0]?.date && slots[0]?.time ? { date: slots[0].date, time: slots[0].time } : null;
        const { date: today } = timeZone();

        return {
          consultant: {
            ...toAgentConsultant(
              {
                cid: consultant.cid,
                name: consultant.name,
                title: consultant.title,
                image: consultant.image,
                gender: consultant.gender,
                audience: consultant.preference,
                category: consultant.category,
                rate: consultant.rate,
                reviews: consultant.reviews,
                years: consultant.years,
                specialties: consultant.specialties,
              },
              priced,
              next,
              today,
            ),
            about: clip(stripContacts(htmlToText(consultant.nabout ?? "")), 400),
          },
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: output.consultant
          ? {
              found: true,
              ...consultantForModel(output.consultant),
              about: clip(output.consultant.about, 200),
              ...(output.consultant.audience !== GenderPreference.BOTH ? { instruction: AUDIENCE_INSTRUCTION } : {}),
              // a guest books only after signing in: the same reminder as the search's
              ...(client?.mode === "guest"
                ? {
                    signIn:
                      'The client is not signed in. If they asked to book with this consultant, also call showSignIn with reason "booking" in this same reply.',
                  }
                : {}),
            }
          : { found: false },
      }),
    }),

    searchArticles: tool({
      description:
        "Find up to 4 published Shwerni articles about a topic the client mentioned (awareness reading only, never advice). The cards show them.",
      inputSchema: searchArticlesInput,
      outputSchema: searchArticlesOutput,
      execute: async ({ query }) => {
        const keywords = arabicKeywords(query, MAX_ARTICLE_KEYWORDS);
        if (keywords.length === 0) return { articles: [] };

        const rows = await searchAgentArticles(keywords, MAX_ARTICLE_CARDS);
        return {
          articles: rows.map((a) => ({
            aid: a.aid,
            title: clip(a.title, 300),
            excerpt: clip(htmlToText(a.head ?? ""), 160),
            image: articleImage(a.image),
            minutes: minutesToRead(Number(a.length) || 0),
            createdAt: riyadhDateString(a.created_at),
            author: a.author ? clip(a.author, 120) : null,
            url: `/articles/${a.aid}`,
          })),
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: { found: output.articles.length, titles: output.articles.map((a) => a.title) },
      }),
    }),

    getActiveOffers: tool({
      description:
        `Get the current public coupons (the top ${MAX_OFFER_COUPONS} only: platform-wide first, then the highest discounts), running discounts and the active campaign. For one consultant's coupons pass consultantName; for one kind of session pass category. The cards show codes and values; never write them yourself. totalCoupons is how many coupons there are in all; when hasMore, the card has a button to the coupons page with the rest.`,
      inputSchema: getActiveOffersInput,
      outputSchema: getActiveOffersOutput,
      execute: async ({ consultantName, category }) => {
        const [{ coupons, total }, discounts, campaign] = await Promise.all([
          getAgentCoupons(MAX_OFFER_COUPONS, { consultantName, category }),
          getAgentActiveDiscounts(3),
          getActiveCampaignFor("EVENT_PAGE").catch(() => null),
        ]);

        return {
          total,
          hasMore: total > coupons.length,
          coupons: coupons.map((c) => ({
            code: clip(c.code, 60),
            percent: Math.min(100, Math.max(0, c.discount)),
            scope: c.consultantId ? ("consultant" as const) : ("platform" as const),
            consultantName: c.consultant?.name ? clip(c.consultant.name, 120) : null,
            expiresAt: c.expires_at ? riyadhDateString(c.expires_at) : null,
            url: c.consultantId ? `/consultants/${c.consultantId}` : "/consultants",
          })),
          discounts: discounts.map((d) => ({
            title: clip(d.title, 200),
            description: clip(d.description, 400),
            endsAt: riyadhDateString(d.endDate),
          })),
          campaign: campaign
            ? {
                title: clip(campaign.title || campaign.badgeLabel || "عرض لفترة محدودة", 200),
                subtitle: campaign.subtitle ? clip(campaign.subtitle, 300) : null,
                url: "/event" as const,
              }
            : null,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          // what the card shows vs how many there are: never the shown count as the total
          shownCoupons: output.coupons.length,
          totalCoupons: output.total,
          hasMore: output.hasMore,
          ...(output.hasMore
            ? { note: "Only the top coupons are shown, not all of them. Never give a total unless it is totalCoupons. One line that the rest are on the coupons page (the card has its button)." }
            : {}),
          platformCoupons: output.coupons.filter((c) => c.scope === "platform").length,
          consultantCoupons: output.coupons.filter((c) => c.consultantName).map((c) => c.consultantName),
          discounts: output.discounts.map((d) => d.title),
          campaign: output.campaign?.title ?? null,
        },
      }),
    }),

    getServices: tool({
      description:
        "Show Shwerni services that are open right now (reconciliation, instant booking, programs, packages, discover, coupons, articles, questions, scales, pleading, free sessions, event, contact). A service missing from the result is not available now.",
      inputSchema: getServicesInput,
      outputSchema: getServicesOutput,
      execute: async ({ keys }) => ({ services: await getAvailableServices(keys) }),
      toModelOutput: ({ output }) => ({
        type: "json",
        value: { available: output.services.map((s) => ({ key: s.key, label: s.label })) },
      }),
    }),

    getSupport: tool({
      description:
        "Show the customer service WhatsApp card. Use it for refunds, cancelling, rescheduling or postponing a session (always: no tool here does them), missed or absent sessions, complaints, payment or account problems, and anything you cannot answer.",
      inputSchema: getSupportInput,
      outputSchema: getSupportOutput,
      execute: async ({ reason }) => ({ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason }),
    }),

    getAvailableTimes: tool({
      description:
        "Get a consultant's free times on one day (within the next 7 days), his session lengths and the payment methods. Call it before prepareBooking, when the client picked a consultant and a day. With time, it says whether that time is free and gives the nearest free times when it isn't.",
      inputSchema: getAvailableTimesInput,
      outputSchema: getAvailableTimesOutput,
      execute: async (input, { messages }) => {
        const out = await agentAvailableTimes(input);
        // what a signed-in client already wrote, so the model doesn't ask it again
        if (client?.mode !== "client" || out.note !== null) return out;
        return { ...out, given: givenChoices(clientTexts(messages), out.durations, out.methods) };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          note: output.note,
          consultant: output.consultant?.name ?? null,
          date: output.date,
          day: output.dayLabel,
          times: [...output.periods.late, ...output.periods.day, ...output.periods.noon, ...output.periods.night],
          requested: output.requested,
          alternatives: slotsForModel(output.alternatives),
          durations: output.durations,
          methods: output.methods.map((m) => ({ key: m, label: PAYMENT_METHOD_LABELS[m] })),
          ...(output.hasSlotToday !== undefined ? { hasSlotToday: output.hasSlotToday } : {}),
          ...(timesTodayInstruction(output) ? { today: timesTodayInstruction(output) } : {}),
          ...(output.note === "outside_window" ? { bookableDays: bookingDays() } : {}),
          // a guest books only after signing in: the reminder where the model decides
          ...(client?.mode === "guest"
            ? {
                signIn:
                  'The client is not signed in. If they asked to book or picked a time, call showSignIn with reason "booking" in this same reply, then one short line. Never ask whether they want the sign-in card.',
              }
            : {}),
          // a signed-in client: the next step where the model decides it
          ...(client?.mode === "client" && output.requested?.free !== false && output.note === null
            ? {
                next: "If a time is chosen: ask for whichever of the length and the payment method is still missing and has several options (one question); for a package the length is always 45 minutes, never ask it. When nothing is missing, call prepareBooking in this same reply. The summary card exists only when prepareBooking returned a draft: never say it is ready without that call.",
              }
            : {}),
          // the length and method the client already wrote: known, never asked again
          ...(output.given && (output.given.minutes !== null || output.given.method !== null)
            ? {
                given: {
                  ...(output.given.minutes !== null ? { minutes: output.given.minutes } : {}),
                  ...(output.given.method !== null ? { method: output.given.method } : {}),
                },
                givenRule: `given is only what the client already wrote in this chat: use it as their choice and never ask it again.${
                  output.given.minutes === null
                    ? " They have not given a length: for a single session with several durations, ask it; never pick one."
                    : ""
                }${output.given.method === null ? " They have not given a payment method: ask it when there are several; never pick one." : ""}`,
              }
            : {}),
        },
      }),
    }),

    getConsultantPackages: tool({
      description:
        "Get a consultant's packages (several 45-minute sessions bought together, at most 3): each one's sessions, total with tax, price per session and saving against single sessions. Call it when the client asks about packages (باقة، باقات) with a consultant, or once when they say they want several sessions or ongoing support with them. The cards show the prices.",
      inputSchema: getConsultantPackagesInput,
      outputSchema: getConsultantPackagesOutput,
      execute: async (input) => agentConsultantPackages(input),
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          note: output.note,
          consultant: output.consultant?.name ?? null,
          packages: output.packages.map((p) => ({ packageId: p.packageId, sessions: p.sessions, minutes: p.minutes })),
          instruction:
            output.note === "not_found"
              ? "Not a bookable consultant. Say so in one line."
              : output.note === "no_packages"
                ? "This consultant has no packages now. Say so in one line and offer a single session with them instead. Never call prepareBooking with a packageId for them."
                : `The cards show each package's price, price per session and saving: never write a price or a percent. In one short line, ask which package they want (only the sizes listed; if they asked for another size, say which sizes there are). When they pick one: the first session's day and time (getAvailableTimes), then the payment method, then prepareBooking with that packageId and no duration. The other sessions are booked later from the next-session link. Coupons don't apply to packages: when the client gives a coupon, call prepareBooking with the packageId and no coupon field at all, never the code.${
                    client?.mode === "guest"
                      ? ' The client is not signed in: picking a package (أبغى باقة …) is asking to book, so in that reply call showSignIn with reason "booking" and no other tool (no getAvailableTimes), then the one line that after signing in they come back to this chat.'
                      : ""
                  }`,
        },
      }),
    }),

    prepareBooking: tool({
      description:
        "Check the booking (consultant, day, time, length, payment method, optional coupon) against the database and show the booking summary card with the final price. A package: packageId from getConsultantPackages, the first session's day and time, no duration (always 45 minutes) and never a coupon. The client confirms and pays from the card. Never ask for the name or phone: the signed-in account gives them. It never books or creates a payment link.",
      inputSchema: prepareBookingInput,
      outputSchema: prepareBookingOutput,
      execute: async (input) => {
        prepares += 1;
        if (prepares > MAX_PREPARE_BOOKING_CALLS)
          return { draft: null, reason: "call_limit" as const, message: null, alternatives: [] };
        if (!client) return { draft: null, reason: "unavailable" as const, message: null, alternatives: [] };
        // only a signed-in client books (the tool is the client mode's; this is the backstop)
        if (client.mode !== "client") return { draft: null, reason: "sign_in" as const, message: null, alternatives: [] };
        return prepareAgentBooking(input, client, chat.conversationId);
      },
      toModelOutput: ({ input, output }) => ({
        type: "json",
        value: output.draft
          ? {
              ready: true,
              consultant: output.draft.consultant.name,
              when: output.draft.dateLabel,
              duration: output.draft.duration,
              ...(output.draft.package ? { packageSessions: output.draft.package.sessions } : {}),
              method: PAYMENT_METHOD_LABELS[output.draft.method],
              coupon: output.draft.prices.couponPercent !== null,
              cardAsksForName: output.draft.contact === "name",
              instruction: `The summary card is shown with its own instruction (check it, accept the terms, press تأكيد والدفع; and write the name when cardAsksForName). Write no text after it: no line asking them to check, confirm or pay (it would stay above the payment link). Never say you prepared, changed or booked it, and ask nothing. The booking is confirmed only after payment.${
                output.draft.package ? " A package's card itself says coupons don't apply to packages." : ""
              }`,
            }
          : {
              ready: false,
              reason: output.reason,
              message: output.message,
              alternatives: slotsForModel(output.alternatives),
              ...(output.reason === "call_limit"
                ? { instruction: "Booking attempt limit reached for this message. Ask the client one question instead." }
                : {}),
              ...(output.reason === "package"
                ? { instruction: "That package can't be booked. Call getConsultantPackages for this consultant and offer only the packages it returns; a packageId is always copied from its result, never made up." }
                : {}),
              ...(output.reason === "coupon" && input?.packageId
                ? { instruction: "Coupons don't apply to packages. Say so in one line (never repeat the code), then call prepareBooking again with the same package and no coupon." }
                : {}),
              ...(output.reason === "limit"
                ? { instruction: `Daily booking limit reached; the customer service card is shown. Write exactly these two lines and nothing else: "${limitLine(LIMIT_REASONS.bookings)}". Don't call getSupport.` }
                : {}),
              ...(output.reason === LIMITER_UNAVAILABLE
                ? { instruction: `A temporary problem on our side (not a limit); the customer service card is shown. Write exactly this line and nothing else: "${LIMITER_UNAVAILABLE_LINE}". Don't call getSupport, and never say they reached a limit.` }
                : {}),
              ...(output.reason === "phone"
                ? { instruction: "The phone number on the client's account can't be used for a booking; the customer service card is shown. Say in one line that customer service will help them. Don't call getSupport." }
                : {}),
            },
      }),
    }),

    showSignIn: tool({
      description:
        "Show the sign-in card (login or a new account, then back to this chat). Use it when a client who isn't signed in wants to book, or asks about their orders, sessions or session links. Never for a reschedule, cancel, refund or complaint: those go to getSupport.",
      inputSchema: showSignInInput,
      outputSchema: showSignInOutput,
      execute: async ({ reason }) => ({ reason, loginUrl: AGENT_LOGIN_URL, registerUrl: AGENT_REGISTER_URL }),
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          shown: output.reason,
          instruction: `The sign-in card is shown with its buttons. ${
            output.reason === "booking"
              ? "Write one short line: nothing is booked yet; after signing in they come back to this chat and continue the booking. Never write حجز متاح, محجوز or تم الحجز: at most, the time is free now."
              : "Write one short line: their sessions and links are in their account after signing in. Say nothing about any order and never repeat an order number."
          } Ask no question and never offer a link. Never ask for their name, phone or order number.`,
        },
      }),
    }),

    getMyOrders: tool({
      description:
        "Show the signed-in client's own latest paid orders as cards (at most 3: upcoming and running first, then the latest). Call it when they ask about their orders, sessions, session links or reviews without an order number. Read-only: it never changes an order.",
      inputSchema: getMyOrdersInput,
      outputSchema: getMyOrdersOutput,
      execute: async () => {
        // only a signed-in client has orders here (the tool is the client mode's; this is the backstop)
        if (client?.mode !== "client" || !client.userId) return { orders: [], note: null };
        if (!(await withinOrderLookups(client.userId))) return { orders: [], note: "limit" as const };
        return { orders: orderCards(await orders.list(client.userId), timeZone()), note: null };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value:
          output.note === "limit"
            ? { note: "limit", instruction: ORDER_LIMIT_INSTRUCTION }
            : {
                orders: output.orders.map(orderForModel),
                instruction: ordersInstruction(output.orders),
              },
      }),
    }),

    getMyOrder: tool({
      description:
        "Show one of the signed-in client's own orders by its number, with the buttons it allows now (join the session, review the consultant, the consultant's page, book the next session of a package). A number that isn't theirs answers not_found. Read-only: it never changes an order.",
      inputSchema: getMyOrderInput,
      outputSchema: getMyOrderOutput,
      execute: async ({ oid }) => {
        if (client?.mode !== "client" || !client.userId) return { found: false as const, reason: "not_found" as const };
        if (!(await withinOrderLookups(client.userId))) return { found: false as const, reason: "limit" as const };
        return orderDetails(await orders.one(client.userId, oid), timeZone());
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: !output.found
          ? output.reason === "limit"
            ? { found: false, instruction: ORDER_LIMIT_INSTRUCTION }
            : {
                found: false,
                instruction:
                  "This number is not one of the client's orders. Say in one line that you didn't find it in their account (for example: \"ما لقيت هذا الطلب في حسابك.\"). Never say whether such an order exists, never repeat the number and never guess its details. You may offer to show their orders (getMyOrders).",
              }
          : {
              found: true,
              ...orderForModel(output.order),
              sessionCount: output.order.sessionCount,
              gift: output.order.gift,
              refunded: output.order.refunded,
              buttons: output.actions.map((a) => ORDER_ACTION_LABELS[a]),
              instruction: orderInstruction(output.order, output.actions),
            },
      }),
    }),

    prepareReview: tool({
      description:
        "Review a completed session of the signed-in client's own order: it checks the order first (theirs, paid, the session completed, within the review days, not reviewed yet), then needs the stars (1-5) and the client's comment in their own words, and shows the review card. Call it with what you have so far; it says what is missing. Only the card's تأكيد (or the client typing «تأكيد») sends the review: it never sends one itself.",
      inputSchema: prepareReviewInput,
      outputSchema: prepareReviewOutput,
      execute: async (input, { messages }) => {
        // only a signed-in client reviews (the tool is the client mode's; this is the backstop)
        if (client?.mode !== "client" || !client.userId) return { review: null, reason: "not_found" as const, sessions: [] };
        return prepareAgentReview(input, client, clientTexts(messages), { orders, reviews });
      },
      toModelOutput: ({ output }) => ({ type: "json", value: reviewForModel(output) }),
    }),

    showSafety: tool({
      description:
        'Show the safety card: it carries the fixed safety message and the numbers, so never write them yourself. kind "crisis" (911, 937) when the client mentions self-harm, ending their life, harming someone else or immediate danger; kind "abuse" (1919) when they are subjected to violence or abuse without immediate danger.',
      inputSchema: showSafetyInput,
      outputSchema: showSafetyOutput,
      execute: async ({ kind }) => safetyCard(kind),
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          shown: output.kind,
          instruction:
            output.kind === "crisis"
              ? "The safety card is shown with the fixed safety message. Write nothing."
              : "The safety card is shown with the fixed 1919 message. Write nothing about the abuse or the numbers. You may offer an individual consultation in one short line; never reconciliation, never advice.",
        },
      }),
    }),

    // the consultant's own day, sessions, dashboard links and help, and his change cards
    ...createConsultantTools(client, consultant, changes),
  };
}

export type AgentTools = ReturnType<typeof createAgentTools>;

/**
 * the tools of one mode (AGENT_MODE_TOOLS): the object holds only those, so the model can't call
 * another mode's tool even by naming it, and the history keeps only their parts (messages.ts).
 * typed as the full set so the stream and the message types stay one type
 * @param tools every tool of the request (createAgentTools)
 * @param mode the request's mode, from the session (lib/ai-agent/client.ts)
 */
export function toolsForMode(tools: AgentTools, mode: AgentMode): AgentTools {
  const allowed: readonly AgentToolName[] = AGENT_MODE_TOOLS[mode];
  return Object.fromEntries(
    Object.entries(tools).filter(([name]) => allowed.includes(name as AgentToolName)),
  ) as AgentTools;
}
