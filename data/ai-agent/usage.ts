import "server-only";

// shwerni ai agent: the usage log (one row per agent request, never message text) and the spend
// read from it for the daily budget and the per-user cost cap. the admin dashboard's "Monitor AI"
// page reads the same table

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import type { Prisma } from "@/lib/generated/prisma/client";
import type { AiAgentUsageMode } from "@/lib/generated/prisma/enums";

export type UsageRow = Prisma.AiAgentUsageLogCreateInput;

// whose spend: one account, one guest cookie, one ip (hmac) or one mode (all guests); none is the
// whole agent's
export type SpendScope =
  | { userId: string }
  | { guestKey: string }
  | { ipHash: string }
  | { mode: AiAgentUsageMode }
  | null;

/**
 * one request's row
 * @param row what the request used (lib/ai-agent/usage.ts)
 */
export async function insertUsage(row: UsageRow): Promise<void> {
  await prisma.aiAgentUsageLog.create({ data: row, select: { id: true } });
}

/**
 * the estimated spend in riyals since a time: the whole agent's, or one account's, guest's or ip's
 * @param since riyadh midnight
 * @param scope whose spend, or null for all of it
 */
export async function spendSince(since: Date, scope: SpendScope): Promise<number> {
  const { _sum } = await prisma.aiAgentUsageLog.aggregate({
    where: { createdAt: { gte: since }, ...(scope ?? {}) },
    _sum: { costSar: true },
  });
  return _sum.costSar ?? 0;
}
