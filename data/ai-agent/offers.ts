import "server-only";

// shwerni ai agent: getActiveOffers' reads. getActiveDiscounts (data/discounts.ts) reads every
// discount with status on, whatever its dates, visibility or center, and getCoupons (data/coupon.ts)
// keeps coupons of hidden consultants, so neither is used here

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import {
  ApprovalState,
  Categories,
  ConsultantState,
  CouponState,
  CouponVisibility,
} from "@/lib/generated/prisma/enums";

// lib
import { ARABIC_FOLD_FROM, ARABIC_FOLD_TO, nameKey } from "@/lib/ai-agent/arabic";

// utils
import { timeZone } from "@/utils/date";

// the most consultants a name filter matches
const NAME_MATCH_LIMIT = 50;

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
 * listable platform consultants whose name holds the client's words, matched the way
 * searchConsultants matches a name (the folded letter forms, dots as spaces)
 * @param name the client's words, already folded by nameKey
 */
async function listableCidsByName(name: string): Promise<number[]> {
  const rows = await prisma.$queryRaw<{ cid: number }[]>`
    SELECT c.cid
    FROM "consultants" c
    WHERE c.status = true
      AND c."statusA" = ${ConsultantState.PUBLISHED}::"ConsultantState"
      AND c.approved = ${ApprovalState.APPROVED}::"ApprovalState"
      AND c."centerId" IS NULL
      AND regexp_replace(translate(lower(c."name"), ${`${ARABIC_FOLD_FROM}.`}, ${`${ARABIC_FOLD_TO} `}), ${"\\s+"}, ' ', 'g') LIKE ${`%${name}%`}
    LIMIT ${NAME_MATCH_LIMIT}
  `;
  return rows.map((r) => r.cid);
}

/**
 * the public, published, started and unexpired platform coupons a client can use: platform-wide
 * ones, and those of a listable platform consultant (status on, PUBLISHED, APPROVED, no center).
 * the /coupons page (getCoupons) also lists coupons of hidden consultants, who can't be booked, so
 * those are left out here. platform-wide coupons first, then the consultants' by highest discount
 * and soonest end. a name or category narrows the consultants' coupons; platform-wide ones work
 * with every consultant, so they stay. the relation filter isn't covered by the safe client, so
 * the consultant clause is written here
 * @param limit the most to return
 * @param filters part of a consultant's name, or a category
 * @returns up to limit coupons, and how many match in all
 */
export async function getAgentCoupons(limit: number, filters: AgentCouponFilters = {}) {
  const now = new Date();
  const name = filters.consultantName ? nameKey(filters.consultantName) : "";
  const cids = name ? await listableCidsByName(name) : null;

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
        status: true,
        statusA: ConsultantState.PUBLISHED,
        approved: ApprovalState.APPROVED,
        centerId: null,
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
