import "server-only";
import prisma from "@/lib/database/db";
import {
  ApprovalState,
  ConsultantState,
  ReviewState,
} from "@/lib/generated/prisma/enums";
import { effectiveDurations } from "@/utils/pricing";
import { getPricingSettings } from "@/data/admin/settings/pricing";
import {
  getAvailableTimesForDate as getTimesOnDate,
  getConsultantIdsWithTimeAt,
} from "@/data/reels";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ReelConsultant = {
  cid: number;
  name: string;
  title: string;
  nabout: string;
  gender: string;
  category: string;
  image: string | null;
  rate: number;
  cost30: number;
  cost45: number;
  cost60: number;
  // the lengths the consultant offers (the override, else the platform default)
  durations: number[];
  years: number;
  review_count: number;
};

// ─── Helper ───────────────────────────────────────────────────────────────────

function calcYears(seniority: Date): number {
  return Math.max(
    1,
    Math.floor(
      (Date.now() - seniority.getTime()) / (1000 * 60 * 60 * 24 * 365),
    ),
  );
}

// ─── 1. Get all distinct available times for a given date ────────────────────
//
// Returns a sorted array of time strings (e.g. ["09:00","09:30",...]) that at
// least one active/approved consultant has on that date (the date's own times, or
// its weekday's weekly ones: data/reels.ts, the same query this file had).
// Optionally pass `minTime` (e.g. "09:25") to strip past times for today.

export async function getAvailableTimesForDate(
  date: string, // "yyyy-MM-dd"
  minTime?: string, // "HH:mm" — filter out slots before this time (for today)
): Promise<string[]> {
  return getTimesOnDate(date, minTime);
}

// ─── 2. Get consultants available at a specific date + time ──────────────────
//
// Returns consultants who:
//   ✓ are active, visible, approved
//   ✓ have this time on the date (the date's own times, or its weekday's weekly ones)
//   ✗ do NOT have a conflicting PAID order/meeting at this date + time

export async function getConsultantsAvailableAt(
  date: string, // "yyyy-MM-dd"
  time: string, // "HH:mm"
): Promise<ReelConsultant[]> {
  // the consultants with this time on the date (data/reels.ts, dayTimes)
  const withTime = await getConsultantIdsWithTimeAt(date, time);

  // Step 1 — find consultant IDs that already have a PAID booking at this slot
  const booked = await prisma.$queryRaw<{ consultantId: number }[]>`
    SELECT DISTINCT o."consultantId"
    FROM orders o
    JOIN meetings m ON o.oid = m."orderId"
    JOIN payments p ON p."orderId" = o.oid
    WHERE m.date  = ${date}
      AND m.time  = ${time}
      AND p.payment = 'PAID'
  `;

  const bookedIds = booked.map((r) => r.consultantId);

  // Step 2 — query consultants with the matching time, excluding booked
  const consultants = await prisma.consultant.findMany({
    where: {
      status: true,
      statusA: ConsultantState.PUBLISHED,
      approved: ApprovalState.APPROVED,
      cid: { in: withTime.filter((cid) => !bookedIds.includes(cid)) },
    },
    select: {
      cid: true,
      name: true,
      title: true,
      nabout: true,
      gender: true,
      category: true,
      image: true,
      rate: true,
      cost30: true,
      cost45: true,
      cost60: true,
      durations: true,
      seniority: true,
      _count: {
        select: { reviews: { where: { status: ReviewState.PUBLISHED } } },
      },
    },
    orderBy: { sort_key: "desc" },
  });

  // the lengths each consultant offers, from the cached pricing settings
  const settings = await getPricingSettings();

  return consultants.map((c) => ({
    cid: c.cid,
    name: c.name,
    title: c.title,
    nabout: c.nabout,
    gender: c.gender,
    category: c.category,
    image: c.image,
    rate: c.rate,
    cost30: c.cost30,
    cost45: c.cost45,
    cost60: c.cost60,
    durations: effectiveDurations(settings, c.durations),
    years: calcYears(c.seniority),
    review_count: c._count.reviews,
  }));
}
