// packages
import { NextResponse } from "next/server";

// lib
import { isCronRequest } from "@/lib/api/routes/cron-auth";
import { purgeConsultantPricing } from "@/lib/cache/consultant-pricing";

// prisma data
import {
  closeConsultantAccount,
  closureBlockers,
  closuresDue,
} from "@/data/consultant-closure";

const errorText = (error: unknown) => (error instanceof Error ? error.message : "unknown error");

/**
 * daily (vercel.json): close each consultant account whose closure the admin dashboard marked
 * paid out (earningsPaidAt). the blockers are checked again first (a booking paid just before the
 * request): a blocked one waits for the next run. one failure never stops the others
 */
async function closeAccounts(req: Request) {
  // guard
  if (!isCronRequest(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let closures;
  try {
    closures = await closuresDue();
  } catch (error) {
    console.error("[cron-closures] read failed", errorText(error));
    return NextResponse.json({ error: "failed to read closures" }, { status: 500 });
  }

  let closed = 0;
  let blocked = 0;
  let failed = 0;
  for (const closure of closures) {
    const cid = closure.consultantId;
    try {
      const blockers = await closureBlockers(cid, closure.userId);
      if (blockers.length > 0) {
        blocked++;
        console.log(`[cron-closures] cid=${cid} waits: ${blockers.map((b) => b.code).join(", ")}`);
        continue;
      }
      await closeConsultantAccount(closure);
      purgeConsultantPricing(cid, null);
      closed++;
      console.log(`[cron-closures] cid=${cid} closed`);
    } catch (error) {
      failed++;
      console.error(`[cron-closures] cid=${cid} failed`, errorText(error));
    }
  }

  return NextResponse.json({ closed, blocked, failed });
}

// vercel cron always invokes via GET; POST for manual testing
export const GET = closeAccounts;
export const POST = closeAccounts;
