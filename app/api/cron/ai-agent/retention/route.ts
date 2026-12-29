// packages
import { NextResponse } from "next/server";

// lib
import { isCronRequest } from "@/lib/api/routes/cron-auth";
import { retentionCutoffs } from "@/lib/ai-agent/retention";

// prisma data
import {
  deleteAgentConversationsBefore,
  deleteAgentDraftsBefore,
  deleteAgentPendingChangesBefore,
  deleteAgentUsageLogsBefore,
  deleteDayOverridesBefore,
  deleteGuestConsentsBefore,
  deleteResolvedFlagsBefore,
  type RetentionResult,
} from "@/data/ai-agent/retention";

// an error's kind and code only: a prisma error's message can carry the query's values
const errorCode = (error: unknown): string => {
  if (!(error instanceof Error)) return "unknown";
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? `${error.name} ${code}` : error.name;
};

/**
 * daily (vercel.json, 03:00 riyadh): the ai agent's retention. deletes an account's saved chats 90
 * days after their last message and a guest's after 30 (their messages with them), guests' consents
 * 30 days after they were given, usage log rows and booking drafts after 90 days,
 * pending changes after 7 days (not the logged ones), the admins' flags 90 days after they were
 * resolved (never an open one) and consultants' date times for past riyadh days. never the change
 * log or the chat access log. logs counts only; one table failing never stops the others
 */
async function runRetention(req: Request) {
  // guard
  if (!isCronRequest(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const cutoffs = retentionCutoffs(new Date());
  const jobs: [string, () => Promise<RetentionResult>][] = [
    ["conversations", () => deleteAgentConversationsBefore(cutoffs.conversations, false)],
    ["guestConversations", () => deleteAgentConversationsBefore(cutoffs.guestConversations, true)],
    ["guestConsents", () => deleteGuestConsentsBefore(cutoffs.guestConsents)],
    ["usageLogs", () => deleteAgentUsageLogsBefore(cutoffs.usageLogs)],
    ["drafts", () => deleteAgentDraftsBefore(cutoffs.drafts)],
    ["pendingChanges", () => deleteAgentPendingChangesBefore(cutoffs.pendingChanges)],
    ["resolvedFlags", () => deleteResolvedFlagsBefore(cutoffs.resolvedFlags)],
    ["dayOverrides", () => deleteDayOverridesBefore(cutoffs.dayOverridesBefore)],
  ];

  const results: Record<string, RetentionResult | { error: string }> = {};
  for (const [name, job] of jobs) {
    try {
      const result = await job();
      results[name] = result;
      console.log(`[cron-ai-agent-retention] ${name} deleted=${result.deleted}${result.more ? " more" : ""}`);
    } catch (error) {
      const code = errorCode(error);
      results[name] = { error: code };
      console.error(`[cron-ai-agent-retention] ${name} failed: ${code}`);
    }
  }

  return NextResponse.json(results);
}

// vercel cron always invokes via GET; POST for manual testing
export const GET = runRetention;
export const POST = runRetention;
