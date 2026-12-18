import "server-only";

// prisma db
import prisma from "@/lib/database/db";
import { Prisma } from "@/lib/generated/prisma/client";

// lib
import { freeSlotWhere } from "@/lib/booking/free-slot-where";

// utils
import { add25Minutes, dateToWeekDay, getDatesAhead, timeZone } from "@/utils/date";
import { effectiveDurations } from "@/utils/pricing";

// data
import { calcYears } from "@/data/reels";
import { getPricingSettings } from "@/data/admin/settings/pricing";

// constants
import { BOOKING_WINDOW_DAYS } from "@/constants/booking";

// prisma types
import type { Categories, Gender } from "@/lib/generated/prisma/enums";

// the app's discover (GET discover/times, GET discover/consultants): the website's reels queries
// (data/reels.ts, unchanged for the website) with the gender / category filters on the times too,
// and freeSlotWhere for "free" (paid sessions, unpaid holds, free sessions), so a shown time or
// consultant can be booked

export interface DiscoverFilters {
  gender: Gender | null;
  category: Categories | null;
}

// a day the client may pick: open = some time may still be booked that day; after = the cutoff
// time on the lead's day (riyadh now + 25 minutes), null on later days
export interface DiscoverDay {
  open: boolean;
  after: string | null;
}

// GET discover/consultants -> items
export interface DiscoverConsultant {
  cid: number;
  name: string;
  title: string;
  about: string;
  gender: Gender;
  category: Categories;
  image: string | null;
  rate: number | null;
  years: number;
  reviews: number;
  // the public prices, display only (the booking prices on the server)
  prices: { 30: number; 45: number; 60: number };
  // the lengths the consultant offers (the website's card shows only these prices)
  durations: number[];
}

type DiscoverConsultantRow = {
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
  durations: number[];
  seniority: Date;
  review_count: number;
};

/**
 * the booking's window (isBookableSlot): BOOKING_WINDOW_DAYS from riyadh now + 25 minutes; riyadh
 * today is accepted too (closed once the lead has passed midnight). null: outside the window
 * @param date yyyy-MM-dd
 * @param now riyadh now (timeZone().iso)
 */
export const discoverDay = (date: string, now: Date = timeZone().iso): DiscoverDay | null => {
  const lead = add25Minutes(now);
  const days = new Set([
    ...getDatesAhead(BOOKING_WINDOW_DAYS, now),
    ...getDatesAhead(BOOKING_WINDOW_DAYS, lead.iso),
  ]);
  if (!days.has(date)) return null;
  if (date < lead.date) return { open: false, after: null };
  return { open: true, after: date === lead.date ? lead.time : null };
};

// the listed consultants: the website's reels rule (shown, published, approved, not a center's)
const consultantWhere = ({ gender, category }: DiscoverFilters) => Prisma.sql`
      c.status = true
      AND c."statusA" = 'PUBLISHED'::"ConsultantState"
      AND c.approved = 'APPROVED'::"ApprovalState"
      AND c."centerId" IS NULL
      ${gender ? Prisma.sql`AND c.gender = ${gender}::"Gender"` : Prisma.empty}
      ${category ? Prisma.sql`AND c.category = ${category}::"Categories"` : Prisma.empty}`;

// the weekday of a calendar day, independent of the server's time zone (isBookableSlot's way)
const weekdayOf = (date: string) => dateToWeekDay(new Date(`${date}T12:00:00Z`));

/**
 * the slot times (HH:mm, ascending) at which at least one matching consultant is free that day
 * @param date yyyy-MM-dd, in the window
 * @param day the day's cutoff (discoverDay)
 * @param filters gender / category
 */
export const discoverTimesQuery = (date: string, day: DiscoverDay, filters: DiscoverFilters) =>
  Prisma.sql`
    SELECT DISTINCT ct."time" AS time
    FROM "consultant_timings" ct
    INNER JOIN "consultants" c ON c.cid = ct."consultantId"
    WHERE ${consultantWhere(filters)}
      AND ct."day" = ${weekdayOf(date)}::"Weekday"${freeSlotWhere({ date, after: day.after })}
    ORDER BY ct."time"
  `;

/**
 * the free times of a day for the filters (none on a closed day)
 * @param date yyyy-MM-dd, in the window
 * @param day the day's cutoff (discoverDay)
 * @param filters gender / category
 */
export const getDiscoverTimes = async (
  date: string,
  day: DiscoverDay,
  filters: DiscoverFilters,
): Promise<string[]> => {
  if (!day.open) return [];
  const rows = await prisma.$queryRaw<{ time: string }[]>(discoverTimesQuery(date, day, filters));
  return rows.map((row) => row.time);
};

/**
 * one page of the consultants free at a date and time, by sort_key (getConsultantsAvailableAt's
 * query with freeSlotWhere instead of its paid-only check); public fields only
 * @param date yyyy-MM-dd, in the window
 * @param time HH:mm
 * @param day the day's cutoff (discoverDay)
 * @param filters gender / category
 * @param skip rows before the page
 * @param take the page size (one more is read to know if there's a next page)
 */
export const discoverConsultantsQuery = (
  date: string,
  time: string,
  day: DiscoverDay,
  filters: DiscoverFilters,
  skip: number,
  take: number,
) => Prisma.sql`
    SELECT
      c.cid, c.name, c.title, c.nabout, c.gender, c.category, c.image, c.rate,
      c.cost30, c.cost45, c.cost60, c.durations, c.seniority,
      (
        SELECT COUNT(*)::int
        FROM reviews r
        WHERE r."consultantId" = c.cid
          AND r.status = 'PUBLISHED'
      ) AS review_count
    FROM "consultants" c
    INNER JOIN "consultant_timings" ct ON c.cid = ct."consultantId"
    WHERE ${consultantWhere(filters)}
      AND ct."day" = ${weekdayOf(date)}::"Weekday"
      AND ct."time" = ${time}${freeSlotWhere({ date, after: day.after })}
    ORDER BY c.sort_key DESC
    LIMIT ${take + 1}
    OFFSET ${skip}
  `;

/**
 * a page of free consultants and whether another page follows
 * @param date yyyy-MM-dd, in the window
 * @param time HH:mm
 * @param day the day's cutoff (discoverDay)
 * @param filters gender / category
 * @param skip rows before the page
 * @param take the page size
 */
export const getDiscoverConsultants = async (
  date: string,
  time: string,
  day: DiscoverDay,
  filters: DiscoverFilters,
  skip: number,
  take: number,
): Promise<{ items: DiscoverConsultant[]; hasMore: boolean }> => {
  if (!day.open) return { items: [], hasMore: false };

  const rows = await prisma.$queryRaw<DiscoverConsultantRow[]>(
    discoverConsultantsQuery(date, time, day, filters, skip, take),
  );

  // the lengths each consultant offers (the override, else the default), as the website's cards
  const settings = await getPricingSettings();

  return {
    hasMore: rows.length > take,
    items: rows.slice(0, take).map((c) => ({
      cid: c.cid,
      name: c.name,
      title: c.title,
      about: c.nabout,
      gender: c.gender,
      category: c.category,
      image: c.image || null,
      // 0 is "no rating yet"
      rate: c.rate > 0 ? c.rate : null,
      years: calcYears(c.seniority),
      reviews: c.review_count,
      prices: { 30: c.cost30, 45: c.cost45, 60: c.cost60 },
      durations: effectiveDurations(settings, c.durations),
    })),
  };
};
