import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// the session-start ring (the room call cron): each meeting is claimed before it's rung, so an
// overlapping run never rings it twice and a failing ring isn't retried every 5 minutes

/**
 * claim a meeting's start ring: only the run that sets ringedAt (null → now) rings it
 * @param mid the meeting
 */
export async function claimMeetingRing(mid: string): Promise<boolean> {
  const { count } = await prisma.meeting.updateMany({
    where: { mid, ringedAt: null },
    data: { ringedAt: new Date() },
  });
  return count === 1;
}

/**
 * claim a meeting's recall (5 minutes after the start): only the run that sets recalledAt rings it
 * @param mid the meeting
 */
export async function claimMeetingRecall(mid: string): Promise<boolean> {
  const { count } = await prisma.meeting.updateMany({
    where: { mid, recalledAt: null },
    data: { recalledAt: new Date() },
  });
  return count === 1;
}
