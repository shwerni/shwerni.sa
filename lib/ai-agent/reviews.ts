import "server-only";

// shwerni ai agent: a signed-in client's review of a completed session. the code decides
// everything about the order before any star or word is asked for (prepareAgentReview): the
// client's own order (the order source's ownership rule), paid, not a gift they only paid for, a
// platform consultant, that session completed and within REVIEW_WINDOW_DAYS (the order card's own
// review rule, orderLink), and not reviewed yet (the order's reviews, from their info lines). the
// comment is the client's own words: it must be in their messages of this chat, so the model never
// writes or edits it. only the review card's تأكيد, or the client's typed «تأكيد» on it, sends the
// review (confirmAgentReview, every check again), through the whatsapp review flow's own function
// (acceptWhatsappReview: its spelling fix and ai check publish a good review, else it waits on hold)

// packages
import { differenceInCalendarDays, parseISO } from "date-fns";

// prisma data
import { acceptWhatsappReview } from "@/data/review";
import { getOrderReviewMarks, type OrderReviewMarks } from "@/data/ai-agent/reviews";

// constants
import { AI_AGENT_REVIEW_LOCK, AI_AGENT_REVIEWS_DAY, REVIEW_WINDOW_DAYS } from "@/constants/ai-agent/limits";
import { LIMITER_UNAVAILABLE, REVIEW_CARD, REVIEW_ERRORS, REVIEW_FALLBACK_NAME } from "@/constants/ai-agent/copy";

// utils
import { timeZone } from "@/utils/date";

// lib
import { moneyRateLimit } from "@/lib/rate-limit";
import { typedChangeAction } from "@/lib/ai-agent/change-turn";
import { dbOrderSource, orderDateLabel, sessionStatus, withinOrderLookups, type AgentOrderSource, type RiyadhNow } from "@/lib/ai-agent/orders";
import {
  MAX_REVIEW_SESSIONS,
  REVIEW_COMMENT_MAX,
  REVIEW_COMMENT_MIN,
  confirmReviewInput,
  reviewKey,
  type ConfirmReviewResult,
  type ReviewConfirmReason,
  type ReviewReason,
  type ReviewResultNote,
} from "@/lib/ai-agent/schemas";

// types
import type { ModelMessage } from "ai";
import type { z } from "zod";
import type { AgentClient } from "@/lib/ai-agent/client";
import type { AgentOrderRow } from "@/data/ai-agent/orders";
import type { FixedPart } from "@/lib/ai-agent/limit-response";
import type { prepareReviewInput, prepareReviewOutput, reviewSession } from "@/lib/ai-agent/schemas";
import type { AgentUIMessage } from "@/types/ai-agent";
type PrepareReviewOutput = z.infer<typeof prepareReviewOutput>;
type ReviewSession = z.infer<typeof reviewSession>;

// what is sent: the whatsapp flow's fields, and the session and the account (the info line's
// "session n | ai agent", and the author without a phone lookup)
export type AgentReviewSubmit = {
  oid: number;
  session: number;
  rate: number;
  comment: string;
  name: string;
  phone: string;
  author: string;
};

// where the reviews are read and sent (the database; the tests and the eval pass another)
export type AgentReviewSource = {
  // the reviews already written for an order
  marks: (oid: number, cid: number) => Promise<OrderReviewMarks>;
  // true when the review was saved (published or on hold)
  submit: (review: AgentReviewSubmit) => Promise<boolean | null>;
};

export const dbReviewSource: AgentReviewSource = {
  marks: getOrderReviewMarks,
  submit: (r) =>
    acceptWhatsappReview(r.oid, r.name, r.phone, r.rate, r.comment, { session: r.session, source: "ai agent", author: r.author }),
};

// the usage log's limitType of a review answer's limit
export const REVIEW_USAGE_LIMITS: Record<string, string> = { limit: "reviews" };

// ─── the rules ────────────────────────────────────────────────────────────────

export type ReviewVerdict = "ok" | Extract<ReviewReason, "not_paid" | "not_allowed" | "not_completed" | "too_late">;

/**
 * can this session of the client's own order be reviewed now: the order card's review rule
 * (orderLink "review"), with its reason when it can't
 * @param order the order (already the client's own)
 * @param session the session
 * @param now riyadh now
 */
