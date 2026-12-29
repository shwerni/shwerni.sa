import "server-only";

// shwerni ai agent: the consultant's changes (timings, coupons, prices and packages, discounts).
// the model never writes: a write tool builds a change from the session consultant's own data
// (client.cid, never a cid from the model), checks it with the dashboard's own rules, saves it as a
// pending change and shows its card (before → after, warnings). only the card's "تأكيد" applies
// it (/shwerni-ai-agent/change → confirmAgentChange): the change must be this account's and
// consultant's, pending and unexpired, and is claimed once; it is built again from the database
// and refused when anything changed since the card; the daily limit applies; then the dashboard's
// own save functions run, and whatever changed is logged (consultant, kind, before, after, time,
// source "ai-agent"). writes are for approved consultants only (the app's requireApprovedOwner)

// packages
import { z } from "zod";

// prisma data
import { getOwnerApprovalByUser } from "@/data/consultant";
import { createConsultantsCoupon, deleteConsultantsCoupon } from "@/data/coupon";
import { toggleDiscountState } from "@/data/discounts";
import { clearDayOverride, setDayOverride, updateTimings } from "@/data/timings";
import { basePriceFields, updateConsultantBaseCosts, upsertConsultantPackage } from "@/data/packages";
import { getPricingSettings } from "@/data/admin/settings/pricing";
import { couponCodeExists } from "@/data/mobile/owner-coupons";
import { getOwnerDiscounts, type OwnerDiscount } from "@/data/mobile/owner-discounts";
import {
  claimPendingChange,
  countAppliedChanges,
  createPendingChange,
  finishPendingChange,
  getChangeStates,
  getDayOverride,
  getHeldSessionsAt,
  getOwnCoupon,
  getOwnPrices,
  getOwnTimesDates,
  getPaidSessionsAt,
  getPendingChange,
  getWeekdayTimes,
  type OwnPricesRow,
} from "@/data/ai-agent/changes";

// prisma types
import type { Prisma } from "@/lib/generated/prisma/client";
import { AiAgentChangeState, ApprovalState, TimingType, Weekday } from "@/lib/generated/prisma/enums";

// schemas
import { consultantCouponRules } from "@/schemas/consultant";

// constants
import { itimes } from "@/constants";
import { PACKAGE_SESSION_COUNTS } from "@/constants/packages";
import type { PricingSettings } from "@/constants/pricing";
import {
  CHANGE_CARD,
  CHANGE_ERRORS,
  CHANGE_LINES,
  CHANGE_RESULT,
  CHANGE_WARNINGS,
  WEEKDAY_LABELS,
} from "@/constants/ai-agent/consultant";
import { LIMITER_UNAVAILABLE } from "@/constants/ai-agent/copy";
import {
  AI_AGENT_CHANGE_MINUTES,
  AI_AGENT_CONSULTANT_CHANGES_DAY,
  MAX_CHANGE_WARNINGS,
} from "@/constants/ai-agent/limits";

// utils
import { normalizeCouponCode } from "@/utils/coupon";
import { riyadhDateString, timeToArabic, timeZone } from "@/utils/date";
import {
  checkPrices,
  effectiveDurations,
  firstPriceError,
  packageFloor,
  packageFloorLabel,
  readCosts,
} from "@/utils/pricing";

// lib
import { retryWithTimeout, type MoneyLimitState } from "@/lib/rate-limit";
import { errorLineOf } from "@/lib/ai-agent/usage";
import { inConsultantRange, weekdayOf } from "@/lib/ai-agent/consultant";
import { orderDateLabel } from "@/lib/ai-agent/orders";
import {
  CHANGE_NOTES,
  confirmChangeInput,
  type AgentChangeKind,
  type ChangeReason,
  type ConfirmChangeResult,
  type proposeChangeOutput,
  type proposeCouponInput,
  type proposeDateTimingsInput,
  type proposeDiscountMembershipInput,
  type proposePricesInput,
  type proposeWeekdayTimingsInput,
} from "@/lib/ai-agent/schemas";

// types
import type { AgentClient } from "@/lib/ai-agent/client";

type Json = Prisma.InputJsonValue;
type Note = (typeof CHANGE_NOTES)[number];
export type ProposeOutput = z.infer<typeof proposeChangeOutput>;

// ─── the source ───────────────────────────────────────────────────────────────

// where the changes read and write: the database and the dashboard's own save functions (the
// tests and the eval pass in-memory ones). every read is the session consultant's own only
export type AgentChangeSource = {
  approved: (userId: string, cid: number) => Promise<boolean>;
  appliedSince: (cid: number, since: Date) => Promise<number>;
  save: typeof createPendingChange;
  load: typeof getPendingChange;
  states: typeof getChangeStates;
  claim: typeof claimPendingChange;
  finish: typeof finishPendingChange;
  weekdayTimes: typeof getWeekdayTimes;
  paidSessionsAt: typeof getPaidSessionsAt;
  heldSessionsAt: typeof getHeldSessionsAt;
  dayOverride: typeof getDayOverride;
  ownTimesDates: typeof getOwnTimesDates;
  coupon: typeof getOwnCoupon;
  codeTaken: (code: string) => Promise<boolean>;
  prices: (cid: number) => Promise<{ row: OwnPricesRow | null; settings: PricingSettings }>;
  discounts: (cid: number) => Promise<OwnerDiscount[]>;
  // the dashboard's saves
  setWeekdayTimes: (userId: string, cid: number, day: Weekday, times: string[]) => Promise<boolean>;
  // one date's own times (no dashboard save exists for these: data/timings.ts setDayOverride /
  // clearDayOverride, with the timings page's half-hour keys)
  setDayTimes: (cid: number, date: string, times: string[]) => Promise<boolean>;
  clearDayTimes: (cid: number, date: string) => Promise<boolean>;
  createCoupon: (cid: number, coupon: CouponPayload) => Promise<boolean>;
  deleteCoupon: (code: string) => Promise<boolean>;
  setBaseCosts: (cid: number, costs: Record<string, number>) => Promise<{ success: boolean; message?: string }>;
  upsertPackage: (
    cid: number,
    count: number,
    cost: number,
    isActive: boolean,
  ) => Promise<{ success: boolean; message?: string }>;
  setDiscount: (cid: number, did: number, join: boolean) => Promise<boolean>;
};

