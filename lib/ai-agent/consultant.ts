import "server-only";

// shwerni ai agent: the consultant mode's reads as the consultant tools and the link checker see
// them. the rows come from a consultant source (data/ai-agent/consultant.ts reads the database,
// scoped to the session consultant's cid; the eval passes in-memory data). one rule
// (consultantLink) decides both the buttons a card shows and where the link checker redirects,
// at riyadh now. no output here holds a link, a token or a client's phone

// packages
import { differenceInCalendarDays, parseISO } from "date-fns";

// prisma data
import {
  getConsultantDayOrders,
  getConsultantDaySlots,
  getConsultantOrder,
  type ConsultantMeetingRow,
  type ConsultantOrderRow,
  type ConsultantSlotRow,
} from "@/data/ai-agent/consultant";
import {
  getConsultantMonthDues,
  getConsultantMonthStats,
  type ConsultantMonthDues,
  type ConsultantMonthStats,
} from "@/data/ai-agent/consultant-summary";

// constants
import {
  AI_AGENT_CONSULTANT_LOOKUPS_DAY,
  CONSULTANT_DAYS_AHEAD,
  MAX_DAY_ORDERS,
  MAX_DAY_SLOTS,
} from "@/constants/ai-agent/limits";

// utils
import { dateToWeekDay, timeToArabic } from "@/utils/date";

// lib
import { rateLimit } from "@/lib/rate-limit";
import { orderDateLabel, sessionStatus, type RiyadhNow } from "@/lib/ai-agent/orders";
import { CONSULTANT_ACTIONS, type AgentConsultantAction } from "@/lib/ai-agent/schemas";

// types
import type { z } from "zod";
import type {
  agentConsultantSession,
  getConsultantSummaryOutput,
  getDayTimingsOutput,
  getOrderLinksOutput,
} from "@/lib/ai-agent/schemas";
type ConsultantSession = z.infer<typeof agentConsultantSession>;
type DaySlot = z.infer<typeof getDayTimingsOutput>["slots"][number];
type ConsultantSummary = z.infer<typeof getConsultantSummaryOutput>;

// where the consultant tools read: every read is the session consultant's own only
export type AgentConsultantSource = {
  // his weekly times for the day's weekday, with what holds each one that day
  slots: (cid: number, date: string) => Promise<ConsultantSlotRow[]>;
  // his paid sessions on the day (one row per session)
  day: (cid: number, date: string) => Promise<ConsultantOrderRow[]>;
  // one of his paid orders, null when it isn't his or doesn't exist
  order: (cid: number, oid: number) => Promise<ConsultantOrderRow | null>;
  // his numbers for one riyadh month (yyyy-MM)
  month: (cid: number, month: string) => Promise<ConsultantMonthStats>;
  // his dues for one riyadh month, as the dues page totals them
  dues: (cid: number, month: string) => Promise<ConsultantMonthDues>;
};

export const dbConsultantSource: AgentConsultantSource = {
  slots: getConsultantDaySlots,
  day: getConsultantDayOrders,
  order: getConsultantOrder,
  month: getConsultantMonthStats,
  dues: getConsultantMonthDues,
};

/**
 * one more consultant read today for this account (the tools and the link checker share the count)
 * @param userId the session's user id
 */
export const withinConsultantLookups = (userId: string) =>
  rateLimit(`ai-agent:consultant:${userId}`, AI_AGENT_CONSULTANT_LOOKUPS_DAY);

/**
 * is the day one the consultant can ask about: riyadh today up to CONSULTANT_DAYS_AHEAD after it
 * (a date that doesn't exist is out of range)
 * @param date yyyy-MM-dd
 * @param now riyadh now
 */
export function inConsultantRange(date: string, now: RiyadhNow): boolean {
  const days = differenceInCalendarDays(parseISO(date), parseISO(now.date));
  return Number.isFinite(days) && days >= 0 && days <= CONSULTANT_DAYS_AHEAD;
}

// the weekday of a calendar day, independent of the server's time zone (null: no such day)
export function weekdayOf(date: string) {
  const day = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(day.getTime()) ? null : dateToWeekDay(day);
}

/**
 * the client's first name only (the consultant's dashboard shows the full name; the chat doesn't
 * need it)
 * @param name the order's name
 */
export function clientFirstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first ? first.slice(0, 40) : "العميل";
}

/**
 * where one of the consultant's buttons goes, or null when the session doesn't allow it now. the
 * card's buttons and the link checker both ask this:
 * - cjoin: that session is upcoming or now; the meeting page lets him in by his login (no token)
 * - cchat: that session's chat in his dashboard (the page checks his login and the payment again)
 * @param order the order (already his own and paid)
 * @param action the button
 * @param session the session the button is about
 * @param now riyadh now
 */
