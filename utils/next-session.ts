// the package / program next-session rules: the cron's next-session notice and the /sessions page.
// pure (no database, no env), so both can be checked. a session is "booked" when its meeting row
// exists; the next one is always the booked count + 1 (handlers/clients/package-session.ts)

// prisma types
import { PaymentState, SessionType } from "@/lib/generated/prisma/enums";

// types
export type NextSessionMeeting = { session: number; done: boolean };

export type NextSessionOrder = {
  session: SessionType;
  programId: number | null;
  sessionCount: number;
  payment: { payment: PaymentState } | null;
  meeting: NextSessionMeeting[];
};

// a package: several sessions, no program
export const isPackageOrder = (order: { session: SessionType; programId: number | null }) =>
  order.session === SessionType.MULTIPLE && order.programId === null;

/**
 * the next-session notice for a completed session, or null when none is due:
 * - a PAID package (never a refunded, canceled or unpaid one, never a program)
 * - the session is done and is the order's latest booked session
 * - no other booked session is still pending (not done)
 * - sessions remain unbooked
 * @param order the order with all its meetings
 * @param meeting the completed session
 * @returns the completed session, the next session to pick and the unbooked sessions left
 */
export function nextSessionNotice(order: NextSessionOrder, meeting: NextSessionMeeting) {
  if (!isPackageOrder(order) || order.payment?.payment !== PaymentState.PAID) return null;
  if (!meeting.done) return null;

  const booked = order.meeting.length;
  const latest = Math.max(...order.meeting.map((m) => m.session));
  if (meeting.session !== latest) return null;
  if (order.meeting.some((m) => !m.done)) return null;

  const remaining = order.sessionCount - booked;
  if (remaining <= 0) return null;

  return { completed: meeting.session, next: booked + 1, remaining };
}

// what the /sessions page shows for a link
export type SessionPageState<M> =
  // no such order, not a package / program, not paid
  | { kind: "invalid" }
  // every session is booked
  | { kind: "complete"; sessionCount: number }
  // the asked session is booked: its meeting, and the next one if it can be booked now
  | { kind: "booked"; session: number; meeting: M; next: number | null }
  // the asked session comes after the next one: the next one to book
  | { kind: "skipped"; session: number; next: number }
  // the next session, to pick now; remaining counts it
  | { kind: "pick"; session: number; remaining: number };

/**
 * the /sessions page's state for an order and the session number in its link. the booking itself is
 * checked again on the server when it's confirmed (pickNextSession)
 * @param order the order, or null when the link doesn't open one
 * @param requested the link's session number (anything that isn't a positive whole number: the next)
 */
export function sessionPageState<M extends { session: number }>(
  order: (Omit<NextSessionOrder, "meeting" | "programId"> & { meeting: M[] }) | null,
  requested: unknown,
): SessionPageState<M> {
  if (
    !order ||
    order.session !== SessionType.MULTIPLE ||
    order.payment?.payment !== PaymentState.PAID ||
    order.meeting.length === 0
  )
    return { kind: "invalid" };

  const booked = order.meeting.length;
  const next = booked + 1;
  const canBook = booked < order.sessionCount;
  const asked = Number(requested);
  const session = Number.isInteger(asked) && asked > 0 ? asked : next;

  const meeting = order.meeting.find((m) => m.session === session);
  if (meeting) return { kind: "booked", session, meeting, next: canBook ? next : null };

  if (!canBook) return { kind: "complete", sessionCount: order.sessionCount };
  if (session > next) return { kind: "skipped", session, next };

  return { kind: "pick", session: next, remaining: order.sessionCount - booked };
}
