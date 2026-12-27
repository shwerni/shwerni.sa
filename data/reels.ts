import "server-only";
import prisma from "@/lib/database/db";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  ApprovalState,
  Categories,
  ConsultantState,
  Gender,
} from "@/lib/generated/prisma/enums";
import { dayTimes } from "@/lib/booking/day-times";
import { effectiveDurations } from "@/utils/pricing";
import { getPricingSettings } from "@/data/admin/settings/pricing";

// a consultant row as the reels query reads it (durations: the override, empty = the default)
type ReelConsultantRow = {
  durations: number[];
  cid: number;
  name: string;
  title: string;
  nabout: string;
  gender: Gender;
  category: Categories;
  image: string | null;
  rate: number;
  cost30: number;
  cost45: number;
  cost60: number;
  years: number;
  seniority: Date;
  review_count: number;
};
// years of experience from seniority, at least 1 (also the app's discover, data/mobile/discover.ts)
export function calcYears(seniority: Date): number {
  return Math.max(
    1,
    Math.floor(
      (Date.now() - seniority.getTime()) / (1000 * 60 * 60 * 24 * 365),
    ),
  );
}

// every distinct time listed consultants have on the date (dayTimes: a date's own times, or its
// weekday's weekly ones), ascending; minTime drops the earlier ones (today)
export async function getAvailableTimesForDate(
  date: string,
  minTime?: string,
): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ time: string }[]>`
    SELECT DISTINCT ct."time" AS time
    FROM ${dayTimes(date)} ct
    INNER JOIN consultants c ON c.cid = ct."consultantId"
    WHERE c.status = true
      AND c."statusA" = ${ConsultantState.PUBLISHED}::"ConsultantState"
      AND c.approved = ${ApprovalState.APPROVED}::"ApprovalState"
      AND c."centerId" IS NULL
    ORDER BY ct."time"
  `;

  let times = rows.map((r) => r.time);
  if (minTime) times = times.filter((t) => t >= minTime);
  return times;
}

// the consultants (any status: the caller filters) with this time on the date (dayTimes)
export async function getConsultantIdsWithTimeAt(date: string, time: string): Promise<number[]> {
  const rows = await prisma.$queryRaw<{ cid: number }[]>`
    SELECT DISTINCT ct."consultantId" AS cid
    FROM ${dayTimes(date)} ct
    WHERE ct."time" = ${time}
  `;
  return rows.map((r) => r.cid);
}

export async function getConsultantsAvailableAt(
  date: string,
  time: string,
  gender: Gender | null = null,
  category: Categories | null = null,
  skip = 0,
  take = 5,
) {
  const rows = await prisma.$queryRaw<ReelConsultantRow[]>`
    SELECT 
      c.cid, c.name, c.title, c.nabout, c.gender, c.category, c.image, c.rate,
      c.cost30, c.cost45, c.cost60, c.durations, c.seniority,
      (
        SELECT COUNT(*)::int 
        FROM reviews r 
        WHERE r."consultantId" = c.cid 
          AND r.status = 'PUBLISHED'
      ) as review_count
    FROM consultants c
    INNER JOIN ${dayTimes(date)} ct ON c.cid = ct."consultantId"
    WHERE c.status = true
      -- Postgres requires strict casting for Prisma Enums in Raw SQL
      AND c."statusA" = 'PUBLISHED'::"ConsultantState"
      AND c.approved = 'APPROVED'::"ApprovalState"
      AND c."centerId" IS NULL
      AND ct.time = ${time}
      
      -- Conditionally inject optional filters
      ${gender ? Prisma.sql`AND c.gender = ${gender}::"Gender"` : Prisma.empty}
      ${category ? Prisma.sql`AND c.category = ${category}::"Categories"` : Prisma.empty}
      
      -- NOT EXISTS replaces the need to fetch bookedIds first
      AND NOT EXISTS (
        SELECT 1
        FROM orders o
        INNER JOIN meetings m ON o.oid = m."orderId"
        INNER JOIN payments p ON p."orderId" = o.oid
        WHERE o."consultantId" = c.cid
          AND m.date = ${date}
          AND m.time = ${time}
          AND p.payment = 'PAID'
      )
    ORDER BY c.sort_key DESC
    LIMIT ${take + 1}
    OFFSET ${skip};
  `;

  const hasMore = rows.length > take;

  // the lengths each consultant offers (the override, else the default), shown on the cards
  const settings = await getPricingSettings();

  return {
    hasMore,
    consultants: rows.slice(0, take).map((c) => ({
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
      review_count: c.review_count,
    })),
  };
}
