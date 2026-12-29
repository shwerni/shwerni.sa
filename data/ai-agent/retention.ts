import "server-only";

// lib
import prisma from "@/lib/database/db";

// prisma types
import { AiAgentMode } from "@/lib/generated/prisma/enums";

// constants
import { AI_AGENT_RETENTION_BATCH, AI_AGENT_RETENTION_MAX_BATCHES } from "@/constants/ai-agent/limits";

// the retention cron's deletes (app/api/cron/ai-agent/retention). each runs in batches: the ids
// first, then one delete by those ids (postgres has no DELETE … LIMIT), so no statement holds a
// table for long. a run stops after AI_AGENT_RETENTION_MAX_BATCHES batches and the next run goes
// on. never the change log or the chat access log (audit records)

// how many rows went, and whether rows are left for the next run
export type RetentionResult = { deleted: number; more: boolean };

type Id = { id: string };

/**
 * delete rows batch by batch until a batch comes back short
 * @param next the next batch's ids (the oldest first)
 * @param remove deletes those ids
 * @param size rows per batch
 */
async function inBatches(
  next: (take: number) => Promise<Id[]>,
  remove: (ids: string[]) => Promise<{ count: number }>,
  size: number = AI_AGENT_RETENTION_BATCH,
): Promise<RetentionResult> {
  let deleted = 0;
  for (let batch = 0; batch < AI_AGENT_RETENTION_MAX_BATCHES; batch++) {
    const rows = await next(size);
    if (rows.length > 0) deleted += (await remove(rows.map((row) => row.id))).count;
    if (rows.length < size) return { deleted, more: false };
  }
  return { deleted, more: true };
}

/**
 * saved chats whose last message is before the cutoff, a guest's or an account's (each has its
 * own cutoff); their messages go with them (cascade)
 * @param before the cutoff (updatedAt)
 * @param guests true: the guests' chats (GUEST) only; false: the accounts' (CLIENT, CONSULTANT) only
 */
export function deleteAgentConversationsBefore(before: Date, guests: boolean): Promise<RetentionResult> {
  const mode = guests ? AiAgentMode.GUEST : { in: [AiAgentMode.CLIENT, AiAgentMode.CONSULTANT] };
  // a smaller batch: each chat takes its messages with it
  return inBatches(
    (take) =>
      prisma.aiAgentConversation.findMany({
        where: { mode, updatedAt: { lt: before } },
        orderBy: { updatedAt: "asc" },
        take,
        select: { id: true },
      }),
    (ids) => prisma.aiAgentConversation.deleteMany({ where: { id: { in: ids }, mode, updatedAt: { lt: before } } }),
    Math.max(1, Math.floor(AI_AGENT_RETENTION_BATCH / 5)),
  );
}

/**
 * guests' consents given before the cutoff (the guest cookie has expired by then); an account's
 * consent is never deleted here (it goes with the account)
 * @param before the cutoff (acceptedAt)
 */
export function deleteGuestConsentsBefore(before: Date): Promise<RetentionResult> {
  return inBatches(
    (take) =>
      prisma.aiAgentConsent.findMany({
        where: { guestKey: { not: null }, userId: null, acceptedAt: { lt: before } },
        orderBy: { acceptedAt: "asc" },
        take,
        select: { id: true },
      }),
    (ids) => prisma.aiAgentConsent.deleteMany({ where: { id: { in: ids }, userId: null } }),
  );
}

/**
 * usage log rows created before the cutoff
 * @param before the cutoff (createdAt)
 */
export function deleteAgentUsageLogsBefore(before: Date): Promise<RetentionResult> {
  return inBatches(
    (take) =>
      prisma.aiAgentUsageLog.findMany({
        where: { createdAt: { lt: before } },
        orderBy: { createdAt: "asc" },
        take,
        select: { id: true },
      }),
    (ids) => prisma.aiAgentUsageLog.deleteMany({ where: { id: { in: ids } } }),
  );
}

/**
 * booking drafts created before the cutoff, in any state (the order itself is never touched)
 * @param before the cutoff (createdAt)
 */
export function deleteAgentDraftsBefore(before: Date): Promise<RetentionResult> {
  return inBatches(
    (take) =>
      prisma.aiAgentBookingDraft.findMany({
        where: { createdAt: { lt: before } },
        orderBy: { createdAt: "asc" },
        take,
        select: { id: true },
      }),
    (ids) => prisma.aiAgentBookingDraft.deleteMany({ where: { id: { in: ids } } }),
  );
}

/**
 * pending changes created before the cutoff that no change log row points at (an applied change and
 * one that stopped part way are logged: the admin's monitor reads their state). the logged ones are
 * skipped, so the scan moves on by id instead of reading the same rows again
 * @param before the cutoff (createdAt)
 */
export async function deleteAgentPendingChangesBefore(before: Date): Promise<RetentionResult> {
  let deleted = 0;
  let after: string | null = null;
  for (let batch = 0; batch < AI_AGENT_RETENTION_MAX_BATCHES; batch++) {
    const rows: Id[] = await prisma.aiAgentPendingChange.findMany({
      where: { createdAt: { lt: before }, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: "asc" },
      take: AI_AGENT_RETENTION_BATCH,
      select: { id: true },
    });
    if (rows.length === 0) return { deleted, more: false };
    after = rows[rows.length - 1].id;

    const ids = rows.map((row) => row.id);
    const logged = await prisma.aiAgentChangeLog.findMany({
      where: { changeId: { in: ids } },
      select: { changeId: true },
    });
    const keep = new Set(logged.map((log) => log.changeId));
    const gone = ids.filter((id) => !keep.has(id));
    if (gone.length > 0) deleted += (await prisma.aiAgentPendingChange.deleteMany({ where: { id: { in: gone } } })).count;

    if (rows.length < AI_AGENT_RETENTION_BATCH) return { deleted, more: false };
  }
  return { deleted, more: true };
}

/**
 * the admins' "flag for improvement" rows resolved before the cutoff; an open flag (resolvedAt
 * null) is never matched
 * @param before the cutoff (resolvedAt)
 */
export function deleteResolvedFlagsBefore(before: Date): Promise<RetentionResult> {
  return inBatches(
    (take) =>
      prisma.aiAgentFlag.findMany({
        where: { resolvedAt: { lt: before } },
        orderBy: { resolvedAt: "asc" },
        take,
        select: { id: true },
      }),
    (ids) => prisma.aiAgentFlag.deleteMany({ where: { id: { in: ids }, resolvedAt: { lt: before } } }),
  );
}

/**
 * consultants' own date times dated before a riyadh day ("yyyy-MM-dd" sorts as text)
 * @param day the first day kept (riyadh today)
 */
export function deleteDayOverridesBefore(day: string): Promise<RetentionResult> {
  return inBatches(
    (take) =>
      prisma.consultantDayOverride.findMany({
        where: { date: { lt: day } },
        orderBy: { date: "asc" },
        take,
        select: { id: true },
      }),
    (ids) => prisma.consultantDayOverride.deleteMany({ where: { id: { in: ids } } }),
  );
}
