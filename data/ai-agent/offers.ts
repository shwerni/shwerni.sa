import "server-only";

// shwerni ai agent: getActiveOffers' reads. getActiveDiscounts (data/discounts.ts) reads every
// discount with status on, whatever its dates, visibility or center, so it isn't used here. the
// coupons follow the /coupons page's rule (getCoupons, data/coupon.ts): both use
// bookableConsultantWhere (lib/booking/bookable-consultant.ts), so their counts match

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { Categories, CouponState, CouponVisibility } from "@/lib/generated/prisma/enums";

// lib
import { ARABIC_FOLD_FROM, ARABIC_FOLD_TO, nameKey } from "@/lib/ai-agent/arabic";
import { bookableConsultantWhere } from "@/lib/booking/bookable-consultant";

// utils
import { timeZone } from "@/utils/date";

// the most consultants a name filter matches (any state: the coupon query keeps the bookable ones)
const NAME_MATCH_LIMIT = 200;

export type AgentCouponFilters = {
  // part of the consultant's name, as the client wrote it (nameKey folds it)
  consultantName?: string;
  category?: Categories;
};

// a coupon card's fields
const couponSelect = {
  code: true,
  discount: true,
  expires_at: true,
  consultantId: true,
  consultant: { select: { name: true } },
} as const;

// highest discount, then the soonest end (no end date last), then the newest
const couponOrder = [
  { discount: "desc" as const },
  { expires_at: { sort: "asc" as const, nulls: "last" as const } },
  { created_at: "desc" as const },
];

/**
 * consultants whose name holds the client's words, matched the way searchConsultants matches a
 * name (the folded letter forms, dots as spaces). by name only: the coupon query applies the
 * bookable rule (bookableConsultantWhere) to every coupon, so it isn't repeated here
 * @param name the client's words, already folded by nameKey
 */
async function cidsByName(name: string): Promise<number[]> {
  const rows = await prisma.$queryRaw<{ cid: number }[]>`
    SELECT c.cid
    FROM "consultants" c
    WHERE regexp_replace(translate(lower(c."name"), ${`${ARABIC_FOLD_FROM}.`}, ${`${ARABIC_FOLD_TO} `}), ${"\\s+"}, ' ', 'g') LIKE ${`%${name}%`}
    LIMIT ${NAME_MATCH_LIMIT}
  `;
  return rows.map((r) => r.cid);
}

/**
 * the public, published, started and unexpired platform coupons a client can use: platform-wide
 * ones, and those of a consultant a client can book (bookableConsultantWhere, the same rule as the
 * /coupons page). platform-wide coupons first, then the consultants' by highest discount and
 * soonest end. a name or category narrows the consultants' coupons; platform-wide ones work with
 * every consultant, so they stay. the relation filter isn't covered by the safe client, so the
 * consultant clause is written here
 * @param limit the most to return
 * @param filters part of a consultant's name, or a category
 * @returns up to limit coupons, and how many match in all
 */
export async function getAgentCoupons(limit: number, filters: AgentCouponFilters = {}) {
  const now = new Date();
  const name = filters.consultantName ? nameKey(filters.consultantName) : "";
  const cids = name ? await cidsByName(name) : null;

  const live = {
    status: CouponState.PUBLISHED,
    visibility: CouponVisibility.PUBLIC,
    centerId: null,
    AND: [
      { OR: [{ starts_at: null }, { starts_at: { lte: now } }] },
      { OR: [{ expires_at: null }, { expires_at: { gte: now } }] },
    ],
  };
  const platformWhere = { ...live, consultantId: null };
  const consultantWhere = {
    ...live,
    consultantId: cids ? { in: cids } : { not: null },
    consultant: {
      is: {
        ...bookableConsultantWhere,
        ...(filters.category ? { category: filters.category } : {}),
      },
    },
  };

  const [platform, platformTotal, consultants, consultantTotal] = await Promise.all([
    prisma.coupon.findMany({ where: platformWhere, select: couponSelect, orderBy: couponOrder, take: limit }),
    prisma.coupon.count({ where: platformWhere }),
    prisma.coupon.findMany({ where: consultantWhere, select: couponSelect, orderBy: couponOrder, take: limit }),
    prisma.coupon.count({ where: consultantWhere }),
  ]);

  return {
    coupons: [...platform, ...consultants].slice(0, limit),
    total: platformTotal + consultantTotal,
  };
}

/**
 * running, visible platform discounts (campaigns): the same "now" as the site's pricing
 * (getActiveDiscountFor, data/event.ts), soonest ending first
 * @param limit the most to return
 */
export async function getAgentActiveDiscounts(limit: number) {
  const { iso: now } = timeZone();
  return prisma.discount.findMany({
    where: {
      status: true,
      visibility: true,
      centerId: null,
      startDate: { lte: now },
      endDate: { gte: now },
    },
    select: { did: true, title: true, description: true, endDate: true },
    orderBy: { endDate: "asc" },
    take: limit,
  });
}
