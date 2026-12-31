import "server-only";
// pacakges
import { getDay, parseISO } from "date-fns";

// prisma db
import prisma, { prismaAll } from "@/lib/database/db";
import { Consultant, Coupon, Prisma } from "@/lib/generated/prisma/client";

// prisma types
import {
  ApprovalState,
  Categories,
  ConsultantState,
  Gender,
  ReviewState,
  Weekday,
} from "@/lib/generated/prisma/enums";

// types
import { ConsultantCard, OwnerPreview } from "@/types/layout";

// booking
import { dayTimes } from "@/lib/booking/day-times";
import { freeSlotWhere } from "@/lib/booking/free-slot-where";

// pricing
import { getPricingSettings } from "@/data/admin/settings/pricing";
import { effectiveDurations, readCosts } from "@/utils/pricing";

// custom prisma data
export type ConsultantItem = {
  id: string;
  cid: number;
  image: string | null;
  name: string;
  title: string;
  rate: number | null;
  status: boolean;
  statusA: string;
  approved: string;
  created_at: Date;
  cost30: number;
  cost60: number;
  category: Categories;
  gender: Gender;
  review_count: number;
  years: number;
};

// get consultants with filter for consultant page
export const getConsultants = async (
  page: number = 1,
  search: string = "",
  orderBy: "newest" | "oldest" | "viral" | "random" = "random",
  categories?: string[],
  gender?: string[],
  rate?: string,
  minCost?: string,
  maxCost?: string,
  date?: string,
  time?: string,
  specialties?: string[],
) => {
  try {
    const pageSize = 9;
    const min = minCost != null ? Number(minCost) : undefined;
    const max = maxCost != null ? Number(maxCost) : undefined;

    const weekday = date ? Object.keys(Weekday)[getDay(parseISO(date))] : null;

    const clause =
      orderBy === "newest"
        ? Prisma.sql`c."created_at" DESC`
        : orderBy === "oldest"
          ? Prisma.sql`c."created_at" ASC`
          : orderBy === "random"
            ? Prisma.sql`c."sort_key" ASC`
            : Prisma.sql`c."rate" DESC NULLS LAST, c."created_at" DESC`;

    const searchWhere = search
      ? Prisma.sql`AND LOWER(c.name) LIKE LOWER(${`%${search}%`})`
      : Prisma.empty;

    const costWhere =
      min != null && max != null
        ? Prisma.sql`
          AND (
            (c."cost30" BETWEEN ${min} AND ${max})
            OR (c."cost60" BETWEEN ${min} AND ${max})
          )
        `
        : min != null
          ? Prisma.sql`
          AND (
            c."cost30" >= ${min}
            OR c."cost60" >= ${min}
          )
        `
          : max != null
            ? Prisma.sql`
          AND (
            c."cost30" <= ${max}
            OR c."cost60" <= ${max}
          )
        `
            : Prisma.empty;

    const categoryWhere =
      Array.isArray(categories) && categories.length > 0
        ? Prisma.sql`AND c."category" = ANY (${categories}::"Categories"[])`
        : Prisma.empty;

    const genderWhere =
      Array.isArray(gender) && gender.length > 0
        ? Prisma.sql`AND c."gender" IN (${Prisma.join(
            gender.map((g) => Prisma.sql`${g}::"Gender"`),
          )})`
        : Prisma.empty;

    const rateNumber = rate != null ? Number(rate) : null;

    const rateWhere =
      rateNumber == null || rateNumber === 0
        ? Prisma.empty
        : Prisma.sql`
          AND c."rate" > ${rateNumber - 1}
          AND c."rate" <= ${rateNumber}
        `;

    const timingJoin =
      weekday || time
        ? Prisma.sql`
          JOIN "consultant_timings" ct
            ON ct."consultantId" = c."cid"
        `
        : Prisma.empty;

    const timingWhere =
      weekday || time
        ? Prisma.sql`
          AND (${weekday ? Prisma.sql`ct."day" = ${weekday}::"Weekday"` : Prisma.sql`1=1`})
          AND (${time ? Prisma.sql`ct."time" = ${time}` : Prisma.sql`1=1`})
        `
        : Prisma.empty;

    // count
    const countQuery = Prisma.sql`
      SELECT COUNT(DISTINCT c.id)::bigint AS count
      FROM "consultants" c
      ${timingJoin}
      WHERE 1 = 1
        AND c."status" = true
        AND c."statusA" = 'PUBLISHED'
        AND c."approved" = 'APPROVED'
        AND c."centerId" IS NULL
        ${searchWhere}
        ${costWhere}
        ${categoryWhere}
        ${genderWhere}
        ${rateWhere}
        ${timingWhere}
    `;

    const countResult = (await prisma.$queryRaw(countQuery)) as {
      count: bigint;
    }[];

    const total = Number(countResult[0]?.count ?? 0);
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(Math.max(page, 1), pages);

    // items
    const itemsQuery = Prisma.sql`
      SELECT
        c.id,
        c.cid,
        c.name,
        c.title,
        c.status,
        c.image,
        c."statusA",
        c.approved,
        c.created_at,
        c.rate,
        c."cost30",
        c."cost60",
        c."sort_key",
        GREATEST(
          DATE_PART('year', AGE(NOW(), seniority)),
          1
        ) AS years,
        c."category"::text AS category,
        c."gender"::text   AS gender,
        COUNT(r.id)::bigint AS review_count
      FROM "consultants" c
      ${timingJoin}
      LEFT JOIN "reviews" r
        ON r."consultantId" = c."cid"
        AND r."status" = 'PUBLISHED'
      WHERE 1 = 1
        AND c."status" = true
        AND c."statusA" = 'PUBLISHED'
        AND c."approved" = 'APPROVED'
        AND c."centerId" IS NULL
        ${searchWhere}
        ${costWhere}
        ${categoryWhere}
        ${genderWhere}
        ${rateWhere}
        ${timingWhere}
      GROUP BY
        c.id,
        c.cid,
        c.name,
        c.title,
        c.status,
        c.image,
        c."statusA",
        c.approved,
        c.created_at,
        c."cost30",
        c."cost60",
        c."category",
        c."gender",
        c."sort_key"
      ORDER BY ${clause}
      LIMIT ${pageSize} OFFSET ${(safePage - 1) * pageSize}
    `;

    const items = (await prisma.$queryRaw(itemsQuery)) as (ConsultantItem & {
      review_count: bigint;
      review_avg_rate: number | null;
    })[];

    return { items, total, pages, page: safePage };
  } catch {
    return { items: [], total: 0, pages: 1, page: 1 };
  }
};

