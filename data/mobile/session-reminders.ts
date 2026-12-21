import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { PaymentState } from "@/lib/generated/prisma/enums";
import type { Prisma } from "@/lib/generated/prisma/client";

// utils
import { meetingDateTime } from "@/utils/date";

// constants
import {
  FIXED_REMINDER_GRACE_MS,
  FIXED_REMINDER_MINUTES,
} from "@/constants/notification-settings";

// a session's reminders (SESSION_REMINDER rows, pushed by the cron dispatch). a row keeps its
// meeting in meetingId; rows made before that column only have the order (targetId = the oid),
// and only ever for the order's first session

/**
 * the rows of one meeting's reminders: by its id, or (older rows) by its order for session 1
 * @param meeting the meeting, its order and session number
 */
const meetingReminders = (meeting: { mid: string; orderId: number; session: number }) => ({
  type: "SESSION_REMINDER",
  OR: [
    { meetingId: meeting.mid },
    ...(meeting.session === 1 ? [{ meetingId: null, targetId: String(meeting.orderId) }] : []),
  ],
});

// what the dispatch checks about a reminder's session
export interface ReminderSession {
  date: string;
  time: string;
  done: boolean;
  blocked: boolean;
  // the order is still PAID (not refunded or cancelled)
  paid: boolean;
}

// the meetings reminders point at, with what the dispatch checks
const reminderMeetings = (where: Prisma.MeetingWhereInput[]) =>
  prisma.meeting.findMany({
    where: { OR: where },
    select: {
      mid: true,
      orderId: true,
      session: true,
      date: true,
      time: true,
      done: true,
      blocked: true,
      orders: { select: { payment: { select: { payment: true } } } },
    },
  });

/**
 * each reminder row's session (by its meeting id, or an older row's order, session 1); null when
 * the meeting is gone. one read for all
 * @param rows the due reminder rows
 * @returns the session of each row id
 */
export async function reminderSessions(
  rows: { id: string; targetId: string | null; meetingId: string | null }[],
): Promise<Map<string, ReminderSession | null>> {
  const mids = [...new Set(rows.flatMap((row) => (row.meetingId ? [row.meetingId] : [])))];
  const oids = [
    ...new Set(
      rows.flatMap((row) =>
        !row.meetingId && row.targetId && /^\d+$/.test(row.targetId) ? [Number(row.targetId)] : [],
      ),
    ),
  ];

  const where: Prisma.MeetingWhereInput[] = [
    ...(mids.length ? [{ mid: { in: mids } }] : []),
    ...(oids.length ? [{ orderId: { in: oids }, session: 1 }] : []),
  ];
  const meetings = where.length ? await reminderMeetings(where) : [];

  const session = (m: (typeof meetings)[number]): ReminderSession => ({
    date: m.date,
    time: m.time,
    done: m.done,
    blocked: m.blocked,
    paid: m.orders?.payment?.payment === PaymentState.PAID,
  });
  const byMid = new Map(meetings.map((m) => [m.mid, session(m)]));
  const byOrder = new Map(meetings.filter((m) => m.session === 1).map((m) => [String(m.orderId), session(m)]));

  return new Map(
    rows.map((row) => [
      row.id,
      (row.meetingId ? byMid.get(row.meetingId) : row.targetId ? byOrder.get(row.targetId) : null) ?? null,
    ]),
  );
}

/**
 * a reminder past its use (a late dispatch): a lead reminder once the session started; the fixed
 * one (due 5 minutes before the start, or at the start when booked later) once the start passed by
 * more than a minute. the fixed one is told apart by its time: within 5 minutes of the start
 * @param timeToSend the reminder's time
 * @param start the session's start
 * @param now the dispatch time
 */
export const reminderTooLate = (timeToSend: Date, start: Date, now: Date) => {
  const fixed = timeToSend.getTime() >= start.getTime() - FIXED_REMINDER_MINUTES * 60_000;
  return fixed
    ? now.getTime() - start.getTime() > FIXED_REMINDER_GRACE_MS
    : now.getTime() >= start.getTime();
};

/**
 * the due rows that must not go out: session reminders whose session is gone (the order no longer
 * PAID: refunded or cancelled, here or in the dashboard; the meeting done, blocked or deleted), or
 * that come too late (reminderTooLate). other kinds are never dropped
 * @param rows the claimed due rows
 * @param now the dispatch time
 * @returns the ids to drop
 */
export async function droppedReminders(
  rows: {
    id: string;
    type: string | null;
    targetId: string | null;
    meetingId: string | null;
    timeToSend: Date;
  }[],
  now: Date = new Date(),
): Promise<string[]> {
  const reminders = rows.filter((row) => row.type === "SESSION_REMINDER");
  if (reminders.length === 0) return [];

  const sessions = await reminderSessions(reminders);
  return reminders
    .filter((row) => {
      const session = sessions.get(row.id);
      if (!session || !session.paid || session.done || session.blocked) return true;
      return reminderTooLate(row.timeToSend, meetingDateTime(session.date, session.time), now);
    })
    .map((row) => row.id);
}

/**
 * delete notification rows (reminders dropped by the dispatch: never pushed, never in the bell list)
 * @param ids the rows
 */
export async function deleteNotifications(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const { count } = await prisma.notification.deleteMany({ where: { id: { in: ids } } });
  return count;
}

/**
 * delete a meeting's reminders that weren't sent yet (the session moved)
 * @param meeting the meeting, its order and session number
 * @returns how many were deleted
 */
export async function deletePendingReminders(meeting: {
  mid: string;
  orderId: number;
  session: number;
}): Promise<number> {
  const { count } = await prisma.notification.deleteMany({
    where: { ...meetingReminders(meeting), sent: false },
  });
  return count;
}
