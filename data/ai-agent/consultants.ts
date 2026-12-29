import "server-only";

// shwerni ai agent: the consultant reads behind searchConsultants. listable platform consultants
// only, with the same clause as the website's lists (getConsultants): status on, PUBLISHED,
// APPROVED and no center. raw sql isn't filtered by the safe client, so the clause is written here

// prisma db
import prisma from "@/lib/database/db";
import { Prisma } from "@/lib/generated/prisma/client";

// prisma types
import {
  ApprovalState,
  Categories,
  ConsultantState,
  Gender,
  GenderPreference,
  ReviewState,
  Weekday,
} from "@/lib/generated/prisma/enums";

// prisma data
import { getNextSlots, type NextSlot } from "@/data/mobile/next-slots";

// booking
import { dayTimes } from "@/lib/booking/day-times";
import { freeSlotWhere } from "@/lib/booking/free-slot-where";
import { BOOKING_LEAD_MINUTES, BOOKING_WINDOW_DAYS } from "@/constants/booking";

// lib
import { ARABIC_FOLD_FROM, ARABIC_FOLD_TO, nameKey } from "@/lib/ai-agent/arabic";

// a candidate's public fields: never phone, commission, notes or bank details
export type AgentCandidateRow = {
  cid: number;
  name: string;
  title: string;
  image: string | null;
  gender: Gender;
  // who the consultant serves (Consultant.preference)
  audience: GenderPreference;
  category: Categories;
  rate: number | null;
  years: number;
  reviews: number;
  specialties: string[];
};

export type CandidateFilters = {
  category?: Categories;
  gender?: Gender;
  // the client's own gender: consultants who serve only the other gender are left out
  clientGender?: Gender;
  // part of the consultant's name, as the client wrote it (nameKey folds it)
  name?: string;
  limit: number;
};

// the audiences a client of this gender may book
const AUDIENCES_FOR: Record<Gender, GenderPreference[]> = {
  [Gender.MALE]: [GenderPreference.BOTH, GenderPreference.MEN_ONLY],
  [Gender.FEMALE]: [GenderPreference.BOTH, GenderPreference.WOMEN_ONLY],
};

/**
 * listable platform consultants for ranking, with their specialties and published reviews count
 * @param filters category, gender, the client's gender, part of the name, and how many to read
 */
export async function getAgentCandidates(filters: CandidateFilters): Promise<AgentCandidateRow[]> {
  const name = filters.name ? nameKey(filters.name) : "";

  const categoryWhere = filters.category
    ? Prisma.sql`AND c."category" = ${filters.category}::"Categories"`
    : Prisma.empty;
  const genderWhere = filters.gender
    ? Prisma.sql`AND c."gender" = ${filters.gender}::"Gender"`
    : Prisma.empty;
  const audienceWhere = filters.clientGender
    ? Prisma.sql`AND c."preference" IN (${Prisma.join(
        AUDIENCES_FOR[filters.clientGender].map((a) => Prisma.sql`${a}::"GenderPreference"`),
      )})`
    : Prisma.empty;
  // the stored name folded like nameKey: the letter forms, dots as spaces, spaces collapsed
  const nameWhere = name
    ? Prisma.sql`AND regexp_replace(translate(lower(c."name"), ${`${ARABIC_FOLD_FROM}.`}, ${`${ARABIC_FOLD_TO} `}), ${"\\s+"}, ' ', 'g') LIKE ${`%${name}%`}`
    : Prisma.empty;

  return prisma.$queryRaw<AgentCandidateRow[]>`
    SELECT
      c.cid,
      c.name,
      c.title,
      c.image,
      c.gender,
      c.preference AS audience,
      c.category,
      c.rate,
      GREATEST(DATE_PART('year', AGE(NOW(), c.seniority))::int, 1) AS years,
      (
        SELECT COUNT(*)::int
        FROM "reviews" r
        WHERE r."consultantId" = c.cid
          AND r.status = ${ReviewState.PUBLISHED}::"ReviewState"
      ) AS reviews,
      COALESCE(
        (
          SELECT ARRAY_AGG(s.name)
          FROM "consultant_specialties" cs
          JOIN "specialties" s ON s.id = cs."specialtyId"
          WHERE cs."consultantId" = c.cid
        ),
        ARRAY[]::text[]
      ) AS specialties
    FROM "consultants" c
    WHERE c.status = true
      AND c."statusA" = ${ConsultantState.PUBLISHED}::"ConsultantState"
      AND c.approved = ${ApprovalState.APPROVED}::"ApprovalState"
      AND c."centerId" IS NULL
      ${categoryWhere}
      ${genderWhere}
      ${audienceWhere}
      ${nameWhere}
    ORDER BY c."sort_key" ASC
    LIMIT ${filters.limit}
  `;
}