export const dbChangeSource: AgentChangeSource = {
  // the app's requireApprovedOwner rule: his own consultant row, APPROVED
  approved: async (userId, cid) => {
    const consultant = await getOwnerApprovalByUser(userId);
    return !!consultant && consultant.cid === cid && consultant.approved === ApprovalState.APPROVED;
  },
  appliedSince: countAppliedChanges,
  save: createPendingChange,
  load: getPendingChange,
  states: getChangeStates,
  claim: claimPendingChange,
  finish: finishPendingChange,
  weekdayTimes: getWeekdayTimes,
  paidSessionsAt: getPaidSessionsAt,
  heldSessionsAt: getHeldSessionsAt,
  dayOverride: getDayOverride,
  ownTimesDates: getOwnTimesDates,
  coupon: getOwnCoupon,
  codeTaken: couponCodeExists,
  prices: async (cid) => {
    const [row, settings] = await Promise.all([getOwnPrices(cid), getPricingSettings()]);
    return { row, settings };
  },
  discounts: getOwnerDiscounts,
  // the website's timings save (ONLINE, one transaction)
  setWeekdayTimes: async (userId, cid, day, times) => !!(await updateTimings(userId, cid, day, times, TimingType.ONLINE)),
  // one date's own times (nothing to purge: no cache holds a consultant's times)
  setDayTimes: async (cid, date, times) => !!(await setDayOverride(cid, date, times)),
  clearDayTimes: async (cid, date) => !!(await clearDayOverride(cid, date)),
  // the website's and the app's coupon saves (a limit of 0 is stored as unlimited)
  createCoupon: async (cid, c) =>
    !!(await createConsultantsCoupon(cid, c.code, c.discount, c.uses, c.startsAt, c.endsAt, c.isPublic)),
  deleteCoupon: async (code) => !!(await deleteConsultantsCoupon(code)),
  // the packages page's saves (checkPrices, the floors, the "max 3 active" switch-off, the purges)
  setBaseCosts: updateConsultantBaseCosts,
  upsertPackage: upsertConsultantPackage,
  // the discounts page's join / leave
  setDiscount: async (cid, did, join) => !!(await toggleDiscountState(did, join, cid)),
};

// ─── helpers ──────────────────────────────────────────────────────────────────

type Ctx = {
  source: AgentChangeSource;
  cid: number;
  userId: string;
  now: ReturnType<typeof timeZone>;
};

type Line = { label: string; before: string | null; after: string | null };
type Refusal = { note: Note; message?: string };
type Plan = {
  after: Json;
  title: string;
  subtitle: string | null;
  lines: Line[];
  warnings: string[];
  // the new state once applied, as lines (the card's result and the typed confirm's reply)
  result: string[];
  // the dashboard's save(s); false when one refused or failed
  apply: () => Promise<boolean>;
};
// a change built from the database: the state it starts from (compared again at confirm) and the
// plan, or why there is none
type Evaluated = { before: Json; plan: Plan | Refusal };

type Kind<P> = { schema: z.ZodType<P>; run: (payload: P, ctx: Ctx) => Promise<Evaluated | Refusal> };

const refuse = (note: Note, message?: string): Refusal => ({ note, ...(message ? { message } : {}) });

const isRefusal = (value: object): value is Refusal => "note" in value;

/**
 * json with its keys sorted at every level (the database's jsonb reorders keys), for comparing a
 * stored state with a fresh one. undefined values are left out, as JSON.stringify does
 */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((v) => stableJson(v ?? null)).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

// a real calendar day "yyyy-MM-dd"
const realDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value;
};

const timesList = (times: string[]) => (times.length ? times.map(timeToArabic).join("، ") : CHANGE_CARD.none);

const dayAgo = () => new Date(Date.now() - 24 * 60 * 60_000);

/**
 * whether this consultant can apply another change today (the change log's last 24 hours): the
 * count with the money limits' timeout and one retry. a count that still fails is unavailable (the
 * busy reply), never a change applied unchecked
 * @param source the database (the tests pass another)
 * @param cid the session consultant
 */
async function changeLimit(source: AgentChangeSource, cid: number): Promise<MoneyLimitState> {
  try {
    const applied = await retryWithTimeout(() => source.appliedSince(cid, dayAgo()));
    return applied < AI_AGENT_CONSULTANT_CHANGES_DAY ? "allowed" : "limited";
  } catch (error) {
    console.error(`[ai-agent] change limit: count failed: ${errorLineOf(error)}`);
    return "unavailable";
  }
}

// a change limit's refusal: over the cap (limit), or the count couldn't answer (the busy line)
const limitRefusal = (state: MoneyLimitState) => (state === "limited" ? "limit" : LIMITER_UNAVAILABLE);

// ─── timings ──────────────────────────────────────────────────────────────────

