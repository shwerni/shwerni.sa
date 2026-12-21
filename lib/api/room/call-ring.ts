import "server-only";

// React & Next
import { after } from "next/server";

// lib
import { dispatchCallEnded } from "@/lib/api/room/dispatch";
import { sendNotification } from "@/lib/notifications/mobile/send-notification";

// data
import {
  activeRingsByCaller,
  answerOpenRings,
  calleeJoinedSince,
  claimRing,
  closeStaleRings,
  expiredRings,
  hasMissedCallNotice,
  instantRingCaller,
  participantUser,
  type CallRingRow,
} from "@/data/mobile/call-rings";

// constants
import { MISSED_CALL_TITLE, missedCallText, missedSessionText } from "@/constants/calls";

// the ring rules (the app's contract, endpoints.md "call ended before answer"): callEnded only
// while the ring is active (under 45 seconds, the callee not joined, nothing sent for it yet), and
// one missed call per ring that wasn't answered. every ring is ended once (claimRing), whoever
// gets there first. failures are logged, never thrown

const errorText = (error: unknown) => (error instanceof Error ? error.message : "unknown error");

// "مكالمة فائتة": the same notification on both platforms, opening the meeting. at most one per
// person per meeting, whichever ring and path (the cancel, the sweep) comes first. a session_start
// ring says the session is waiting; a caller ring keeps "x tried to call you"
async function sendMissedCall(ring: CallRingRow): Promise<void> {
  const already = await hasMissedCallNotice(ring.calleeId, ring.meetingId).catch(() => false);
  if (already) return;

  await sendNotification({
    userId: ring.calleeId,
    type: "instant",
    title: MISSED_CALL_TITLE,
    description:
      ring.kind === "session_start"
        ? missedSessionText(ring.callerName)
        : missedCallText(ring.callerName),
    category: "MISSED_CALL",
    targetId: ring.meetingId,
  }).catch((error: unknown) =>
    console.error(`[call-ring] ring=${ring.id} missed call failed`, errorText(error)),
  );
}

// answered rings end quietly; true when the ring was answered (and is now ended)
async function endIfAnswered(ring: CallRingRow): Promise<boolean> {
  if (!(await calleeJoinedSince(ring.meetingId, ring.calleeId, ring.ringedAt))) return false;
  await claimRing(ring.id, "answered");
  return true;
}

/**
 * the caller left the meeting's room (or hung up) before the callee answered: each of the
 * caller's active rings there gets callEnded on the callee's devices (dispatchCallEnded applies the
 * per-device ios rule) and the missed call. rings past 45 seconds are the sweep's
 * @returns how many rings were cancelled
 */
export async function cancelCallerRings(meetingId: string, callerId: string): Promise<number> {
  const rings = await activeRingsByCaller(meetingId, callerId);

  let cancelled = 0;
  for (const ring of rings) {
    if (await endIfAnswered(ring)) continue;
    if (!(await claimRing(ring.id, "cancelled"))) continue;

    await dispatchCallEnded(ring.calleeId, ring.meetingId, "remoteEnded").catch(
      (error: unknown) =>
        console.error(`[call-ring] ring=${ring.id} callEnded failed`, errorText(error)),
    );
    await sendMissedCall(ring);
    cancelled++;
  }
  return cancelled;
}

/**
 * someone joined the meeting's room (the livekit webhook's participant_joined): when it's a callee
 * of an open ring, from the app or the website's link, the ring is answered (no callEnded, no
 * missed call)
 * @returns how many rings were answered
 */
export async function answerRingsOnJoin(meetingId: string, identity: string): Promise<number> {
  const userId = await participantUser(meetingId, identity);
  return userId ? answerOpenRings(meetingId, userId) : 0;
}

/**
 * an instant order was refunded (or cancelled) while it may still be ringing the consultant: the
 * client's rings for its meeting are cancelled (callEnded + the missed call, when still active).
 * runs after the response (next's after(); outside a request in the background), so it never
 * slows the payment flow, and never throws into it
 * @param oid the order whose status just changed
 */
export function scheduleInstantRingCancel(oid: number): void {
  const task = async () => {
    try {
      const ring = await instantRingCaller(oid);
      if (ring) await cancelCallerRings(ring.meetingId, ring.callerId);
    } catch (error) {
      console.error(`[call-ring] oid=${oid} instant cancel failed`, errorText(error));
    }
  };
  try {
    after(task);
  } catch {
    void task();
  }
}

/**
 * the rings that ran out (45 seconds, the device ended them itself): no callEnded (the ring isn't
 * active anymore), the missed call when the callee didn't answer. the ring sweep cron runs it
 * every minute; rings older than an hour close without a missed call
 */
export async function sweepExpiredRings(): Promise<{ missed: number; answered: number; stale: number }> {
  const stale = await closeStaleRings();
  const rings = await expiredRings();

  let missed = 0;
  let answered = 0;
  for (const ring of rings) {
    if (await endIfAnswered(ring)) {
      answered++;
      continue;
    }
    if (!(await claimRing(ring.id, "unanswered"))) continue;
    await sendMissedCall(ring);
    missed++;
  }
  return { missed, answered, stale };
}
