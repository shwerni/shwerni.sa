import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// constants
import { RING_ACTIVE_MS, RING_SWEEP_LIMIT_MS } from "@/constants/calls";

export interface CallRingRow {
  id: string;
  meetingId: string;
  calleeId: string;
  callerId: string;
  callerName: string;
  ringedAt: Date;
}

export type RingEndReason = "answered" | "cancelled" | "unanswered" | "superseded" | "expired";

const ringSelect = {
  id: true,
  meetingId: true,
  calleeId: true,
  callerId: true,
  callerName: true,
  ringedAt: true,
} as const;

/**
 * keep a ring that reached the callee. an earlier open ring of the same meeting to the same
 * callee ends as "superseded" (nothing sent for it: the new ring takes over)
 */
export async function recordRing(ring: Omit<CallRingRow, "id" | "ringedAt">): Promise<void> {
  const now = new Date();
  await prisma.$transaction([
    prisma.callRing.updateMany({
      where: { meetingId: ring.meetingId, calleeId: ring.calleeId, endedAt: null },
      data: { endedAt: now, endReason: "superseded" },
    }),
    prisma.callRing.create({ data: { ...ring, ringedAt: now } }),
  ]);
}

// the caller's open rings in this meeting still within the 45 seconds (the device's own timeout)
export function activeRingsByCaller(meetingId: string, callerId: string): Promise<CallRingRow[]> {
  return prisma.callRing.findMany({
    where: {
      meetingId,
      callerId,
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

// the callee answered: in the room now, or joined it since the ring (the app joins with the user id)
export async function calleeJoinedSince(
  meetingId: string,
  calleeId: string,
  since: Date,
): Promise<boolean> {
  const session = await prisma.participantSession.findFirst({
    where: {
      participant: { meetingId, participant: calleeId },
      OR: [{ leftAt: null }, { joinedAt: { gte: since } }],
    },
    select: { id: true },
  });
  return !!session;
}
