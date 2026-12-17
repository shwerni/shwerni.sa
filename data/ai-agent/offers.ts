import "server-only";

// shwerni ai agent: getActiveOffers' reads. getActiveDiscounts (data/discounts.ts) reads every
// discount with status on, whatever its dates, visibility or center, and getCoupons (data/coupon.ts)
// keeps coupons of hidden consultants, so neither is used here

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import {
  ApprovalState,
  ConsultantState,
  CouponState,
  CouponVisibility,
} from "@/lib/generated/prisma/enums";

// utils
import { timeZone } from "@/utils/date";

/**
 * public, published, started and unexpired platform coupons: platform-wide ones, and those of a
 * listable platform consultant (status on, PUBLISHED, APPROVED, no center). the relation filter
 * isn't covered by the safe client, so the consultant clause is written here. newest first
 * @param limit the most to return
 */
export async function getAgentCoupons(limit: number) {
  const now = new Date();
  return prisma.coupon.findMany({
    where: {
      status: CouponState.PUBLISHED,
      visibility: CouponVisibility.PUBLIC,
      centerId: null,
      AND: [
        { OR: [{ starts_at: null }, { starts_at: { lte: now } }] },
        { OR: [{ expires_at: null }, { expires_at: { gte: now } }] },
        {
          OR: [
            { consultantId: null },
            {
              consultant: {
                is: {
                  status: true,
                  statusA: ConsultantState.PUBLISHED,
                  approved: ApprovalState.APPROVED,
                  centerId: null,
                },
              },
            },
          ],
        },
      ],
    },
    select: {
      code: true,
      discount: true,
      expires_at: true,
      consultantId: true,
      consultant: { select: { name: true } },
    },
    orderBy: { created_at: "desc" },
    take: limit,
  });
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
