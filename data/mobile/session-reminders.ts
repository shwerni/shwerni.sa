import "server-only";

// prisma db
import prisma from "@/lib/database/db";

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
