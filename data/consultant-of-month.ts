import "server-only";

// React & Next
import { cacheLife, cacheTag } from "next/cache";

// prisma db
import prisma from "@/lib/database/db";

// utils
import { parseConsultantOfMonth } from "@/utils/consultant-of-month";

// constants
import {
  CONSULTANT_OF_MONTH_KEY,
  CONSULTANT_OF_MONTH_TAG,
  MARKETING_SETTINGS_CATEGORY,
} from "@/constants/marketing";
import { consultantPricingTag } from "@/constants/pricing";

// the cached read: the setting row, then the chosen consultants who are published, approved
// platform consultants (a center consultant, a hidden or an unapproved one is left out). tagged
// with "consultant-of-month" (the setting) and "consultant:{cid}" for each chosen one (hiding or
// editing him refreshes it). a database error throws out of here, so it is never cached
const loadConsultantsOfMonth = async (): Promise<number[]> => {
  "use cache";
  cacheTag(CONSULTANT_OF_MONTH_TAG);
  cacheLife("days");

  const row = await prisma.setting.findUnique({
    where: {
      category_subKey: {
        category: MARKETING_SETTINGS_CATEGORY,
        subKey: CONSULTANT_OF_MONTH_KEY,
      },
    },
    select: { value: true },
  });

  const { cids, issue } = parseConsultantOfMonth(row?.value);
  if (issue) console.error(`[consultant-of-month] ${issue}`);
  if (cids.length === 0) return [];

  cacheTag(...cids.map(consultantPricingTag));
  const shown = await prisma.consultant.findMany({
    where: {
      cid: { in: cids },
      centerId: null,
      status: true,
      statusA: "PUBLISHED",
      approved: "APPROVED",
    },
    select: { cid: true },
  });
  const ok = new Set(shown.map((c) => c.cid));
  return cids.filter((cid) => ok.has(cid));
};

/**
 * the consultants of the month's ids (empty for none), in the chosen order. cached (tags
 * "consultant-of-month" and "consultant:{cid}" for each), so a warm read makes no query; a
 * database error answers none without caching
 */
export async function getConsultantOfMonthCids(): Promise<number[]> {
  try {
    return await loadConsultantsOfMonth();
  } catch (err) {
    console.error("[consultant-of-month] read failed, showing none", err);
    return [];
  }
}