export function reviewVerdict(order: AgentOrderRow, session: number, now: RiyadhNow): ReviewVerdict {
  if (order.paid !== "PAID") return "not_paid";
  if (order.payerOnly || !order.consultant.platform) return "not_allowed";
  const meeting = order.meetings.find((m) => m.session === session);
  // a package's session not booked yet, or a session that didn't happen
  if (!meeting || sessionStatus(meeting, now) !== "completed") return "not_completed";
  const days = differenceInCalendarDays(parseISO(now.date), parseISO(meeting.date));
  return days <= REVIEW_WINDOW_DAYS ? "ok" : "too_late";
}

/**
 * is this session reviewed already: a review that names it, or (a review without a session: the
 * whatsapp flow's) one review per completed session of the order. a single session takes one
 * review in all
 * @param order the order
 * @param session the session
 * @param marks the order's reviews
 * @param now riyadh now
 */
export function alreadyReviewed(order: AgentOrderRow, session: number, marks: OrderReviewMarks, now: RiyadhNow): boolean {
  if (marks.sessions.includes(session)) return true;
  if (!order.multiple) return marks.total > 0;
  const completed = order.meetings.filter((m) => sessionStatus(m, now) === "completed").length;
  return marks.total >= completed;
}

// a session as the tool lists it
function sessionOf(order: AgentOrderRow, session: number, now: RiyadhNow): ReviewSession {
  const meeting = order.meetings.find((m) => m.session === session);
  return {
    oid: order.oid,
    session,
    consultant: order.consultant.name.slice(0, 120),
    dateLabel: meeting ? orderDateLabel(meeting.date, now.date) : "",
  };
}

/**
 * the sessions of one order that can be reviewed now (newest first), and why not when none can
 * @param order the order
 * @param reviews the reviews source
 * @param now riyadh now
 */
async function reviewableOf(
  order: AgentOrderRow,
  reviews: AgentReviewSource,
  now: RiyadhNow,
): Promise<{ sessions: number[]; reason: ReviewReason | null }> {
  const sorted = [...order.meetings].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  const open = sorted.filter((m) => reviewVerdict(order, m.session, now) === "ok").map((m) => m.session);
  if (open.length === 0) {
    // the latest session that already passed, else the first one: its reason
    const latest = sorted.find((m) => sessionStatus(m, now) !== "upcoming" && sessionStatus(m, now) !== "now") ?? sorted.at(-1);
    const verdict = latest ? reviewVerdict(order, latest.session, now) : "not_completed";
    return { sessions: [], reason: verdict === "ok" ? "not_completed" : verdict };
  }
  const marks = await reviews.marks(order.oid, order.consultant.cid);
  const sessions = open.filter((s) => !alreadyReviewed(order, s, marks, now));
  return { sessions, reason: sessions.length === 0 ? "duplicate" : null };
}

// ─── the comment ──────────────────────────────────────────────────────────────