// the 48 half-hour times (booking reads these rows as slots; the app's timings save allows these)
const SLOTS = new Set(Object.keys(itimes));

const timingsPayload = z.object({
  weekday: z.nativeEnum(Weekday),
  add: z.array(z.string()).max(48),
  remove: z.array(z.string()).max(48),
});
type TimingsPayload = z.infer<typeof timingsPayload>;

const timingsKind: Kind<TimingsPayload> = {
  schema: timingsPayload,
  run: async (p, ctx) => {
    const current = await ctx.source.weekdayTimes(ctx.cid, p.weekday);
    const before = { weekday: p.weekday, times: current };

    if (![...p.add, ...p.remove].every((t) => SLOTS.has(t)))
      return { before, plan: refuse("invalid", "الأوقات تكون كل نصف ساعة، مثل 17:00 أو 17:30.") };
    if (p.add.some((t) => p.remove.includes(t)))
      return { before, plan: refuse("invalid", "نفس الوقت مطلوب إضافته وحذفه.") };

    const after = [...new Set([...current.filter((t) => !p.remove.includes(t)), ...p.add])].sort();
    if (after.join() === current.join()) return { before, plan: refuse("unchanged") };
    const added = after.filter((t) => !current.includes(t));
    const removed = current.filter((t) => !after.includes(t));

    // the dates of this weekday with their own times: a weekly change doesn't reach them (the card says so)
    const ownDates = await ctx.source.ownTimesDates(ctx.cid, p.weekday, ctx.now.date);

    // a removed time with a paid session still ahead on this weekday: the booking stays (the card says so)
    const booked = (await ctx.source.paidSessionsAt(ctx.cid, removed, ctx.now.date)).filter(
      (s) =>
        removed.includes(s.time) &&
        weekdayOf(s.date) === p.weekday &&
        !ownDates.includes(s.date) &&
        !(s.date === ctx.now.date && s.time <= ctx.now.time),
    );

    const day = WEEKDAY_LABELS[p.weekday];
    return {
      before,
      plan: {
        after: { weekday: p.weekday, times: after },
        title: CHANGE_CARD.titles.WEEKDAY_TIMINGS(day),
        subtitle: CHANGE_CARD.weekly(day),
        lines: [
          ...(added.length ? [{ label: CHANGE_LINES.added, before: null, after: timesList(added) }] : []),
          ...(removed.length ? [{ label: CHANGE_LINES.removed, before: timesList(removed), after: null }] : []),
          { label: CHANGE_LINES.times, before: timesList(current), after: timesList(after) },
        ],
        warnings: [
          ...(ownDates.length
            ? [CHANGE_WARNINGS.ownDays(ownDates.slice(0, 5).map((d) => orderDateLabel(d, ctx.now.date)).join("، "))]
            : []),
          ...booked.map((s) => CHANGE_WARNINGS.bookedStays(`${orderDateLabel(s.date, ctx.now.date)} ${timeToArabic(s.time)}`)),
        ].slice(0, MAX_CHANGE_WARNINGS),
        result: [CHANGE_RESULT.times(CHANGE_RESULT.everyWeekday(day), timesList(after))],
        apply: () => ctx.source.setWeekdayTimes(ctx.userId, ctx.cid, p.weekday, after),
      },
    };
  },
};

// ─── one date's times ─────────────────────────────────────────────────────────

const dateTimingsPayload = z.object({
  date: z.string(),
  add: z.array(z.string()).max(48),
  remove: z.array(z.string()).max(48),
  // every time of the date off (an empty list)
  closeDay: z.boolean(),
  // back to the weekday's weekly times (the date's own times deleted)
  reset: z.boolean(),
});
type DateTimingsPayload = z.infer<typeof dateTimingsPayload>;