// the consultant profile's public fields: what the site's profile pages and the app read. never
// phone, commission, adminNote, cv, edu, cert, info, pendingImage, userId or the internal states
export type PublicConsultant = Pick<
  Consultant,
  | "cid"
  | "name"
  | "title"
  | "image"
  | "gender"
  | "category"
  | "rate"
  | "preference"
  | "neducation"
  | "nexperiences"
  | "nabout"
  | "status"
  | "cost30"
  | "cost45"
  | "cost60"
> & {
  years: number;
  reviews: number;
  specialties: string[];
  isFavorite: boolean;
};

// get consultant for consultant page (the site's profile and GET /api/mobile/consultants/consultant).
// no user (a guest): isFavorite is false
export const getConsultant = async (cid: number, userId?: string | null) => {
  try {
    const consultant = await prisma.$queryRaw<PublicConsultant[]>`
SELECT
  c.cid,
  c.name,
  c.title,
  c.image,
  c.gender,
  c.category,
  c.rate,
  c.preference,
  c.neducation,
  c.nexperiences,
  c.nabout,
  c.status,
  c.cost30,
  c.cost45,
  c.cost60,

  GREATEST(
    DATE_PART('year', AGE(NOW(), c.seniority))::int,
    1
  ) AS years,

  COUNT(DISTINCT r.id)::int AS reviews,

  COALESCE(
    ARRAY_AGG(DISTINCT s.name) FILTER (WHERE s.name IS NOT NULL),
    '{}'
  ) AS specialties,

  EXISTS (
    SELECT 1 FROM favorites f
    WHERE f."consultantId" = c.cid
    AND f."userId" = ${userId}
  ) AS "isFavorite"

FROM consultants c

LEFT JOIN reviews r
  ON r."consultantId" = c.cid
  AND r.status = 'PUBLISHED'

LEFT JOIN consultant_specialties cs
  ON cs."consultantId" = c.cid
LEFT JOIN specialties s
  ON s.id = cs."specialtyId"

WHERE c.cid = ${cid}
AND c.status = true
AND c."statusA" = 'PUBLISHED'
AND c.approved = 'APPROVED'
AND c."centerId" IS NULL

GROUP BY c.id, c.cid
`;

    return consultant[0] || null;
  } catch {
    return null;
  }
};

