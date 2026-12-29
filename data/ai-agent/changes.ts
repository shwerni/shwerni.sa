import "server-only";

// shwerni ai agent: the consultant's changes. the pending changes (AiAgentPendingChange: a write
// tool saves one, the card's confirm claims it once, PENDING → APPLYING, and ends it APPLIED with
// its log row or FAILED with a reason) and the reads the change cards are built from. every read
// is scoped to the session consultant's own cid; the writes themselves are the dashboard's own
// data functions (lib/ai-agent/changes.ts dbChangeSource), never a query here

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  AiAgentChangeState,
  PaymentState,
  TimingType,
  type AiAgentChangeKind,
  type Weekday,
} from "@/lib/generated/prisma/enums";

// constants
import { UNPAID_HOLD_MINUTES } from "@/constants/booking";

// utils
import { dateToWeekDay, riyadhDateString } from "@/utils/date";

// ─── pending changes ──────────────────────────────────────────────────────────

export type PendingChangeRow = {
  id: string;
  userId: string;
  cid: number;
  kind: AiAgentChangeKind;
  payload: unknown;
  before: unknown;
  state: AiAgentChangeState;
  expiresAt: Date;
};

/**
 * save a pending change (PENDING) for the card's confirm
 * @param data the session's user and consultant, the change and what the card showed
 */
export async function createPendingChange(data: {
  userId: string;
  cid: number;
  kind: AiAgentChangeKind;
  payload: Prisma.InputJsonValue;
  before: Prisma.InputJsonValue;
  after: Prisma.InputJsonValue;
  warnings: string[];
  expiresAt: Date;
}): Promise<{ id: string }> {
  return prisma.aiAgentPendingChange.create({ data, select: { id: true } });
}

/**
 * one pending change of this consultant and account, or null: another's and a missing one read the
 * same
 * @param id the card's change id
 * @param cid the session consultant
 * @param userId the session's user
 */
export async function getPendingChange(id: string, cid: number, userId: string): Promise<PendingChangeRow | null> {
  return prisma.aiAgentPendingChange.findFirst({
    where: { id, cid, userId },
    select: { id: true, userId: true, cid: true, kind: true, payload: true, before: true, state: true, expiresAt: true },
  });
}

export type ChangeStateRow = { id: string; state: AiAgentChangeState; failure: string | null; expiresAt: Date };

/**
 * the states of the history's change cards, this consultant's and account's only (another's ids
 * aren't returned)
 * @param ids the cards' change ids
 * @param cid the session consultant
 * @param userId the session's user
 */
export async function getChangeStates(ids: string[], cid: number, userId: string): Promise<ChangeStateRow[]> {
  if (ids.length === 0) return [];
  return prisma.aiAgentPendingChange.findMany({
    where: { id: { in: ids.slice(0, 50) }, cid, userId },
    select: { id: true, state: true, failure: true, expiresAt: true },
  });
}

/**
 * claim a change for one confirm: PENDING and not expired → APPLYING. false when another confirm got
 * it first, or it was used or expired
 */
export async function claimPendingChange(id: string): Promise<boolean> {
  const { count } = await prisma.aiAgentPendingChange.updateMany({
    where: { id, state: AiAgentChangeState.PENDING, expiresAt: { gt: new Date() } },
    data: { state: AiAgentChangeState.APPLYING },
  });
  return count === 1;
}

/**
 * the confirm's end: APPLIED or FAILED (a reason code), and the log row of whatever was applied,
 * in one transaction
 * @param id the change
 * @param end the state, the failure's reason, and the log (before and after) when anything changed
 */
export async function finishPendingChange(
  id: string,
  end: {
    applied: boolean;
    // the consultant cancelled it: CANCELLED, with no failure
    cancelled?: boolean;
    failure?: string;
    log?: { cid: number; userId: string; kind: AiAgentChangeKind; before: Prisma.InputJsonValue; after: Prisma.InputJsonValue };
  },
): Promise<void> {
  const update = prisma.aiAgentPendingChange.update({
    where: { id },
    data: end.applied
      ? { state: AiAgentChangeState.APPLIED, appliedAt: new Date() }
      : end.cancelled
        ? { state: AiAgentChangeState.CANCELLED }
        : { state: AiAgentChangeState.FAILED, failure: end.failure ?? "failed" },
  });
  if (!end.log) {
    await update;
    return;
  }
  await prisma.$transaction([update, prisma.aiAgentChangeLog.create({ data: { changeId: id, ...end.log } })]);
}

/**
 * changes applied (logged) for this consultant since a time (the daily limit)
 * @param cid the session consultant
 * @param since the window's start
 */
export async function countAppliedChanges(cid: number, since: Date): Promise<number> {
  return prisma.aiAgentChangeLog.count({ where: { cid, createdAt: { gte: since } } });
}

// ─── what the cards are built from ────────────────────────────────────────────

/**
 * the consultant's weekly ONLINE times on a weekday (the rows updateTimings replaces), sorted
 * @param cid the session consultant
 * @param day the weekday
 */