const dateTimingsKind: Kind<DateTimingsPayload> = {
  schema: dateTimingsPayload,
  run: async (p, ctx) => {
    const weekday = realDay(p.date) ? weekdayOf(p.date) : null;
    if (!weekday || !inConsultantRange(p.date, ctx.now))
      return refuse("invalid", "اختر يوماً من اليوم إلى 30 يوماً قادمة.");

    // what the date has now: its own times, else its weekday's ONLINE weekly times
    const [own, weekly] = await Promise.all([
      ctx.source.dayOverride(ctx.cid, p.date),
      ctx.source.weekdayTimes(ctx.cid, weekday),
    ]);
    const current = own ?? weekly;

    if (![...p.add, ...p.remove].every((t) => SLOTS.has(t)))
      return { before: { date: p.date, own, weekly }, plan: refuse("invalid", "الأوقات تكون كل نصف ساعة، مثل 17:00 أو 17:30.") };
    if (p.add.some((t) => p.remove.includes(t)))
      return { before: { date: p.date, own, weekly }, plan: refuse("invalid", "نفس الوقت مطلوب إضافته وحذفه.") };
    // a time already passed today can't be added
    if (p.date === ctx.now.date && p.add.some((t) => t <= ctx.now.time))
      return { before: { date: p.date, own, weekly }, plan: refuse("invalid", "لا يمكن إضافة وقت مضى من اليوم.") };

    const after = p.reset
      ? weekly
      : p.closeDay
        ? []
        : [...new Set([...current.filter((t) => !p.remove.includes(t)), ...p.add])].sort();
    if (p.reset ? own === null : own !== null ? after.join() === own.join() : after.join() === weekly.join())
      return { before: { date: p.date, own, weekly }, plan: refuse("unchanged") };
    const added = after.filter((t) => !current.includes(t));
    const removed = current.filter((t) => !after.includes(t)).filter((t) => !(p.date === ctx.now.date && t <= ctx.now.time));

    // a removed time with a paid session or an unpaid booking still holding it: the booking stays
    // (the card says so). both are part of the state the confirm compares: a new one refuses it
    const [paid, held] = await Promise.all([
      ctx.source.paidSessionsAt(ctx.cid, removed, p.date),
      ctx.source.heldSessionsAt(ctx.cid, p.date, removed),
    ]);
    const bookedTimes = [...new Set(paid.filter((s) => s.date === p.date && removed.includes(s.time)).map((s) => s.time))].sort();
    const heldTimes = [...new Set(held.filter((s) => s.date === p.date && removed.includes(s.time)).map((s) => s.time))]
      .filter((t) => !bookedTimes.includes(t))
      .sort();
    const before = { date: p.date, own, weekly, booked: bookedTimes, held: heldTimes };

    const when = (time: string) => `${orderDateLabel(p.date, ctx.now.date)} ${timeToArabic(time)}`;
    return {
      before,
      plan: {
        after: { date: p.date, own: p.reset ? null : after },
        title: CHANGE_CARD.titles.DATE_TIMINGS(`${WEEKDAY_LABELS[weekday]} ${p.date}`),
        subtitle: p.reset ? CHANGE_CARD.backToWeekly : CHANGE_CARD.oneDay,
        lines: [
          ...(added.length ? [{ label: CHANGE_LINES.added, before: null, after: timesList(added) }] : []),
          ...(removed.length ? [{ label: CHANGE_LINES.removed, before: timesList(removed), after: null }] : []),
          { label: CHANGE_LINES.times, before: timesList(current), after: timesList(after) },
        ],
        warnings: [
          ...bookedTimes.map((t) => CHANGE_WARNINGS.bookedStays(when(t))),
          ...heldTimes.map((t) => CHANGE_WARNINGS.heldStays(when(t))),
        ].slice(0, MAX_CHANGE_WARNINGS),
        result: [CHANGE_RESULT.times(orderDateLabel(p.date, ctx.now.date), timesList(after))],
        apply: () => (p.reset ? ctx.source.clearDayTimes(ctx.cid, p.date) : ctx.source.setDayTimes(ctx.cid, p.date, after)),
      },
    };
  },
};

// ─── coupons ──────────────────────────────────────────────────────────────────

const couponCreatePayload = z.object({
  code: z.string().max(20),
  discount: z.number(),
  uses: z.number(),
  startsAt: z.string(),
  endsAt: z.string().nullable(),
  isPublic: z.boolean(),
});
export type CouponPayload = z.infer<typeof couponCreatePayload>;

/**
 * a new coupon's rule that fails, or null: the website form's rules on the server
 * (consultantCouponRules: 1 to 50%, a limit of 1 or more or 0 for unlimited), its end after its
 * start, and the app's code rule (6 letters or digits, stored upper case: codes are matched upper
 * case at checkout)
 * @param c the coupon, its code already normalized
 */
export function couponRuleError(c: CouponPayload): string | null {
  if (!/^[A-Z0-9]{6}$/.test(c.code)) return "رمز الكوبون 6 حروف إنجليزية أو أرقام.";
  if (!realDay(c.startsAt) || (c.endsAt !== null && !realDay(c.endsAt))) return "تاريخ الكوبون غير صحيح.";
  if (c.endsAt !== null && c.endsAt <= c.startsAt) return "تاريخ الانتهاء يكون بعد تاريخ البدء.";
  const valid =
    Number.isInteger(c.uses) &&
    consultantCouponRules.safeParse({
      code: c.code,
      discount: c.discount,
      limits: c.uses,
      starts_at: new Date(c.startsAt),
      expires_at: c.endsAt === null ? null : new Date(c.endsAt),
    }).success;
  return valid ? null : "نسبة الخصم من 1 إلى 50٪، ومرات الاستخدام 1 أو أكثر أو بدون حدود.";
}

const couponCreateKind: Kind<CouponPayload> = {
  schema: couponCreatePayload,
  run: async (c, ctx) => {
    const exists = await ctx.source.codeTaken(c.code);
    const before = { code: c.code, exists };
    if (exists) return { before, plan: refuse("taken") };
    const rule = couponRuleError(c);
    if (rule) return { before, plan: refuse("invalid", rule) };
    return {
      before,
      plan: {
        after: c,
        title: CHANGE_CARD.titles.COUPON_CREATE,
        subtitle: null,
        lines: [
          { label: CHANGE_LINES.code, before: null, after: c.code },
          { label: CHANGE_LINES.discount, before: null, after: `${c.discount}٪` },
          { label: CHANGE_LINES.uses, before: null, after: c.uses === 0 ? CHANGE_LINES.unlimited : String(c.uses) },
          { label: CHANGE_LINES.starts, before: null, after: c.startsAt },
          { label: CHANGE_LINES.ends, before: null, after: c.endsAt ?? CHANGE_LINES.noEnd },
          { label: CHANGE_LINES.visibility, before: null, after: c.isPublic ? CHANGE_LINES.public : CHANGE_LINES.private },
        ],
        warnings: [],
        result: [CHANGE_RESULT.couponOn(c.code, c.discount)],
        apply: () => ctx.source.createCoupon(ctx.cid, c),
      },
    };
  },
};

const couponDeletePayload = z.object({ code: z.string().max(20) });