// consultant basic data, shared by the profile and the reserve form
const consultantInfoSelect = {
  name: true,
  image: true,
  gender: true,
  approved: true,
  statusA: true,
  status: true,
  category: true,
  DiscountConsultant: {
    select: {
      status: true,
      discountId: true,
    },
  },
} satisfies Prisma.ConsultantSelect;

// get consultant basic data | meta data consutant
// discovery: platform consultants only (safe client).
// null only when there is no such consultant (an id that can't exist included). a database error
// throws: the profile page caches this ("use cache"), and a null would cache the consultant as
// missing; a thrown error isn't cached, so the next request retries
export const getConsultantInfo = async (cid: number) => {
  if (!Number.isInteger(cid) || cid <= 0 || cid > 2_147_483_647) return null;

  // get current times
  const consultant = await prisma.consultant.findFirst({
    where: { cid },
    select: consultantInfoSelect,
  });
  // return
  return consultant || null;
};

// same data for the reserve form: unfiltered, so booking works for center consultants too.
// on the platform route the page has already 404'd a center consultant before this runs
export const getConsultantInfoForBooking = async (cid: number) => {
  try {
    const consultant = await prismaAll.consultant.findFirst({
      where: { cid },
      select: consultantInfoSelect,
    });
    return consultant || null;
  } catch {
    return null;
  }
};

// get consultant basic data | meta data consutant
export const getConsultantStates = async (cid: number) => {
  try {
    // get current times
    const consultant = await prisma.consultant.findFirst({
      where: { cid },
      select: { status: true, statusA: true, approved: true },
    });
    // return
    return consultant || null;
  } catch {
    // return
    return null;
  }
};

// get consultant coupons
export const getConsultantCoupons = async (cid: number) => {
  try {
    // get consultant coupons
    const coupons = await prisma.$queryRaw<Coupon[]>`
SELECT *
FROM "coupons"
WHERE "consultantId" = ${cid}
  AND "status" = 'PUBLISHED'
  AND "visibility" = 'PUBLIC'
  AND (
    ("starts_at" <= NOW() AND "expires_at" >= NOW()) OR
    ("starts_at" IS NULL AND "expires_at" >= NOW()) OR
    ("starts_at" <= NOW() AND "expires_at" IS NULL) OR
    ("starts_at" IS NULL AND "expires_at" IS NULL)
  )
ORDER BY RANDOM()
LIMIT 4`;
    // return
    return coupons || [];
  } catch {
    // return
    return [];
  }
};

// get consultant reviews
export const getConsultantReviews = async (cid: number) => {
  try {
    // get current times
    const consultant = await prisma.review.findMany({
      where: {
        consultantId: cid,
        status: ReviewState.PUBLISHED,
        // platform consultants only
        consultant: { centerId: null },
      },
    });
    // return
    return consultant || [];
  } catch {
    // return
    return [];
  }
};

// get consultant timings
// export const getConsultantAvailableTimes = async (
//   cid: number,
//   date: string,
//   weekday: Weekday,
//   now?: string,
// ) => {
//   try {
//     const rows = await prisma.$queryRaw<{ result: Record<string, string[]> }[]>`
//       SELECT jsonb_object_agg(phase, times) AS result
//       FROM (
//         SELECT
//           CASE
//             WHEN ct."time" < '04:30' THEN 'late'
//             WHEN ct."time" < '12:00' THEN 'day'
//             WHEN ct."time" < '18:00' THEN 'noon'
//             ELSE 'night'
//           END AS phase,
//           jsonb_agg(ct."time" ORDER BY ct."time"::time) AS times
//         FROM "consultant_timings" ct
//         WHERE
//           ct."consultantId" = ${cid}
//           AND ct."day" = ${weekday}::"Weekday"
//           AND (
//             ${now}::time IS NULL
//             OR ct."time"::time > ${now}::time
//           )
//           AND NOT EXISTS (
//             SELECT 1
//             FROM "orders" o
//             JOIN "payments" p ON p."orderId" = o.oid
//             JOIN "meetings" m ON m."orderId" = o.oid
//             WHERE
//               o."consultantId" = ct."consultantId"
//               AND m."time" = ct."time"
//               AND m."date" = ${date}
//               AND p."payment" IN (
//                 ${PaymentState.PAID},
//                 ${PaymentState.NEW},
//                 ${PaymentState.PROCESSING}
//               )
//           )
//         GROUP BY phase
//       ) t
//     `;

