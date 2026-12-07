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

// the cached read: the setting row, then the chosen consultant only if he is a published, approved
// platform consultant (a center consultant, a hidden or an unapproved one is none). tagged with
// "consultant-of-month" (the setting) and "consultant:{cid}" (hiding or editing him refreshes it).
// a database error throws out of here, so it is never cached
const loadConsultantOfMonth = async (): Promise<number | null> => {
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

  const { cid, issue } = parseConsultantOfMonth(row?.value);
  if (issue) console.error(`[consultant-of-month] ${issue}`);
  if (cid === null) return null;

  cacheTag(consultantPricingTag(cid));
  const consultant = await prisma.consultant.findFirst({
    where: {
      cid,
      centerId: null,
      status: true,
      statusA: "PUBLISHED",
      approved: "APPROVED",
    },
    select: { cid: true },
  });
  return consultant?.cid ?? null;
};

/**
 * the consultant of the month's id, or null for none. cached (tags "consultant-of-month" and
 * "consultant:{cid}"), so a warm read makes no query; a database error answers none without caching
 */
export async function getConsultantOfMonthCid(): Promise<number | null> {
  try {
    return await loadConsultantOfMonth();
  } catch (err) {
    console.error("[consultant-of-month] read failed, showing none", err);
    return null;
  }
}