const couponDeleteKind: Kind<z.infer<typeof couponDeletePayload>> = {
  schema: couponDeletePayload,
  run: async ({ code }, ctx) => {
    // his own coupon only: another's and a missing one are the same not_found
    const coupon = await ctx.source.coupon(ctx.cid, code);
    if (!coupon) return refuse("not_found");
    return {
      before: coupon,
      plan: {
        after: { code: coupon.code, deleted: true },
        title: CHANGE_CARD.titles.COUPON_DELETE,
        subtitle: null,
        lines: [{ label: CHANGE_LINES.code, before: `${coupon.code} · ${coupon.discount}٪`, after: CHANGE_LINES.deleted }],
        warnings: [CHANGE_WARNINGS.couponDeleted],
        result: [CHANGE_RESULT.couponGone(coupon.code)],
        apply: () => ctx.source.deleteCoupon(coupon.code),
      },
    };
  },
};

// ─── prices and packages ──────────────────────────────────────────────────────

const pricesPayload = z.object({
  prices: z.array(z.object({ minutes: z.number().int(), price: z.number() })).max(6),
  packages: z.array(z.object({ count: z.number().int(), cost: z.number().int(), isActive: z.boolean() })).max(6),
});
type PricesPayload = z.infer<typeof pricesPayload>;

type PackageState = { count: number; cost: number; isActive: boolean };
const packageLabel = (p: PackageState | undefined) =>
  p ? `${CHANGE_LINES.currency(p.cost)}، ${p.isActive ? CHANGE_LINES.active : CHANGE_LINES.inactive}` : CHANGE_CARD.none;

const pricesKind: Kind<PricesPayload> = {
  schema: pricesPayload,
  run: async (p, ctx) => {
    const { row, settings } = await ctx.source.prices(ctx.cid);
    if (!row) return refuse("not_found");

    // the packages page's fields (updateConsultantBaseCosts derives the same): his lengths, plus 45
    // while he has an active package
    const fields = basePriceFields(
      effectiveDurations(settings, row.durations),
      row.packages.some((k) => k.isActive),
    );
    const stored = readCosts(row);
    const current: Record<string, number> = {};
    for (const m of fields) if (stored[String(m)] !== undefined) current[String(m)] = stored[String(m)];
    const packagesBefore: PackageState[] = row.packages.map(({ count, cost, isActive }) => ({ count, cost, isActive }));
    const before = { costs: current, packages: packagesBefore };

    // the prices: every field is sent (the save needs them all), the asked ones changed
    const submitted: Record<string, number> = { ...current };
    for (const { minutes, price } of p.prices) {
      if (!fields.includes(minutes)) return { before, plan: refuse("invalid", `مدة ${minutes} دقيقة ليست من مدد جلساتك.`) };
      submitted[String(minutes)] = price;
    }
    const changedCosts = fields.filter((m) => submitted[String(m)] !== current[String(m)]);
    if (changedCosts.length > 0) {
      const check = checkPrices(settings, fields, submitted, stored);
      if (!check.ok) return { before, plan: refuse("invalid", firstPriceError(check.errors)) };
    }

    // the packages: an allowed count, and a new, changed or activated price at least its floor (his
    // 45 price after this change, as the save reads it once the prices are saved)
    if (new Set(p.packages.map((k) => k.count)).size !== p.packages.length)
      return { before, plan: refuse("invalid", "كل باقة تُذكر مرة واحدة.") };
    const price45 = submitted["45"] ?? stored["45"];
    const changes: PackageState[] = [];
    for (const k of p.packages) {
      if (!PACKAGE_SESSION_COUNTS.includes(k.count))
        return { before, plan: refuse("invalid", `الباقات تكون ${PACKAGE_SESSION_COUNTS.join(" أو ")} جلسات.`) };
      const existing = row.packages.find((x) => x.count === k.count);
      if (existing && existing.cost === k.cost && existing.isActive === k.isActive) continue;
      const edited = !existing || existing.cost !== k.cost || (k.isActive && !existing.isActive);
      const floor = packageFloor(price45, k.count, settings.maxPackageDiscountPercent);
      if (edited && k.cost < floor) return { before, plan: refuse("invalid", packageFloorLabel(floor)) };
      changes.push(k);
    }
    if (changedCosts.length === 0 && changes.length === 0) return { before, plan: refuse("unchanged") };

    // the save's "max 3 active": each save is the newest; past 3 active, the oldest switch off
    const base = Date.now();
    const sim = row.packages.map((k) => ({ count: k.count, cost: k.cost, isActive: k.isActive, at: k.updatedAt.getTime() }));
    const switchedOff: number[] = [];
    changes.forEach((k, i) => {
      let pkg = sim.find((x) => x.count === k.count);
      if (!pkg) {
        pkg = { ...k, at: 0 };
        sim.push(pkg);
      }
      Object.assign(pkg, { cost: k.cost, isActive: k.isActive, at: base + i + 1 });
      if (!k.isActive) return;
      const active = sim.filter((x) => x.isActive).sort((a, b) => a.at - b.at);
      for (const off of active.slice(0, Math.max(0, active.length - 3))) {
        off.isActive = false;
        switchedOff.push(off.count);
      }
    });
    const packagesAfter: PackageState[] = sim
      .map(({ count, cost, isActive }) => ({ count, cost, isActive }))
      .sort((a, b) => a.count - b.count);
    const costsAfter: Record<string, number> = {};
    for (const m of fields) if (submitted[String(m)] !== undefined) costsAfter[String(m)] = submitted[String(m)];

    const packageLines = packagesAfter
      .map((after) => ({ after, before: packagesBefore.find((x) => x.count === after.count) }))
      .filter(({ after, before: b }) => !b || b.cost !== after.cost || b.isActive !== after.isActive)
      .map(({ after, before: b }) => ({ label: CHANGE_LINES.packageOf(after.count), before: b ? packageLabel(b) : null, after: packageLabel(after) }));

    const lines = [
      ...changedCosts.map((m) => ({
        label: CHANGE_LINES.price(m),
        before: current[String(m)] !== undefined ? CHANGE_LINES.currency(current[String(m)]) : null,
        after: CHANGE_LINES.currency(submitted[String(m)]),
      })),
      ...packageLines,
    ].slice(0, 16);

    return {
      before,
      plan: {
        after: { costs: costsAfter, packages: packagesAfter },
        title: CHANGE_CARD.titles.PRICES,
        subtitle: null,
        lines,
        warnings: switchedOff.map(CHANGE_WARNINGS.packageOff),
        result: lines.map((l) => CHANGE_RESULT.now(l.label, l.after)),
        // the packages page's saves, in its order: the prices, then each package
        apply: async () => {
          if (changedCosts.length > 0 && !(await ctx.source.setBaseCosts(ctx.cid, costsAfter)).success) return false;
          for (const k of changes) {
            if (!(await ctx.source.upsertPackage(ctx.cid, k.count, k.cost, k.isActive)).success) return false;
          }
          return true;
        },
      },
    };
  },
};

