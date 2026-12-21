import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { OrderType } from "@/lib/generated/prisma/enums";

// constants
import { RING_ACTIVE_MS, RING_SWEEP_LIMIT_MS, type CallRingKind } from "@/constants/calls";

export interface CallRingRow {
  id: string;
  meetingId: string;
  calleeId: string;
  callerId: string;
  callerName: string;
  ringedAt: Date;
  // caller | session_start (call_rings.kind)
  kind: string;
}

export type RingEndReason = "answered" | "cancelled" | "unanswered" | "superseded" | "expired";

const ringSelect = {
  id: true,
  meetingId: true,
  calleeId: true,
  callerId: true,
  callerName: true,
  ringedAt: true,
  kind: true,
} as const;

/**
 * keep a ring that reached the callee. an earlier open ring of the same meeting to the same
 * callee ends as "superseded" (nothing sent for it: the new ring takes over)
 */
export async function recordRing(
  ring: Omit<CallRingRow, "id" | "ringedAt" | "kind"> & { kind: CallRingKind },
): Promise<void> {
  const now = new Date();
  await prisma.$transaction([
    prisma.callRing.updateMany({
      where: { meetingId: ring.meetingId, calleeId: ring.calleeId, endedAt: null },
      data: { endedAt: now, endReason: "superseded" },
    }),
    prisma.callRing.create({ data: { ...ring, ringedAt: now } }),
  ]);
}

// the caller's open rings in this meeting still within the 45 seconds (the device's own timeout).
// only rings someone started: a session_start ring has no caller to leave
export function activeRingsByCaller(meetingId: string, callerId: string): Promise<CallRingRow[]> {
  return prisma.callRing.findMany({
    where: {
      meetingId,
      callerId,
      kind: "caller",
      endedAt: null,
      ringedAt: { gt: new Date(Date.now() - RING_ACTIVE_MS) },
    },
    select: ringSelect,
  });
}

// open rings past the 45 seconds (ran out unanswered), up to RING_SWEEP_LIMIT_MS old
export function expiredRings(take = 200): Promise<CallRingRow[]> {
  const now = Date.now();
  return prisma.callRing.findMany({
    where: {
      endedAt: null,
      ringedAt: { lte: new Date(now - RING_ACTIVE_MS), gt: new Date(now - RING_SWEEP_LIMIT_MS) },
    },
    orderBy: { ringedAt: "asc" },
    select: ringSelect,
    take,
  });
}

// open rings older than RING_SWEEP_LIMIT_MS (the sweep was down): closed without a missed call
export async function closeStaleRings(): Promise<number> {
  const { count } = await prisma.callRing.updateMany({
    where: { endedAt: null, ringedAt: { lte: new Date(Date.now() - RING_SWEEP_LIMIT_MS) } },
    data: { endedAt: new Date(), endReason: "expired" },
  });
  return count;
}

/**
 * end a ring once: only the call that flips endedAt gets true, so callEnded and the missed call
 * go out at most once per ring, whoever ends it (the webhook, the sweep)
 */
export async function claimRing(id: string, reason: RingEndReason): Promise<boolean> {
  const { count } = await prisma.callRing.updateMany({
    where: { id, endedAt: null },
    data: { endedAt: new Date(), endReason: reason },
  });
  return count === 1;
}

/**
 * the meeting was rung (any ring kept, to anyone) since this time: an instant booking's ring
 * @param meetingId the meeting
 * @param since the earliest ring time that counts
 */
export async function meetingRungSince(meetingId: string, since: Date): Promise<boolean> {
  const ring = await prisma.callRing.findFirst({
    where: { meetingId, ringedAt: { gte: since } },
    select: { id: true },
  });
  return !!ring;
}

/**
 * the user already got a missed-call notice for this meeting (any ring, any path)
 * @param userId the callee
 * @param meetingId the meeting (the notice's target)
 */
export async function hasMissedCallNotice(userId: string, meetingId: string): Promise<boolean> {
  const notice = await prisma.notification.findFirst({
    where: { userId, type: "MISSED_CALL", targetId: meetingId },
    select: { id: true },
  });
  return !!notice;
}

