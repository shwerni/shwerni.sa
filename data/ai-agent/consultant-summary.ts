import "server-only";

// shwerni ai agent: the consultant's numbers for one riyadh month (getConsultantSummary). every
// query is scoped to the session consultant's own cid. the orders follow the dues page's filter
// (payment PAID, no center order: a refund moves the payment to REFUND, so refunded orders are
// out); the reviews are the published ones (what his page shows)

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { PaymentState, ReviewState } from "@/lib/generated/prisma/enums";

// prisma data
import { getOwnerDues, sumShare } from "@/data/mobile/owner-dues";

// one month's numbers
export type ConsultantMonthStats = {
  // paid orders created in the month
  paidBookings: number;
  // sessions in the month marked done, or attended by every participant
  completedSessions: number;
  // published reviews written in the month, and their average stars (null without one)
  reviews: number;
  averageRating: number | null;
};

// the month's dues as the dues page totals them: its orders (by due_at's riyadh month) and the
// consultant's summed share
export type ConsultantMonthDues = { orders: number; share: number };

/**
 * a riyadh month's first instant and the next month's (riyadh is UTC+3 all year)
 * @param month yyyy-MM
 */
export function riyadhMonthRange(month: string): { start: Date; end: Date } {
  const [year, m] = month.split("-").map(Number);
  const next = m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
  return { start: new Date(`${month}-01T00:00:00+03:00`), end: new Date(`${next}-01T00:00:00+03:00`) };
}

/**
 * the consultant's numbers for one month
 * @param cid the session consultant's cid
 * @param month yyyy-MM (riyadh)
 */
export async function getConsultantMonthStats(cid: number, month: string): Promise<ConsultantMonthStats> {
  const { start, end } = riyadhMonthRange(month);
  const paid = { consultantId: cid, centerId: null, payment: { payment: PaymentState.PAID } };
  const [paidBookings, meetings, reviews] = await Promise.all([
    prisma.order.count({ where: { ...paid, created_at: { gte: start, lt: end } } }),
    // a meeting's date is its riyadh day (yyyy-MM-dd)
    prisma.meeting.findMany({
      where: { date: { startsWith: `${month}-` }, orders: paid },
      select: { done: true, participants: { select: { attended: true } } },
    }),
    prisma.review.aggregate({
      where: { consultantId: cid, status: ReviewState.PUBLISHED, created_at: { gte: start, lt: end } },
      _avg: { rate: true },
      _count: { _all: true },
    }),
  ]);
  const completed = meetings.filter(
    (m) => m.done || (m.participants.length > 0 && m.participants.every((p) => p.attended)),
  ).length;
  const average = reviews._avg.rate;
  return {
    paidBookings,
    completedSessions: completed,
    reviews: reviews._count._all,
    averageRating: average === null ? null : Math.round(average * 10) / 10,
  };
}

/**
 * the month's dues: the dues page's rows and per-order share (getOwnerDues, the app's copy of the
 * page's calculation), for the orders whose due_at falls in the month
 * @param cid the session consultant's cid
 * @param month yyyy-MM (riyadh)
 */
export async function getConsultantMonthDues(cid: number, month: string): Promise<ConsultantMonthDues> {
  const rows = (await getOwnerDues(cid)).filter((row) => row.month === month);
  return { orders: rows.length, share: sumShare(rows) };
}