// ─── discounts ────────────────────────────────────────────────────────────────

const discountPayload = z.object({ did: z.number().int(), join: z.boolean() });

const discountKind: Kind<z.infer<typeof discountPayload>> = {
  schema: discountPayload,
  run: async ({ did, join }, ctx) => {
    // the platform's campaigns he can see (status on, not a center's)
    const discount = (await ctx.source.discounts(ctx.cid)).find((d) => d.did === did);
    if (!discount) return refuse("not_found");
    const before = { did, joined: discount.joined };
    if (discount.joined === join) return { before, plan: refuse("unchanged") };

    // "now" as the site's pricing reads it (the app's join route does the same)
    const ended = new Date(discount.endDate) < ctx.now.iso;
    const running = new Date(discount.startDate) <= ctx.now.iso && !ended;
    if (join && ended) return { before, plan: refuse("ended") };

    const state = (joined: boolean) => (joined ? CHANGE_LINES.joined : CHANGE_LINES.notJoined);
    return {
      before,
      plan: {
        after: { did, joined: join },
        title: CHANGE_CARD.titles.DISCOUNT_MEMBERSHIP,
        subtitle: null,
        lines: [{ label: discount.name.slice(0, 60), before: state(discount.joined), after: state(join) }],
        // leaving a running campaign is allowed: it stops applying right away
        warnings: !join && running ? [CHANGE_WARNINGS.discountStops] : [],
        result: [CHANGE_RESULT.now(discount.name.slice(0, 60), state(join))],
        apply: () => ctx.source.setDiscount(ctx.cid, did, join),
      },
    };
  },
};

const KINDS: { [K in AgentChangeKind]: Kind<KindPayload<K>> } = {
  WEEKDAY_TIMINGS: timingsKind,
  DATE_TIMINGS: dateTimingsKind,
  COUPON_CREATE: couponCreateKind,
  COUPON_DELETE: couponDeleteKind,
  PRICES: pricesKind,
  DISCOUNT_MEMBERSHIP: discountKind,
};

type KindPayloads = {
  WEEKDAY_TIMINGS: TimingsPayload;
  DATE_TIMINGS: DateTimingsPayload;
  COUPON_CREATE: CouponPayload;
  COUPON_DELETE: z.infer<typeof couponDeletePayload>;
  PRICES: PricesPayload;
  DISCOUNT_MEMBERSHIP: z.infer<typeof discountPayload>;
};
export type KindPayload<K extends AgentChangeKind> = KindPayloads[K];

const kindOf = (kind: AgentChangeKind) => KINDS[kind] as unknown as Kind<unknown>;

// ─── the tools' inputs ────────────────────────────────────────────────────────

type Normalized<K extends AgentChangeKind> = { kind: K; payload: KindPayload<K> } | Refusal;

/**
 * a weekly timings request as its change: the weekday and the times to add and remove
 * @param input the tool's input
 */
export function timingsRequest(input: z.infer<typeof proposeWeekdayTimingsInput>): Normalized<"WEEKDAY_TIMINGS"> {
  if (!input.weekday) return refuse("invalid", "حدّد اليوم المطلوب تعديل مواقيته.");
  const add = [...new Set(input.add ?? [])];
  const remove = [...new Set(input.remove ?? [])];
  if (add.length === 0 && remove.length === 0) return refuse("invalid", "حدّد الأوقات المطلوب إضافتها أو حذفها.");
  return { kind: "WEEKDAY_TIMINGS", payload: { weekday: input.weekday, add, remove } };
}

/**
 * one date's timings request as its change: the times to add and remove, the whole day off
 * (closeDay) or back to the weekly times (reset)
 * @param input the tool's input
 */
export function dateTimingsRequest(input: z.infer<typeof proposeDateTimingsInput>): Normalized<"DATE_TIMINGS"> {
  const add = [...new Set(input.add ?? [])];
  const remove = [...new Set(input.remove ?? [])];
  const closeDay = input.closeDay === true;
  const reset = input.reset === true;
  if (closeDay && reset) return refuse("invalid", "اختر إغلاق اليوم أو رجوعه لمواقيتك الأسبوعية.");
  if ((closeDay || reset) && (add.length > 0 || remove.length > 0))
    return refuse("invalid", "إغلاق اليوم أو رجوعه لمواقيتك الأسبوعية يكون بدون أوقات تضاف أو تحذف.");
  if (!closeDay && !reset && add.length === 0 && remove.length === 0)
    return refuse("invalid", "حدّد الأوقات المطلوب إضافتها أو حذفها.");
  return { kind: "DATE_TIMINGS", payload: { date: input.date, add, remove, closeDay, reset } };
}

