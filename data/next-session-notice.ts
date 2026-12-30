import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { MeetingLogAction, PaymentState, SessionType } from "@/lib/generated/prisma/enums";

/**
 * the done sessions of paid packages whose next-session notice isn't handled yet, with their order
 * and all its meetings (the rule picks the due ones: utils/next-session.ts). however the session was
 * marked done (whatsapp, site, dashboard, app), it's here
 */
export const getNextSessionNoticeCandidates = () =>
  prisma.meeting.findMany({
    where: {
      done: true,
      nextSessionNoticeAt: null,
      orders: {
        session: SessionType.MULTIPLE,
        programId: null,
        payment: { payment: PaymentState.PAID },
      },
    },
    select: {
      mid: true,
      session: true,
      done: true,
      orders: {
        select: {
          oid: true,
          name: true,
          phone: true,
          session: true,
          programId: true,
          sessionCount: true,
          consultant: { select: { name: true } },
          payment: { select: { payment: true } },
          meeting: { select: { session: true, done: true } },
        },
      },
    },
    orderBy: { mid: "asc" },
  });

export type NextSessionNoticeCandidate = Awaited<
  ReturnType<typeof getNextSessionNoticeCandidates>
>[number];

/**
 * claims a session's notice: only one run gets it (the update matches while it's still unhandled)
 * @param mid the done session
 * @returns the claim's time, or null when another run has it (or it isn't done anymore)
 */
export const claimNextSessionNotice = async (mid: string): Promise<Date | null> => {
  const at = new Date();
  const claimed = await prisma.meeting.updateMany({
    where: { mid, done: true, nextSessionNoticeAt: null },
    data: { nextSessionNoticeAt: at },
  });
  return claimed.count === 1 ? at : null;
};

/**
 * gives a refused notice back to the next run: only this run's own claim
 * @param mid the session
 * @param at the claim's time
 */
export const releaseNextSessionNotice = (mid: string, at: Date) =>
  prisma.meeting.updateMany({
    where: { mid, nextSessionNoticeAt: at },
    data: { nextSessionNoticeAt: null },
  });

/**
 * when the session was last marked done (its latest DONE meeting log), or null
 * @param mid the session
 */
export const sessionDoneAt = async (mid: string): Promise<Date | null> => {
  const log = await prisma.meetingLog.findFirst({
    where: { meetingId: mid, action: MeetingLogAction.DONE },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return log?.createdAt ?? null;
};
