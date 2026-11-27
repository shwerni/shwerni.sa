import "server-only";

// prisma db
import { prismaAll } from "@/lib/database/db";

// the consultant fields GET /api/mobile/pricing needs (unfiltered: center consultants too, as booking)
const pricingSelect = {
  cid: true,
  cost30: true,
  cost45: true,
  cost60: true,
  costs: true,
  durations: true,
  packagesDisabled: true,
} as const;

/**
 * a consultant's pricing row by id, null when there's none
 * @param cid the consultant
 */
export const getConsultantPricingRow = (cid: number) =>
  prismaAll.consultant.findUnique({ where: { cid }, select: pricingSelect });

/**
 * the signed-in owner's own pricing row (his consultant profile), null when he has none
 * @param userId the session's user id
 */
export const getOwnerPricingRow = (userId: string) =>
  prismaAll.consultant.findUnique({ where: { userId }, select: pricingSelect });