/**
 * a coupon request as its change: a delete by code, or a new coupon (the percent, the uses per
 * client and the end, or no end, are needed; it starts today and is public unless asked otherwise)
 * @param input the tool's input
 * @param today riyadh today
 */
export function couponRequest(
  input: z.infer<typeof proposeCouponInput>,
  today: string,
): Normalized<"COUPON_CREATE"> | Normalized<"COUPON_DELETE"> {
  const code = normalizeCouponCode(input.code);
  if (input.action === "delete") return { kind: "COUPON_DELETE", payload: { code } };
  if (input.discount === undefined || input.uses === undefined || input.endsAt === undefined)
    return refuse("invalid", "نسبة الخصم ومرات الاستخدام لكل عميل وتاريخ الانتهاء (أو بدون تاريخ انتهاء) مطلوبة.");
  return {
    kind: "COUPON_CREATE",
    payload: {
      code,
      discount: input.discount,
      uses: input.uses,
      startsAt: input.startsAt ?? today,
      endsAt: input.endsAt,
      isPublic: input.isPublic ?? true,
    },
  };
}

/**
 * a prices request as its change
 * @param input the tool's input
 */
export function pricesRequest(input: z.infer<typeof proposePricesInput>): Normalized<"PRICES"> {
  const prices = input.prices ?? [];
  const packages = input.packages ?? [];
  if (prices.length === 0 && packages.length === 0) return refuse("invalid", "حدّد السعر أو الباقة المطلوب تعديلها.");
  if (new Set(prices.map((p) => p.minutes)).size !== prices.length)
    return refuse("invalid", "كل مدة تُذكر مرة واحدة.");
  return { kind: "PRICES", payload: { prices, packages } };
}

/**
 * a discount request as its change (with a campaign and join / leave)
 * @param input the tool's input
 */
export function discountRequest(
  input: z.infer<typeof proposeDiscountMembershipInput>,
): Normalized<"DISCOUNT_MEMBERSHIP"> {
  if (input.did === undefined || input.join === undefined) return refuse("invalid", "حدّد الخصم والانضمام أو الخروج.");
  return { kind: "DISCOUNT_MEMBERSHIP", payload: { did: input.did, join: input.join } };
}

// ─── propose ──────────────────────────────────────────────────────────────────

export const noChange = (note: Note, message: string | null = null, extra: Partial<ProposeOutput> = {}): ProposeOutput => ({
  change: null,
  note,
  message,
  options: [],
  ...extra,
});

export type ChangeContext = { source: AgentChangeSource; cid: number; userId: string };

/**
 * build a change from the consultant's own data and save it pending, for the card's confirm. never
 * writes anything else
 * @param request a normalized request (timingsRequest …), or why there is none
 * @param context the session consultant and the source
 */
export async function proposeAgentChange<K extends AgentChangeKind>(
  request: Normalized<K>,
  context: ChangeContext,
): Promise<ProposeOutput> {
  if (isRefusal(request)) return noChange(request.note, request.message ?? null);
  const ctx: Ctx = { ...context, now: timeZone() };

  if (!(await ctx.source.approved(ctx.userId, ctx.cid))) return noChange("not_approved");
  const limit = await changeLimit(ctx.source, ctx.cid);
  if (limit !== "allowed") return noChange(limitRefusal(limit));

  const evaluated = await kindOf(request.kind).run(request.payload, ctx);
  if (isRefusal(evaluated)) return noChange(evaluated.note, evaluated.message ?? null);
  const { before, plan } = evaluated;
  if (isRefusal(plan)) return noChange(plan.note, plan.message ?? null);

  const { id } = await ctx.source.save({
    userId: ctx.userId,
    cid: ctx.cid,
    kind: request.kind,
    payload: request.payload as Json,
    before,
    after: plan.after,
    warnings: plan.warnings,
    expiresAt: new Date(Date.now() + AI_AGENT_CHANGE_MINUTES * 60_000),
  });

  return {
    change: {
      changeId: id,
      kind: request.kind,
      title: plan.title,
      subtitle: plan.subtitle,
      lines: plan.lines,
      warnings: plan.warnings.slice(0, 8),
      expiresInMinutes: AI_AGENT_CHANGE_MINUTES,
    },
    note: null,
    message: null,
    options: [],
  };
}

/**
 * the platform's campaigns he can still join or leave (not ended), for the discount tool's pick
 * @param context the session consultant and the source
 */
export async function discountOptions(context: ChangeContext): Promise<ProposeOutput["options"]> {
  const now = timeZone().iso;
  return (await context.source.discounts(context.cid))
    .filter((d) => new Date(d.endDate) >= now)
    .slice(0, 10)
    .map((d) => ({
      did: d.did,
      name: d.name.slice(0, 120),
      joined: d.joined,
      endsAt: riyadhDateString(new Date(d.endDate)),
    }));
}

// ─── confirm ──────────────────────────────────────────────────────────────────

const refused = (reason: ChangeReason): ConfirmChangeResult => ({ ok: false, reason, message: CHANGE_ERRORS[reason] });

