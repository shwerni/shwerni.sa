// packages
import { addMinutes } from "date-fns";
import { NextResponse } from "next/server";

// utils
import prisma from "@/lib/database/db";
import { timeZone } from "@/utils/date";
import { ringParticipant } from "@/lib/api/room/ring-participant";
import { ringDates, sessionEnd, wallTime } from "@/lib/api/room/session-ring-window";

// data
import { claimMeetingRecall, claimMeetingRing } from "@/data/mobile/session-rings";
import { meetingRungSince, partyEverJoined } from "@/data/mobile/call-rings";

// constants
import { INSTANT_START_RING_SKIP_MS, RECALL_AFTER_RING_MS } from "@/constants/calls";

// prisma types
import { OrderType, PaymentState, type Prisma } from "@/lib/generated/prisma/client";

// lib
import { isCronRequest } from "@/lib/api/routes/cron-auth";

// verify cron secret (protect the endpoint)
const isAuthorized = (req: Request) => isCronRequest(req);

// meeting shape shared by both queries below
const meetingSelect = {
  mid: true,
  date: true,
  time: true,
  duration: true,
  orders: {
    select: {
      author: true,
      name: true,
      type: true,
      consultantId: true,
      payment: { select: { payment: true } },
      consultant: { select: { userId: true, name: true, image: true } },
    },
  },
} as const;

type RingMeeting = Prisma.MeetingGetPayload<{ select: typeof meetingSelect }>;

/**
 * the meeting's two sides. a center consultant has no user: no one to ring on that side (null),
 * and the client sees the consultant's own name and image
 * @param orders the meeting's order
 */
const sidesOf = (orders: NonNullable<RingMeeting["orders"]>) => ({
  client: { id: orders.author, name: orders.name, image: null },
  consultant: {
    id: orders.consultant.userId ?? String(orders.consultantId),
    name: orders.consultant.name,
    image: orders.consultant.image,
  },
  consultantHasUser: Boolean(orders.consultant.userId),
});

const errorText = (error: unknown) => (error instanceof Error ? error.message : "unknown error");

/**
 * ring each party on its own: one failing (a dead device, apns down) never stops the other. a
 * failure is logged with the meeting only
 * @param mid the meeting
 * @param rings the parties' rings, already started
 */
async function ringEach(mid: string, rings: Promise<unknown>[]) {
  const results = await Promise.allSettled(rings);
  for (const result of results) {
    if (result.status === "rejected")
      console.error(`[room-call] mid=${mid} ring failed`, errorText(result.reason));
  }
}

async function dispatchRings() {
  const clock = timeZone();
  const now = wallTime(clock.date, clock.time);

  // today's meetings, and yesterday's in the first minutes after midnight
  const candidates = await prisma.meeting.findMany({
    where: { date: { in: ringDates(clock) }, ringedAt: null, blocked: false, done: false },
    select: meetingSelect,
  });

  let rung = 0;

  // one failing meeting never stops the run
  for (const meeting of candidates) {
    try {
      if (meeting.orders?.payment?.payment !== PaymentState.PAID) continue;

      const start = wallTime(meeting.date, meeting.time);
      if (now < start) continue;
      // paid late, after the session's end: never rung
      if (now >= sessionEnd(meeting)) continue;

      // a center consultant (no user): the client is rung alone
      const { client, consultant, consultantHasUser } = sidesOf(meeting.orders);

      // claimed before ringing (ringedAt null → now): rung once, even when a ring fails
      if (!(await claimMeetingRing(meeting.mid))) continue;

      // an instant meeting the booking rang in the last 5 minutes: no start ring on top of it
      // (claimed, so the recall still comes for whoever hasn't joined)
      if (
        meeting.orders.type === OrderType.INSTANT &&
        (await meetingRungSince(meeting.mid, new Date(Date.now() - INSTANT_START_RING_SKIP_MS)))
      )
        continue;

      await ringEach(meeting.mid, [
        ringParticipant(meeting.mid, client.id, consultant, false),
        ...(consultantHasUser ? [ringParticipant(meeting.mid, consultant.id, client, false)] : []),
      ]);
      rung++;
    } catch (error) {
      console.error(`[room-call] mid=${meeting.mid} failed`, errorText(error));
    }
  }

  return rung;
}

async function dispatchRecalls() {
  const clock = timeZone();
  const now = wallTime(clock.date, clock.time);

  const candidates = await prisma.meeting.findMany({
    where: {
      // today's meetings, and yesterday's in the first minutes after midnight
      date: { in: ringDates(clock) },
      recalledAt: null,
      // rung at least 4 minutes ago: a late run never rings and recalls at once
      ringedAt: { lte: new Date(Date.now() - RECALL_AFTER_RING_MS) },
      blocked: false,
      done: false,
    },
    select: meetingSelect,
  });

  let recalled = 0;

  // one failing meeting never stops the run
  for (const meeting of candidates) {
    try {
      if (meeting.orders?.payment?.payment !== PaymentState.PAID) continue;

      const start = wallTime(meeting.date, meeting.time);
      if (now < addMinutes(start, 5)) continue;
      // past the session's end: never recalled
      if (now >= sessionEnd(meeting)) continue;

      // a center consultant (no user): only the client is recalled
      const { client, consultant, consultantHasUser } = sidesOf(meeting.orders);

      // claimed before ringing (recalledAt null → now): recalled once, even when a ring fails
      if (!(await claimMeetingRecall(meeting.mid))) continue;

      // "never joined at all" — no session row, from the app (the user id) or the website's link
      // (the side's participant token), checked independent of whether a Participant row exists
      // (one may exist from the initial ring's presence check without ever actually connecting)
      const [clientJoined, consultantJoined] = await Promise.all([
        partyEverJoined(meeting.mid, client.id),
        consultantHasUser ? partyEverJoined(meeting.mid, consultant.id) : true,
      ]);

      const jobs: Promise<unknown>[] = [];
      if (!clientJoined) {
        jobs.push(ringParticipant(meeting.mid, client.id, consultant, true));
      }
      if (!consultantJoined) {
        jobs.push(ringParticipant(meeting.mid, consultant.id, client, true));
      }

      await ringEach(meeting.mid, jobs);
      recalled++;
    } catch (error) {
      console.error(`[room-call] mid=${meeting.mid} recall failed`, errorText(error));
    }
  }

  return recalled;
}

// shared by both GET (vercel cron always invokes via GET) and POST
// (manual testing), same pattern as your existing notification dispatch
async function dispatchMeetingRings(req: Request) {
  // guard
  if (!isAuthorized(req))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const rung = await dispatchRings();
  const recalled = await dispatchRecalls();

  return NextResponse.json({ rung, recalled });
}

export const GET = dispatchMeetingRings;
export const POST = dispatchMeetingRings;