export function consultantLink(
  order: ConsultantOrderRow,
  action: AgentConsultantAction,
  session: number,
  now: RiyadhNow,
): string | null {
  const meeting = order.meetings.find((m) => m.session === session) ?? null;
  if (!meeting) return null;
  switch (action) {
    case "cjoin": {
      const status = sessionStatus(meeting, now);
      return status === "upcoming" || status === "now" ? `/meetings/${encodeURIComponent(meeting.mid)}` : null;
    }
    case "cchat":
      return `/dashboard/chats/${encodeURIComponent(meeting.mid)}`;
  }
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

// one session of an order, as the cards show it
function sessionFor(order: ConsultantOrderRow, meeting: ConsultantMeetingRow, now: RiyadhNow): ConsultantSession {
  return {
    oid: order.oid,
    session: meeting.session,
    sessionCount: clamp(order.multiple ? order.sessionCount : 1, 1, 100),
    dateLabel: orderDateLabel(meeting.date, now.date),
    time: meeting.time,
    timeLabel: timeToArabic(meeting.time),
    duration: clamp(meeting.duration, 0, 600),
    clientFirstName: clientFirstName(order.clientName),
    status: sessionStatus(meeting, now),
    actions: CONSULTANT_ACTIONS.filter((action) => consultantLink(order, action, meeting.session, now) !== null),
  };
}

/**
 * the day's sessions, by time (at most MAX_DAY_ORDERS)
 * @param rows his paid sessions that day (one row per session)
 * @param date the day
 * @param now riyadh now
 */
export function daySessions(rows: ConsultantOrderRow[], date: string, now: RiyadhNow): ConsultantSession[] {
  return rows
    .flatMap((order) => order.meetings.filter((m) => m.date === date).map((m) => sessionFor(order, m, now)))
    .sort((a, b) => a.time.localeCompare(b.time) || a.oid - b.oid)
    .slice(0, MAX_DAY_ORDERS);
}

/**
 * the day's timeline: his weekly times for that weekday and any session booked at another time,
 * each with its state. a session running now is booked and current; earlier times today are
 * passed; then booked, held, free
 * @param rows his weekly times with what holds them that day
 * @param sessions his sessions that day (daySessions)
 * @param date the day
 * @param now riyadh now
 */
export function daySlots(
  rows: ConsultantSlotRow[],
  sessions: ConsultantSession[],
  date: string,
  now: RiyadhNow,
): DaySlot[] {
  const holds = new Map(rows.map((r) => [r.time, r]));
  const sessionTimes = new Set(sessions.map((s) => s.time));
  const current = new Set(sessions.filter((s) => s.status === "now").map((s) => s.time));
  const times = [...new Set([...holds.keys(), ...sessionTimes])].sort();

  return times.slice(0, MAX_DAY_SLOTS + MAX_DAY_ORDERS).map((time) => {
    const hold = holds.get(time);
    const base = { time, label: timeToArabic(time), current: current.has(time) };
    if (base.current) return { ...base, state: "booked" as const };
    if (date === now.date && time <= now.time) return { ...base, state: "passed" as const };
    if (hold?.booked || sessionTimes.has(time)) return { ...base, state: "booked" as const };
    if (hold?.held) return { ...base, state: "held" as const };
    return { ...base, state: "free" as const };
  });
}

/**
 * one order's sessions with their buttons, or not found
 * @param order the order, or null (not his, or no such order: the same answer)
 * @param now riyadh now
 */
export function orderLinks(order: ConsultantOrderRow | null, now: RiyadhNow): z.infer<typeof getOrderLinksOutput> {
  if (!order || order.meetings.length === 0) return { found: false, reason: "not_found" };
  const sessions = [...order.meetings]
    .sort((a, b) => a.session - b.session)
    .map((m) => sessionFor(order, m, now));
  return { found: true, oid: order.oid, clientFirstName: clientFirstName(order.clientName), sessions };
}

// ─── the summaries ────────────────────────────────────────────────────────────

// the gregorian month names in arabic, as date-fns' ar locale writes them
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/**
 * riyadh now's month
 * @param now riyadh now
 */
export const monthOf = (now: RiyadhNow) => now.date.slice(0, 7);

/**
 * the month before
 * @param month yyyy-MM
 */
export function previousMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return m === 1 ? `${year - 1}-12` : `${year}-${String(m - 1).padStart(2, "0")}`;
}

/**
 * a month as the card names it: "ديسمبر 2026"
 * @param month yyyy-MM
 */
export function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return `${MONTHS[m - 1] ?? ""} ${year}`.trim();
}

/**
 * ملخص اليوم: today's sessions by state (the day card's rule, sessionStatus) and the next one that
 * hasn't ended, then this month's dues
 * @param sessions his sessions today (daySessions)
 * @param dues this month's dues
 * @param now riyadh now
 */
export function todaySummary(
  sessions: ConsultantSession[],
  dues: ConsultantMonthDues,
  now: RiyadhNow,
): NonNullable<ConsultantSummary["today"]> {
  const ahead = sessions.filter((s) => s.status === "upcoming" || s.status === "now");
  const next = ahead[0] ?? null;
  return {
    dayLabel: orderDateLabel(now.date, now.date),
    sessions: sessions.length,
    completed: sessions.filter((s) => s.status === "completed").length,
    upcoming: ahead.length,
    missed: sessions.filter((s) => s.status === "missed").length,
    next: next ? { timeLabel: next.timeLabel, clientFirstName: next.clientFirstName } : null,
    dues: { monthLabel: monthLabel(monthOf(now)), orders: dues.orders, share: dues.share },
  };
}

/**
 * كيف أدائي: this month's numbers against last month's, as they are (no score, no opinion)
 * @param current this month's numbers
 * @param previous last month's numbers
 * @param now riyadh now
 */
export function performanceSummary(
  current: ConsultantMonthStats,
  previous: ConsultantMonthStats,
  now: RiyadhNow,
): NonNullable<ConsultantSummary["performance"]> {
  const month = monthOf(now);
  return {
    current: { label: monthLabel(month), ...current },
    previous: { label: monthLabel(previousMonth(month)), ...previous },
  };
}