export async function getWeekdayTimes(cid: number, day: Weekday): Promise<string[]> {
  const rows = await prisma.consultantTiming.findMany({
    where: { consultantId: cid, day, type: TimingType.ONLINE },
    select: { time: true },
  });
  return [...new Set(rows.map((r) => r.time))].sort();
}

/**
 * the consultant's paid sessions at these times from a day on (the caller keeps one weekday)
 * @param cid the session consultant
 * @param times HH:mm
 * @param fromDate yyyy-MM-dd (riyadh today)
 */
export async function getPaidSessionsAt(
  cid: number,
  times: string[],
  fromDate: string,
): Promise<{ date: string; time: string }[]> {
  if (times.length === 0) return [];
  return prisma.meeting.findMany({
    where: {
      time: { in: times },
      date: { gte: fromDate },
      orders: { consultantId: cid, payment: { payment: PaymentState.PAID } },
    },
    select: { date: true, time: true },
    orderBy: [{ date: "asc" }, { time: "asc" }],
    take: 200,
  });
}

/**
 * the consultant's unpaid bookings still holding these times on one date (new or processing,
 * younger than UNPAID_HOLD_MINUTES: freeSlotWhere's hold)
 * @param cid the session consultant
 * @param date yyyy-MM-dd
 * @param times HH:mm
 */
export async function getHeldSessionsAt(cid: number, date: string, times: string[]): Promise<{ date: string; time: string }[]> {
  if (times.length === 0) return [];
  return prisma.meeting.findMany({
    where: {
      date,
      time: { in: times },
      orders: {
        consultantId: cid,
        created_at: { gt: new Date(Date.now() - UNPAID_HOLD_MINUTES * 60_000) },
        payment: { payment: { in: [PaymentState.NEW, PaymentState.PROCESSING] } },
      },
    },
    select: { date: true, time: true },
    orderBy: { time: "asc" },
    take: 50,
  });
}

/**
 * one date's own times (consultant_day_overrides), or null when the date has none (its weekday's
 * weekly times apply)
 * @param cid the session consultant
 * @param date yyyy-MM-dd
 */
export async function getDayOverride(cid: number, date: string): Promise<string[] | null> {
  const row = await prisma.consultantDayOverride.findUnique({
    where: { consultantId_date: { consultantId: cid, date } },
    select: { times: true },
  });
  return row ? [...row.times].sort() : null;
}

/**
 * the consultant's dates from a day on that have their own times, on one weekday (a weekly change
 * doesn't reach them), ascending
 * @param cid the session consultant
 * @param day the weekday
 * @param fromDate yyyy-MM-dd (riyadh today)
 */
export async function getOwnTimesDates(cid: number, day: Weekday, fromDate: string): Promise<string[]> {
  const rows = await prisma.consultantDayOverride.findMany({
    where: { consultantId: cid, date: { gte: fromDate } },
    select: { date: true },
    orderBy: { date: "asc" },
    take: 60,
  });
  return rows.map((r) => r.date).filter((date) => dateToWeekDay(new Date(`${date}T12:00:00Z`)) === day);
}

// one of the consultant's coupons as the card shows it (never its users)
export type OwnCouponRow = {
  code: string;
  discount: number;
  limits: number | null;
  startsAt: string | null;
  expiresAt: string | null;
  isPublic: boolean;
};

/**
 * one of the consultant's own coupons by its code, or null: another's and a missing one read the
 * same
 * @param cid the session consultant
 * @param code the normalized code
 */
export async function getOwnCoupon(cid: number, code: string): Promise<OwnCouponRow | null> {
  const coupon = await prisma.coupon.findFirst({
    where: { code, consultantId: cid },
    select: { code: true, discount: true, limits: true, starts_at: true, expires_at: true, visibility: true },
  });
  if (!coupon) return null;
  return {
    code: coupon.code,
    discount: coupon.discount,
    limits: coupon.limits,
    startsAt: coupon.starts_at ? riyadhDateString(coupon.starts_at) : null,
    expiresAt: coupon.expires_at ? riyadhDateString(coupon.expires_at) : null,
    isPublic: coupon.visibility === "PUBLIC",
  };
}

// the consultant's prices and packages (the packages page's save reads the same)
export type OwnPricesRow = {
  cost30: number;
  cost45: number;
  cost60: number;
  costs: unknown;
  durations: number[];
  packages: { count: number; cost: number; isActive: boolean; updatedAt: Date }[];
};

/**
 * the consultant's prices (columns and the costs json), his lengths and every package
 * @param cid the session consultant
 */
export async function getOwnPrices(cid: number): Promise<OwnPricesRow | null> {
  const row = await prisma.consultant.findUnique({
    where: { cid },
    select: {
      cost30: true,
      cost45: true,
      cost60: true,
      costs: true,
      durations: true,
      packages: { select: { count: true, cost: true, isActive: true, updated_at: true }, orderBy: { count: "asc" } },
    },
  });
  if (!row) return null;
  return {
    ...row,
    packages: row.packages.map(({ updated_at, ...p }) => ({ ...p, updatedAt: updated_at })),
  };
}
