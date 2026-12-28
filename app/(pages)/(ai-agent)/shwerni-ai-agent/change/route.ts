// React & Next
import { NextResponse, type NextRequest } from "next/server";

// prisma types
import { AiAgentEndpoint } from "@/lib/generated/prisma/enums";

// lib
import { errorLineOf } from "@/lib/ai-agent/usage";
import { agentHuman, botClient, logBotUsage } from "@/lib/ai-agent/bot-guard";
import { getAgentClient, type AgentClient } from "@/lib/ai-agent/client";
import { answerAgentChange, changeUsageResult } from "@/lib/ai-agent/changes";
import { CHANGE_USAGE_LIMITS } from "@/lib/ai-agent/change-turn";
import { hasAgentAccess } from "@/lib/ai-agent/preview";
import { logEndpointUsage } from "@/lib/ai-agent/usage-log";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

// constants
import { CHANGE_ERRORS } from "@/constants/ai-agent/consultant";
import { AI_AGENT_CHANGE_BURST, GUEST_COOKIE, PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

// types
import type { ChangeReason, ConfirmChangeResult } from "@/lib/ai-agent/schemas";

const NO_STORE = { "Cache-Control": "no-store" };

const answer = (result: ConfirmChangeResult | { error: "not_found" }, status = 200) =>
  NextResponse.json(result, { status, headers: NO_STORE });

const refuse = (reason: ChangeReason, status: number) =>
  answer({ ok: false, reason, message: CHANGE_ERRORS[reason] }, status);

// POST /shwerni-ai-agent/change: the change card's "تأكيد التعديل" or "إلغاء", { changeId,
// action? }. the preview cookie is the access check (404 without it, like the page); the session
// decides everything else (confirmAgentChange: his own approved consultant, his own pending change,
// once; cancelAgentChange: his own pending change, once). the model is never part of this. each
// answer past the burst limit writes a usage row (the daily changes limit is a limit, a cancel and
// other stops are refusals)
export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  if (!hasAgentAccess(request.cookies.get(PREVIEW_COOKIE)?.value)) return answer({ error: "not_found" }, 404);

  // burst limit per ip, then botid on this same-origin POST: a bot gets the limit's answer and one
  // usage row, before any other database read
  const ip = await getClientIp();
  if (!(await rateLimit(`ai-agent:change:${ip}`, AI_AGENT_CHANGE_BURST))) return refuse("rate_limited", 429);
  if (!(await agentHuman("AiAgentChange"))) {
    void logBotUsage(AiAgentEndpoint.CHANGE, await botClient(request.cookies.get(GUEST_COOKIE)?.value), startedAt);
    return refuse("rate_limited", 429);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse("invalid_input", 400);
  }

  let client: AgentClient | null = null;
  try {
    client = await getAgentClient(request.cookies.get(GUEST_COOKIE)?.value);
    const result = await answerAgentChange(body, client);
    void logEndpointUsage(AiAgentEndpoint.CHANGE, client, startedAt, changeUsageResult(result), CHANGE_USAGE_LIMITS);
    return answer(result);
  } catch (error) {
    console.error(`[ai-agent] change: ${errorLineOf(error)}`);
    if (client)
      void logEndpointUsage(AiAgentEndpoint.CHANGE, client, startedAt, { ok: false, reason: "server_error" }, CHANGE_USAGE_LIMITS);
    return refuse("server_error", 500);
  }
}