// spaces as one, quotes and spaces off the ends (the model may wrap the comment in quotes)
const ENDS = /^[\s"'«»“”]+|[\s"'«»“”]+$/g;
export const normalizeComment = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").replace(ENDS, "");

/**
 * the client's own words in this chat: the text of every user message (the tool's messages)
 * @param messages the model messages of the turn
 */
export function clientTexts(messages: ModelMessage[]): string[] {
  return messages.flatMap((m) => {
    if (m.role !== "user") return [];
    if (typeof m.content === "string") return [normalizeComment(m.content)];
    return m.content.flatMap((p) => (p.type === "text" ? [normalizeComment(p.text)] : []));
  });
}

/**
 * the comment as the client wrote it, or null when it isn't in their own messages (or too short)
 * @param comment the tool's comment
 * @param texts the client's messages (clientTexts)
 */
export function ownComment(comment: string, texts: string[]): string | null {
  const text = normalizeComment(comment);
  if (text.length < REVIEW_COMMENT_MIN || text.length > REVIEW_COMMENT_MAX) return null;
  return texts.some((t) => t.includes(text)) ? text : null;
}

/**
 * the name shown with the review: the account's first name, at most 12 letters (the whatsapp flow's
 * cut), else REVIEW_FALLBACK_NAME
 * @param client the request's client
 */
export function reviewName(client: Pick<AgentClient, "name">): string {
  const first = client.name?.trim().split(/\s+/)[0]?.slice(0, 12);
  return first || REVIEW_FALLBACK_NAME;
}

// ─── the tool ─────────────────────────────────────────────────────────────────

const noReview = (reason: ReviewReason, sessions: ReviewSession[] = []): PrepareReviewOutput => ({
  review: null,
  reason,
  sessions: sessions.slice(0, MAX_REVIEW_SESSIONS),
});

/**
 * prepareReview: the order's checks, then the stars and the comment, then the review card. the
 * model's oid is only a pick among the client's own orders
 * @param input the tool's input
 * @param client the request's client (a signed-in client: the tool is the client mode's)
 * @param texts the client's messages in this chat (clientTexts)
 * @param deps the order and review sources, and riyadh now
 */
export async function prepareAgentReview(
  input: z.infer<typeof prepareReviewInput>,
  client: AgentClient,
  texts: string[],
  {
    orders = dbOrderSource,
    reviews = dbReviewSource,
    now = timeZone(),
  }: { orders?: AgentOrderSource; reviews?: AgentReviewSource; now?: RiyadhNow } = {},
): Promise<PrepareReviewOutput> {
  if (client.mode !== "client" || !client.userId) return noReview("not_found");
  if (!(await withinOrderLookups(client.userId))) return noReview("limit");

  // the session to review: the one asked for, the order's only open one, or a pick
  let order: AgentOrderRow;
  let session: number;
  if (input.oid !== undefined) {
    const found = await orders.one(client.userId, input.oid);
    if (!found) return noReview("not_found");
    order = found;
    if (input.session !== undefined || !found.multiple) {
      session = input.session ?? found.meetings[0]?.session ?? 1;
      const verdict = reviewVerdict(found, session, now);
      if (verdict !== "ok") return noReview(verdict);
      const marks = await reviews.marks(found.oid, found.consultant.cid);
      if (alreadyReviewed(found, session, marks, now)) return noReview("duplicate");
    } else {
      const open = await reviewableOf(found, reviews, now);
      if (open.sessions.length === 0) return noReview(open.reason ?? "none");
      if (open.sessions.length > 1)
        return noReview("pick_session", open.sessions.map((s) => sessionOf(found, s, now)));
      session = open.sessions[0];
    }
  } else {
    const all = await orders.list(client.userId);
    const picks: { order: AgentOrderRow; session: number }[] = [];
    for (const o of all) {
      if (picks.length >= MAX_REVIEW_SESSIONS) break;
      // only orders with an open session cost a read of their reviews
      if (!o.meetings.some((m) => reviewVerdict(o, m.session, now) === "ok")) continue;
      const open = await reviewableOf(o, reviews, now);
      picks.push(...open.sessions.map((s) => ({ order: o, session: s })));
    }
    if (picks.length === 0) return noReview("none");
    if (picks.length > 1)
      return noReview("pick_session", picks.map((p) => sessionOf(p.order, p.session, now)));
    order = picks[0].order;
    session = picks[0].session;
  }

  // then what the client says: the stars, then the comment in their own words
  const target = sessionOf(order, session, now);
  if (input.rate === undefined) return noReview("need_rate", [target]);
  if (input.comment === undefined || normalizeComment(input.comment) === "") return noReview("need_comment", [target]);
  const comment = ownComment(input.comment, texts);
  if (!comment) return noReview("comment", [target]);

  return {
    review: { ...target, rate: input.rate, comment, name: reviewName(client) },
    reason: null,
    sessions: [],
  };
}

// ─── the confirm ──────────────────────────────────────────────────────────────

const refuse = (reason: ReviewConfirmReason): ConfirmReviewResult => ({ ok: false, reason, message: REVIEW_ERRORS[reason] });

/**
 * the review card's تأكيد: every order check again (the client's own, paid, completed, within the
 * window, not reviewed), one send per session (AI_AGENT_REVIEW_LOCK) and AI_AGENT_REVIEWS_DAY per
 * client, then the whatsapp flow's function. the answer never says the review was published
 * @param body the request's body (confirmReviewInput)
 * @param client the request's client (the session)
 * @param deps the order and review sources, and riyadh now
 */
export async function confirmAgentReview(
  body: unknown,
  client: AgentClient,
  {
    orders = dbOrderSource,
    reviews = dbReviewSource,
    now = timeZone(),
  }: { orders?: AgentOrderSource; reviews?: AgentReviewSource; now?: RiyadhNow } = {},
): Promise<ConfirmReviewResult> {
  if (client.mode !== "client" || !client.userId) return refuse("sign_in");
  const parsed = confirmReviewInput.safeParse(body);
  if (!parsed.success) return refuse("invalid_input");
  const { oid, session, rate, comment } = parsed.data;

  const order = await orders.one(client.userId, oid);
  if (!order) return refuse("not_found");
  const verdict = reviewVerdict(order, session, now);
  if (verdict !== "ok") return refuse(verdict);
  if (alreadyReviewed(order, session, await reviews.marks(oid, order.consultant.cid), now)) return refuse("duplicate");

  // one send per session at a time (a double tap, the button and a typed confirm), then the day's cap
  const lock = await moneyRateLimit(`ai-agent:review-lock:${oid}:${session}`, AI_AGENT_REVIEW_LOCK);
  if (lock === "unavailable") return refuse(LIMITER_UNAVAILABLE);
  // another send of this session is running (or failed a moment ago): try again in a minute
  if (lock === "limited") return refuse("rate_limited");
  const daily = await moneyRateLimit(`ai-agent:reviews:${client.userId}`, AI_AGENT_REVIEWS_DAY);
  if (daily === "unavailable") return refuse(LIMITER_UNAVAILABLE);
  if (daily === "limited") return refuse("limit");

  const saved = await reviews.submit({
    oid,
    session,
    rate,
    comment: normalizeComment(comment),
    name: reviewName(client),
    phone: client.phone ?? "",
    author: client.userId,
  });
  return saved === true ? { ok: true } : refuse("server_error");
}

// ─── the typed confirm ────────────────────────────────────────────────────────

type ReviewPart = { type: string; state?: string; output?: PrepareReviewOutput };

/**
 * the review card of the latest reply before the client's message (the server's saved history),
 * or null
 * @param messages the checked conversation, ending with the client's message
 */
export function pendingReview(messages: AgentUIMessage[]): NonNullable<PrepareReviewOutput["review"]> | null {
  const latest = [...messages.slice(0, -1)].reverse().find((m) => m.role === "assistant");
  const parts = ((latest?.parts ?? []) as unknown[]) as ReviewPart[];
  const card = parts.filter((p) => p.type === "tool-prepareReview" && p.state === "output-available" && p.output?.review).at(-1);
  return card?.output?.review ?? null;
}

/**
 * the client's typed «تأكيد» on the latest reply's review card: the card's own confirm, or null
 * (the agent answers as usual: a no, or anything else, never sends)
 * @param text the client's message
 * @param messages the checked conversation (a saved chat's: the server's history)
 * @param client the request's client
 * @param deps the sources (the tests pass others)
 */
export async function typedReview(
  text: string,
  messages: AgentUIMessage[],
  client: AgentClient,
  deps: { orders?: AgentOrderSource; reviews?: AgentReviewSource; now?: RiyadhNow } = {},
): Promise<ReviewResultNote | null> {
  if (client.mode !== "client" || typedChangeAction(text) !== "confirm") return null;
  const review = pendingReview(messages);
  if (!review) return null;
  const { oid, session, rate, comment } = review;
  return { key: reviewKey(review), result: await confirmAgentReview({ oid, session, rate, comment }, client, deps) };
}

/**
 * a typed confirm's fixed reply: the result line (a limit with the support card), then the result
 * for the review card
 * @param note the review's key and its confirm's answer
 */
export function reviewReplyParts(note: ReviewResultNote): FixedPart[] {
  const result: FixedPart = { reviewResult: note };
  if (note.result.ok) return [{ text: REVIEW_CARD.done }, result];
  const support = note.result.reason === "limit" || note.result.reason === LIMITER_UNAVAILABLE;
  return [{ text: note.result.message }, ...(support ? [{ card: "support" } as const] : []), result];
}
