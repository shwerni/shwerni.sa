import "server-only";

// shwerni ai agent: a client's own orders as the order tools and the link checker see them. the
// rows come from an order source (data/ai-agent/orders.ts reads the database with the ownership
// filter; the eval passes in-memory orders). one rule (orderLink) decides both the buttons a card
// shows and where the link checker redirects, at riyadh now, so a card from an old message never
// opens more than the order allows today. no output here holds a link or a token

// packages
import { differenceInCalendarDays, parseISO } from "date-fns";

// prisma data
import { getAgentOrder, getAgentOrders, type AgentOrderRow } from "@/data/ai-agent/orders";

// constants
import { AI_AGENT_ORDER_LOOKUPS_DAY, MAX_ORDER_CARDS, REVIEW_WINDOW_DAYS } from "@/constants/ai-agent/limits";

// utils
import { getDayName, meetingTime, timeToArabic } from "@/utils/date";
import { encryptionDigitsToUrl } from "@/utils/admin/encryption";

// lib
import { rateLimit } from "@/lib/rate-limit";
import { ORDER_ACTIONS, type AgentOrderAction } from "@/lib/ai-agent/schemas";

// types
import type { z } from "zod";
import type { agentOrderBrief, getMyOrderOutput, ORDER_STATUSES } from "@/lib/ai-agent/schemas";
type OrderBrief = z.infer<typeof agentOrderBrief>;
type OrderStatus = (typeof ORDER_STATUSES)[number];
type Meeting = AgentOrderRow["meetings"][number];

// where the order tools read: every read is the session user's own orders only
export type AgentOrderSource = {
  // the user's latest paid orders
  list: (userId: string) => Promise<AgentOrderRow[]>;
  // one of the user's paid or refunded orders, null when it isn't theirs or doesn't exist
  one: (userId: string, oid: number) => Promise<AgentOrderRow | null>;
};

export const dbOrderSource: AgentOrderSource = { list: getAgentOrders, one: getAgentOrder };

/**
 * one more order lookup today for this user (the order tools and the link checker share the count)
 * @param userId the session's user id
 */
export const withinOrderLookups = (userId: string) =>
  rateLimit(`ai-agent:orders:${userId}`, AI_AGENT_ORDER_LOOKUPS_DAY);

// riyadh now (timeZone())
export type RiyadhNow = { date: string; time: string };

/**
 * a session's state at riyadh now: meetingTime (the meeting page's window: 5 minutes before to 35
 * after the start), then completed when marked done or attended by everyone, else missed
 * @param meeting the session (a client's or a consultant's)
 * @param now riyadh now
 */
export function sessionStatus(
  meeting: Pick<Meeting, "date" | "time" | "done" | "attended">,
  now: RiyadhNow,
): OrderStatus {
  const window = meetingTime(now.time, now.date, meeting.time, meeting.date);
  if (window === null) return "upcoming";
  if (window) return "now";
  return meeting.done || meeting.attended ? "completed" : "missed";
}

// a session's day and time, as one sortable key
const whenKey = (m: Meeting) => `${m.date} ${m.time}`;

/**
 * the session an order's brief is about: its next session (upcoming or now), else its latest
 * @param order the order
 * @param now riyadh now
 */
function currentMeeting(order: AgentOrderRow, now: RiyadhNow): Meeting | null {
  const sorted = [...order.meetings].sort((a, b) => whenKey(a).localeCompare(whenKey(b)));
  return sorted.find((m) => meetingTime(now.time, now.date, m.time, m.date) !== false) ?? sorted.at(-1) ?? null;
}

/**
 * a session's day for the card: اليوم, بكرة, أمس, else the weekday and the date
 * @param date yyyy-MM-dd
 * @param today riyadh today
 */