//     return rows[0].result ?? {};
//   } catch {
//     return {
//       late: [],
//       day: [],
//       noon: [],
//       night: [],
//     };
//   }
// };
// a day's free times by phase. the times are the consultant's on that date (dayTimes: the date's own
// times, or its weekday's weekly ones); the weekday is read from the date on the server, so the
// weekday argument (kept for the callers) is no longer used
export const getConsultantAvailableTimes = async (
  cid: number,
  date: string,
  weekday: Weekday,
  now?: string,
) => {
  try {
    const rows = await prisma.$queryRaw<{ result: Record<string, string[]> }[]>`
      SELECT jsonb_object_agg(phase, times) AS result
      FROM (
        SELECT
          CASE
            WHEN ct."time" < '04:30' THEN 'late'
            WHEN ct."time" < '12:00' THEN 'day'
            WHEN ct."time" < '18:00' THEN 'noon'
            ELSE 'night'
          END AS phase,
          jsonb_agg(ct."time" ORDER BY ct."time"::time) AS times
        FROM ${dayTimes(date, cid)} ct
        WHERE true${freeSlotWhere({ date, after: now })}

        GROUP BY phase
      ) t
    `;

    return rows[0].result ?? {};
  } catch {
    return {
      late: [],
      day: [],
      noon: [],
      night: [],
    };
  }
};

// get empty days: the weekdays the date steps grey out (the app's reservation-info too, same
// shape). a weekday is empty when it has no weekly times and no date of it from today (riyadh) on
// has its own times (consultant_day_overrides with at least one time). a date whose own times are
// empty stays pickable and lists no times, like a fully booked day
export const getUnavailableWeekdays = async (
  cid: number,
): Promise<Weekday[]> => {
  try {
    const missingDays = await prisma.$queryRaw<{ day: Weekday }[]>`
  WITH all_weekdays AS (
    SELECT unnest(enum_range(NULL::"Weekday")) AS day
  )
  SELECT aw.day
  FROM all_weekdays aw
  LEFT JOIN "consultant_timings" ct
    ON ct.day = aw.day AND ct."consultantId" = ${cid}
  WHERE ct.id IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM "consultant_day_overrides" d
      WHERE d."consultantId" = ${cid}
        AND cardinality(d."times") > 0
        AND d."date" >= to_char(now() AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD')
        AND to_char(d."date"::date, 'FMDAY')::"Weekday" = aw.day
    )
`;

    return missingDays.map((d) => d.day) || [];
  } catch {
    return [];
  }
};

// get consultant cost
// unfiltered: the base price behind resolveConsultantPricing → Pay, for center consultants too
// prices by length (readCosts: the cost30/45/60 columns win during the transition) and the effective
// single-session lengths (the override, else the platform default). one consultant query; the
// settings come from the cached getPricingSettings
export const getConsultantCost = async (
  cid: number,
): Promise<{ costs: Record<string, number>; durations: number[] } | null> => {
  try {
    const [row, settings] = await Promise.all([
      prismaAll.consultant.findUnique({
        where: {
          cid,
        },
        select: {
          cost30: true,
          cost45: true,
          cost60: true,
          costs: true,
          durations: true,
        },
      }),
      getPricingSettings(),
    ]);

    // validate
    if (!row) return null;

    return {
      costs: readCosts(row),
      durations: effectiveDurations(settings, row.durations),
    };
  } catch {
    return null;
  }
};

