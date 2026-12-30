import "server-only";

// prisma data
import {
  claimNextSessionNotice,
  getNextSessionNoticeCandidates,
  releaseNextSessionNotice,
  sessionDoneAt,
} from "@/data/next-session-notice";

// lib
import { notificationPackageNextSession } from "@/lib/notifications/site";

// utils
import { nextSessionNotice } from "@/utils/next-session";

// a refused send is given back to the next run while the session was marked done this recently:
// about 8 tries on the 15-minute cron, then it's kept as handled (given up)
export const NEXT_SESSION_RETRY_MS = 2 * 60 * 60 * 1000;

// at most this many sends in one run; the rest wait for the next run
export const NEXT_SESSION_MAX_PER_RUN = 25;

export type NextSessionNoticeRun = { sent: number; failed: number; retry: number };

/**
 * the package next-session notices (package_next_session_v1), from the reschedule cron: one per
 * completed session, whichever way it was marked done. each is claimed first (one run only, even
 * when two overlap), and the claim is kept, so a session reset and marked done again isn't
 * notified twice. a refusal is logged and retried for NEXT_SESSION_RETRY_MS. never throws
 * @param now the run's time
 */
export async function sendPackageNextSessionNotices(
  now: Date = new Date(),
): Promise<NextSessionNoticeRun> {
  const run: NextSessionNoticeRun = { sent: 0, failed: 0, retry: 0 };

  try {
    const candidates = await getNextSessionNoticeCandidates();

    for (const meeting of candidates) {
      if (run.sent + run.failed >= NEXT_SESSION_MAX_PER_RUN) break;

      const order = meeting.orders;
      const notice = nextSessionNotice(order, meeting);
      if (!notice) continue;

      const claimedAt = await claimNextSessionNotice(meeting.mid);
      if (!claimedAt) continue;

      const result = await notificationPackageNextSession(
        order.phone,
        order.name,
        notice.completed,
        order.consultant.name,
        order.oid,
        notice.remaining,
        notice.next,
      ).catch(() => null);

      if (result?.ok) {
        run.sent++;
        console.info(`[next-session] oid=${order.oid} session=${notice.completed} notice sent`);
        continue;
      }

      run.failed++;
      const code = result && !result.ok ? (result.errorCode ?? result.httpStatus ?? "-") : "throw";
      const doneAt = await sessionDoneAt(meeting.mid).catch(() => null);
      const retry = !!doneAt && now.getTime() - doneAt.getTime() < NEXT_SESSION_RETRY_MS;
      if (retry) {
        await releaseNextSessionNotice(meeting.mid, claimedAt);
        run.retry++;
      }
      console.error(
        `[next-session] oid=${order.oid} session=${notice.completed} whatsapp failed code=${code} ${retry ? "retry next run" : "gave up"}`,
      );
    }
  } catch (error) {
    console.error(
      "[next-session] notices failed",
      error instanceof Error ? error.message : "unknown error",
    );
  }

  return run;
}