// an instant order's meeting and its client (the instant ring's caller); null for any other order
export async function instantRingCaller(
  oid: number,
): Promise<{ meetingId: string; callerId: string } | null> {
  const order = await prisma.order.findUnique({
    where: { oid },
    select: { type: true, author: true, meeting: { select: { mid: true }, take: 1 } },
  });
  const meetingId = order?.meeting[0]?.mid;
  if (!order || order.type !== OrderType.INSTANT || !meetingId) return null;
  return { meetingId, callerId: order.author };
}

type MeetingRole = "USER" | "OWNER";

// the meeting's two sides: the client's user id (USER) and the consultant's (OWNER)
async function meetingSides(meetingId: string): Promise<Record<MeetingRole, string | null> | null> {
  const meeting = await prisma.meeting.findUnique({
    where: { mid: meetingId },
    select: { orders: { select: { author: true, consultant: { select: { userId: true } } } } },
  });
  if (!meeting?.orders) return null;
  return { USER: meeting.orders.author, OWNER: meeting.orders.consultant?.userId ?? null };
}

/**
 * the user a livekit identity in this meeting stands for. the app joins with the user id, the
 * website's link with the meeting's participant token; both are the meeting's participant rows,
 * whose role says the side (USER the client, OWNER the consultant)
 */
export async function participantUser(meetingId: string, identity: string): Promise<string | null> {
  const row = await prisma.participant.findUnique({
    where: { meetingId_participant: { meetingId, participant: identity } },
    select: { role: true },
  });
  if (row?.role !== "USER" && row?.role !== "OWNER") return null;
  const sides = await meetingSides(meetingId);
  return sides?.[row.role] ?? null;
}

// the callee joined (any source): their open rings in this meeting end as answered, nothing sent
export async function answerOpenRings(meetingId: string, calleeId: string): Promise<number> {
  const { count } = await prisma.callRing.updateMany({
    where: { meetingId, calleeId, endedAt: null },
    data: { endedAt: new Date(), endReason: "answered" },
  });
  return count;
}

/**
 * a party's participant rows in a meeting: the app's (identity = the user id) or the website
 * link's (the participant token of the party's side)
 * @param meetingId the meeting
 * @param userId the party (the client's or the consultant's user)
 */
async function partyRows(meetingId: string, userId: string) {
  const sides = await meetingSides(meetingId);
  const role: MeetingRole | null =
    sides?.OWNER === userId ? "OWNER" : sides?.USER === userId ? "USER" : null;

  return role
    ? { meetingId, OR: [{ participant: userId }, { role }] }
    : { meetingId, participant: userId };
}

/**
 * the callee answered: in the room now, or joined it since the ring, from the app (identity = the
 * user id) or the website's link (identity = the participant token of the callee's side)
 */
export async function calleeJoinedSince(
  meetingId: string,
  calleeId: string,
  since: Date,
): Promise<boolean> {
  const session = await prisma.participantSession.findFirst({
    where: {
      participant: await partyRows(meetingId, calleeId),
      OR: [{ leftAt: null }, { joinedAt: { gte: since } }],
    },
    select: { id: true },
  });
  return !!session;
}

/**
 * the party is in the meeting's room now, from the app or the website's link
 * @param meetingId the meeting
 * @param userId the party
 */
export async function partyInRoom(meetingId: string, userId: string): Promise<boolean> {
  const session = await prisma.participantSession.findFirst({
    where: { participant: await partyRows(meetingId, userId), leftAt: null },
    select: { id: true },
  });
  return !!session;
}

/**
 * the party has joined the meeting's room at least once, from the app or the website's link
 * @param meetingId the meeting
 * @param userId the party
 */
export async function partyEverJoined(meetingId: string, userId: string): Promise<boolean> {
  const session = await prisma.participantSession.findFirst({
    where: { participant: await partyRows(meetingId, userId) },
    select: { id: true },
  });
  return !!session;
}