// get all published consultant profiles
export const getPuslishedConsultantsForHome = async () => {
  try {
    const consultants = await prisma.$queryRaw<ConsultantCard[]>`
      SELECT
        c.cid,
        c.name,
        c.title,
        c.image,
        c.category,
        c.rate,
        c.gender,
        c.created_at,
        c."cost30",

        (
          SELECT COUNT(*)
          FROM "reviews" r
          WHERE 
            r."consultantId" = c.cid
            AND r.status = ${ReviewState.PUBLISHED}::"ReviewState"
        ) AS reviews,
GREATEST(
    DATE_PART('year', AGE(NOW(), c.seniority))::int,
    1
  ) AS years,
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
      WHERE
        c.status = true
        AND c."statusA" = ${ConsultantState.PUBLISHED}::"ConsultantState"
        AND c.approved = ${ApprovalState.APPROVED}::"ApprovalState"
        AND c."centerId" IS NULL
      ORDER BY RANDOM()
      LIMIT 15;
    `;

    return consultants;
  } catch {
    return [];
  }
};

// get consultant by cid
// unfiltered: reschedule and package-session pages of a booked order, center consultants too
export const getOwnerByCid = async (cid: number) => {
  try {
    // get all conultants owners
    const owner = await prismaAll.consultant.findFirst({
      where: {
        cid: cid,
      },
      include: {
        DiscountConsultant: true,
      },
    });
    // return
    return owner;
  } catch {
    return null;
  }
};

// the signed-in owner's consultant id, name, approval, publication (statusA) and own
// visibility switch (status), for the mobile app's role gate (GET /api/mobile/owner/status
// and requireApprovedOwner); null when the owner has no consultant row yet. same safe client
// as getOwnerbyAuthor (platform consultants)
export const getOwnerApprovalByUser = async (userId: string) => {
  return prisma.consultant.findUnique({
    where: { userId },
    select: { cid: true, name: true, approved: true, statusA: true, status: true },
  });
};

// get consultant profile by author
export const getOwnerbyAuthor = async (userId: string) => {
  try {
    const exist = await prisma.consultant.findUnique({
      where: { userId },
    });
    return exist;
  } catch (error){
   console.log(error)
    return null;
  }
};

// get times by day and cid
export const getOwnerCidByAuthor = async (userId: string) => {
  try {
    // get current times
    const onwer = await prisma.consultant.findFirst({
      where: { userId },
      select: { cid: true },
    });
    // return
    return onwer?.cid;
  } catch {
    // return
    return undefined;
  }
};

// get owner for dues
export const getOwnerForDues = async (userId: string) => {
  try {
    // get current times
    const onwer = await prisma.consultant.findFirst({
      where: { userId },
      select: { cid: true, name: true, commission: true },
    });
    // return
    return onwer;
  } catch {
    // return
    return undefined;
  }
};

export const getBankAccountByAuthor = async (author: string) => {
  try {
    return await prisma.bankAccount.findFirst({
      where: { consultant: { userId: author } },
    });
  } catch {
    return null;
  }
};

// pleading page: public LAW consultants who opted in to pleading requests, same card data as
// the home list, in the directory's default order
export const getPleadingConsultants = async () => {
  try {
    return await prisma.$queryRaw<ConsultantCard[]>`
      SELECT
        c.cid,
        c.name,
        c.title,
        c.image,
        c.category,
        c.rate,
        c.gender,
        c.created_at,
        c."cost30",

        (
          SELECT COUNT(*)::int
          FROM "reviews" r
          WHERE
            r."consultantId" = c.cid
            AND r.status = ${ReviewState.PUBLISHED}::"ReviewState"
        ) AS reviews,
        GREATEST(
          DATE_PART('year', AGE(NOW(), c.seniority))::int,
          1
        ) AS years,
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
      WHERE
        c.status = true
        AND c."statusA" = ${ConsultantState.PUBLISHED}::"ConsultantState"
        AND c.approved = ${ApprovalState.APPROVED}::"ApprovalState"
        AND c."centerId" IS NULL
        AND c.category = ${Categories.LAW}::"Categories"
        AND c."pleadingEnabled" = true
      ORDER BY c."sort_key" ASC;
    `;
  } catch {
    return [];
  }
};

// the consultant's pleading opt-in; only a LAW consultant can turn it on or off.
// false when the consultant isn't LAW (or doesn't exist)
export const setPleadingEnabled = async (cid: number, enabled: boolean) => {
  try {
    const { count } = await prisma.consultant.updateMany({
      where: { cid, category: Categories.LAW },
      data: { pleadingEnabled: enabled },
    });
    return count > 0;
  } catch {
    return false;
  }
};