// the session's own consultant (consultant mode with its cid), or null
const sessionConsultant = (client: AgentClient) =>
  client.mode === "consultant" && client.userId && client.cid ? { userId: client.userId, cid: client.cid } : null;

/**
 * the change card's "تأكيد": apply one pending change, once
 * @param body the request's json body ({ changeId })
 * @param client the request's client (the session)
 * @param source the database (the tests pass another)
 */
export async function confirmAgentChange(
  body: unknown,
  client: AgentClient,
  source: AgentChangeSource = dbChangeSource,
): Promise<ConfirmChangeResult> {
  // 1. the session's own approved consultant
  const me = sessionConsultant(client);
  if (!me) return refused("not_found");
  const parsed = confirmChangeInput.safeParse(body);
  if (!parsed.success) return refused("invalid_input");
  if (!(await source.approved(me.userId, me.cid))) return refused("not_approved");

  // 2. his pending, unexpired change (another's, a used one and a missing one are the same), claimed once
  const row = await source.load(parsed.data.changeId, me.cid, me.userId);
  if (!row || row.state !== AiAgentChangeState.PENDING || row.expiresAt.getTime() <= Date.now()) return refused("not_found");
  if (!(await source.claim(row.id))) return refused("not_found");

  const ctx: Ctx = { source, ...me, now: timeZone() };
  const kind = row.kind as AgentChangeKind;
  const log = (before: Json, after: Json) => ({ cid: me.cid, userId: me.userId, kind, before, after });
  // from here every stop ends the change (the agent prepares a new one)
  const end = async (reason: ChangeReason, changed?: ReturnType<typeof log>) => {
    try {
      await source.finish(row.id, { applied: false, failure: reason, log: changed });
    } catch (error) {
      console.error(`[ai-agent] change ${row.id}: finish: ${errorLineOf(error)}`);
    }
    return refused(reason);
  };

  try {
    // 3. built again from the database: the same state as the card, and still valid
    const handler = kindOf(kind);
    const payload = handler.schema.safeParse(row.payload);
    if (!payload.success) return end("failed");
    const evaluated = await handler.run(payload.data, ctx);
    if (isRefusal(evaluated) || stableJson(evaluated.before) !== stableJson(row.before)) return end("changed");
    const { before, plan } = evaluated;
    if (isRefusal(plan)) return end(plan.note === "invalid" ? "failed" : "changed");

    // 4. the daily limit
    const limit = await changeLimit(source, me.cid);
    if (limit !== "allowed") return end(limitRefusal(limit));

    // 5. the dashboard's save(s), then the log
    if (await plan.apply()) {
      await source.finish(row.id, { applied: true, log: log(before, plan.after) });
      return { ok: true, now: plan.result };
    }

    // a save that stopped part way (the prices, then each package): what is there now is logged
    const again = await handler.run(payload.data, ctx);
    const now = isRefusal(again) ? (again.note === "not_found" ? { gone: true } : null) : again.before;
    return end("failed", now !== null && stableJson(now) !== stableJson(before) ? log(before, now) : undefined);
  } catch (error) {
    console.error(`[ai-agent] change ${row.id}: ${errorLineOf(error)}`);
    return end("server_error");
  }
}

// a cancel's reason in the usage log (the pending change ends CANCELLED: nothing applied). rows
// cancelled before the CANCELLED state ended FAILED with it as their failure
export const CANCELLED = "cancelled";

/**
 * the change card's "إلغاء": discard one pending change, once (the same claim as a confirm, so a
 * confirm and a cancel never both run). nothing else is written and the daily limit doesn't count it
 * @param body the request's json body ({ changeId })
 * @param client the request's client (the session)
 * @param source the database (the tests pass another)
 */
export async function cancelAgentChange(
  body: unknown,
  client: AgentClient,
  source: AgentChangeSource = dbChangeSource,
): Promise<ConfirmChangeResult> {
  const me = sessionConsultant(client);
  if (!me) return refused("not_found");
  const parsed = confirmChangeInput.safeParse(body);
  if (!parsed.success) return refused("invalid_input");

  const row = await source.load(parsed.data.changeId, me.cid, me.userId);
  if (!row || row.state !== AiAgentChangeState.PENDING || row.expiresAt.getTime() <= Date.now()) return refused("not_found");
  if (!(await source.claim(row.id))) return refused("not_found");
  try {
    await source.finish(row.id, { applied: false, cancelled: true });
    return { ok: true, now: [], cancelled: true };
  } catch (error) {
    console.error(`[ai-agent] change ${row.id}: cancel: ${errorLineOf(error)}`);
    return refused("server_error");
  }
}

/**
 * the change endpoint's answer: its action (a cancel, else a confirm)
 * @param body the request's json body ({ changeId, action? })
 * @param client the request's client (the session)
 * @param source the database (the tests pass another)
 */
export function answerAgentChange(
  body: unknown,
  client: AgentClient,
  source: AgentChangeSource = dbChangeSource,
): Promise<ConfirmChangeResult> {
  const parsed = confirmChangeInput.safeParse(body);
  return parsed.success && parsed.data.action === "cancel"
    ? cancelAgentChange(body, client, source)
    : confirmAgentChange(body, client, source);
}

/**
 * a change answer as the usage log reads it: a cancel is a refusal ("cancelled"), the rest as is
 * @param result the confirm's or the cancel's answer
 */
export const changeUsageResult = (result: ConfirmChangeResult): { ok: true } | { ok: false; reason: string } =>
  result.ok ? (result.cancelled ? { ok: false, reason: CANCELLED } : { ok: true }) : result;