export function orderDateLabel(date: string, today: string): string {
  const days = differenceInCalendarDays(parseISO(date), parseISO(today));
  if (days === 0) return "اليوم";
  if (days === 1) return "بكرة";
  if (days === -1) return "أمس";
  return `${getDayName(date)} ${date}`;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

// an order's brief about one of its sessions
function briefFor(order: AgentOrderRow, meeting: Meeting, now: RiyadhNow): OrderBrief {
  const passed = order.meetings.filter((m) => meetingTime(now.time, now.date, m.time, m.date) === false).length;
  return {
    oid: order.oid,
    consultantName: order.consultant.name.slice(0, 120),
    session: meeting.session,
    dateLabel: orderDateLabel(meeting.date, now.date),
    timeLabel: timeToArabic(meeting.time),
    duration: clamp(meeting.duration, 0, 600),
    status: sessionStatus(meeting, now),
    isPackage: order.multiple,
    ...(order.multiple ? { sessionsLeft: clamp(order.sessionCount - passed, 0, 100) } : {}),
  };
}

/**
 * where one of an order's buttons goes, or null when the order doesn't allow it now. the card's
 * buttons and the link checker both ask this, so a button shows only what the checker opens:
 * - every button: paid (a refunded order has none), and not a gift the client only paid for
 * - join: that session is upcoming or now, with the client's participant token
 * - review: that session is completed, within REVIEW_WINDOW_DAYS, with a platform consultant
 * - consultant: a platform consultant's page
 * - nextSession: a package or program with sessions not booked yet (the sessions page's own rule)
 * @param order the order (already the client's own)
 * @param action the button
 * @param session the session the button is about
 * @param now riyadh now
 */
export function orderLink(order: AgentOrderRow, action: AgentOrderAction, session: number, now: RiyadhNow): string | null {
  if (order.paid !== "PAID" || order.payerOnly) return null;
  const { cid, platform } = order.consultant;
  const meeting = order.meetings.find((m) => m.session === session) ?? null;

  switch (action) {
    case "join": {
      if (!meeting?.token) return null;
      const status = sessionStatus(meeting, now);
      return status === "upcoming" || status === "now"
        ? `/meetings/${encodeURIComponent(meeting.mid)}?participant=${encodeURIComponent(meeting.token)}`
        : null;
    }
    case "review": {
      if (!meeting || !platform || sessionStatus(meeting, now) !== "completed") return null;
      const days = differenceInCalendarDays(parseISO(now.date), parseISO(meeting.date));
      return days <= REVIEW_WINDOW_DAYS ? `/consultants/${cid}#add-review` : null;
    }
    case "consultant":
      return platform ? `/consultants/${cid}` : null;
    case "nextSession": {
      const booked = order.meetings.length;
      return order.multiple && booked > 0 && booked < order.sessionCount
        ? `/sessions/${encryptionDigitsToUrl(order.oid)}?session=${booked + 1}`
        : null;
    }
  }
}

/**
 * the buttons an order's card shows for one session (the names only: the card builds the link
 * checker's path from them)
 * @param order the order
 * @param session the session
 * @param now riyadh now
 */
export const orderActions = (order: AgentOrderRow, session: number, now: RiyadhNow): AgentOrderAction[] =>
  ORDER_ACTIONS.filter((action) => orderLink(order, action, session, now) !== null);

/**
 * the order cards: at most MAX_ORDER_CARDS, the upcoming and running ones first (soonest first),
 * then the latest. an order without a session is left out
 * @param orders the client's paid orders
 * @param now riyadh now
 */
export function orderCards(orders: AgentOrderRow[], now: RiyadhNow): OrderBrief[] {
  const items = orders.flatMap((order) => {
    const meeting = currentMeeting(order, now);
    return meeting ? [{ brief: briefFor(order, meeting, now), key: whenKey(meeting) }] : [];
  });
  const live = (s: OrderStatus) => s === "upcoming" || s === "now";
  const ahead = items.filter((i) => live(i.brief.status)).sort((a, b) => a.key.localeCompare(b.key));
  const behind = items.filter((i) => !live(i.brief.status)).sort((a, b) => b.key.localeCompare(a.key));
  return [...ahead, ...behind].slice(0, MAX_ORDER_CARDS).map((i) => i.brief);
}

/**
 * one order's details card: the brief, its counts and its buttons. not found without a session
 * @param order the order, or null (not the client's, or no such order: the same answer)
 * @param now riyadh now
 */
export function orderDetails(order: AgentOrderRow | null, now: RiyadhNow): z.infer<typeof getMyOrderOutput> {
  const meeting = order ? currentMeeting(order, now) : null;
  if (!order || !meeting) return { found: false, reason: "not_found" };
  return {
    found: true,
    order: {
      ...briefFor(order, meeting, now),
      sessionCount: clamp(order.sessionCount, 1, 100),
      gift: order.gift,
      refunded: order.paid === "REFUND",
    },
    actions: orderActions(order, meeting.session, now),
  };
}