// the days and hours a client asked for: weekdays, and a start time from (inclusive) to
// (exclusive), "HH:mm"
export type SlotWindow = {
  weekdays?: Weekday[];
  from?: string | null;
  to?: string | null;
};

/**
 * each consultant's earliest free slot inside the window, over the booking window (riyadh now +
 * BOOKING_LEAD_MINUTES, BOOKING_WINDOW_DAYS days), from his times on each date (dayTimes) and by
 * the same free-slot rule as every slot list (freeSlotWhere). no window: the app's next-slots
 * query as is
 * @param cids consultants already filtered as listable
 * @param window the client's days and hours
 */
export async function getAgentNextSlots(cids: number[], window: SlotWindow): Promise<NextSlot[]> {
  if (cids.length === 0) return [];
  const hasDays = !!window.weekdays && window.weekdays.length > 0;
  if (!hasDays && !window.from && !window.to) return getNextSlots(cids);

  const dayWhere = hasDays
    ? Prisma.sql`AND ct."day" IN (${Prisma.join(window.weekdays!.map((d) => Prisma.sql`${d}::"Weekday"`))})`
    : Prisma.empty;
  const fromWhere = window.from ? Prisma.sql`AND ct."time"::time >= ${window.from}::time` : Prisma.empty;
  const toWhere = window.to ? Prisma.sql`AND ct."time"::time < ${window.to}::time` : Prisma.empty;

  return prisma.$queryRaw<NextSlot[]>`
    WITH lead AS (
      SELECT (now() AT TIME ZONE 'Asia/Riyadh') + make_interval(mins => ${BOOKING_LEAD_MINUTES}) AS t
    ),
    days AS (
      SELECT (l.t::date + g) AS d, l.t
      FROM lead l, generate_series(0, ${BOOKING_WINDOW_DAYS - 1}) g
    )
    SELECT c.cid, s.date, s.time
    FROM unnest(${cids}::int[]) AS c(cid)
    LEFT JOIN LATERAL (
      SELECT to_char(dd.d, 'YYYY-MM-DD') AS date, ct."time" AS time
      FROM days dd
      CROSS JOIN LATERAL ${dayTimes(Prisma.sql`to_char(dd.d, 'YYYY-MM-DD')`, Prisma.sql`c.cid`)} ct
      WHERE true
        ${dayWhere}
        ${fromWhere}
        ${toWhere}${freeSlotWhere({
          date: Prisma.sql`to_char(dd.d, 'YYYY-MM-DD')`,
          after: Prisma.sql`(CASE WHEN dd.d = dd.t::date THEN to_char(dd.t, 'HH24:MI') END)`,
        })}
      ORDER BY dd.d, ct."time"::time
      LIMIT 1
    ) s ON true
  `;
}

/**
 * how often each consultant's card was shown lately: the first `visible` cards of every saved
 * searchConsultants reply of the last `days` days, counted by cid. reads only the cards' cids,
 * never a message's text or who it belongs to
 * @param days the window, in days back from now
 * @param visible the cards a reply shows before «اقتراحات أكثر»
 */
export async function getAgentRecentShows(days: number, visible: number): Promise<{ cid: number; shows: number }[]> {
  return prisma.$queryRaw<{ cid: number; shows: number }[]>`
    SELECT (c.card->>'cid')::int AS cid, COUNT(*)::int AS shows
    FROM "ai_agent_messages" m
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(m.parts) = 'array' THEN m.parts ELSE '[]'::jsonb END
    ) AS p(part)
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(p.part->'output'->'consultants') = 'array' THEN p.part->'output'->'consultants' ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS c(card, n)
    WHERE m."createdAt" >= now() - make_interval(days => ${days}::int)
      AND m.role = 'ASSISTANT'::"AiAgentRole"
      AND p.part->>'type' = 'tool-searchConsultants'
      AND c.n <= ${visible}::int
      AND (c.card->>'cid') ~ '^[0-9]+$'
    GROUP BY 1
  `;
}

/**
 * a consultant the agent may book: listable on the platform (the same clause as the lists: status
 * on, PUBLISHED, APPROVED, no center). null for anyone else
 * @param cid the consultant's id from a tool input or a draft
 */
export async function getAgentBookableConsultant(cid: number): Promise<{ cid: number; name: string } | null> {
  const rows = await prisma.$queryRaw<{ cid: number; name: string }[]>`
    SELECT c.cid, c.name
    FROM "consultants" c
    WHERE c.cid = ${cid}
      AND c.status = true
      AND c."statusA" = ${ConsultantState.PUBLISHED}::"ConsultantState"
      AND c.approved = ${ApprovalState.APPROVED}::"ApprovalState"
      AND c."centerId" IS NULL
    LIMIT 1
  `;
  return rows[0] ?? null;
}
