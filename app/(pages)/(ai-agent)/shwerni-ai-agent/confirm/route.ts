// React & Next
import { NextResponse, type NextRequest } from "next/server";

// prisma types
import { AiAgentEndpoint } from "@/lib/generated/prisma/enums";

// lib
import { errorLineOf } from "@/lib/ai-agent/usage";
import { agentHuman, botClient, logBotUsage } from "@/lib/ai-agent/bot-guard";
import { getAgentClient, type AgentClient } from "@/lib/ai-agent/client";
import { confirmAgentBooking } from "@/lib/ai-agent/confirm";
import { hasAgentAccess } from "@/lib/ai-agent/preview";
import { logEndpointUsage } from "@/lib/ai-agent/usage-log";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

// constants
import { CONFIRM_ERRORS } from "@/constants/ai-agent/copy";
import { AI_AGENT_CONFIRM_BURST, GUEST_COOKIE, PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

// types
import type { ConfirmBookingResult } from "@/lib/ai-agent/schemas";

// pay creates the order and the gateway's checkout
export const maxDuration = 30;

const NO_STORE = { "Cache-Control": "no-store" };

const answer = (result: ConfirmBookingResult | { error: "not_found" }, status = 200) =>
  NextResponse.json(result, { status, headers: NO_STORE });

const refuse = (reason: "invalid_input" | "rate_limited" | "server_error", status: number) =>
  answer({ ok: false, reason, message: CONFIRM_ERRORS[reason], alternatives: [] }, status);

// POST /shwerni-ai-agent/confirm: the booking summary card's confirm, { draftId, name?,
// acceptTerms }. the preview cookie is the access check (404 without it, like the page); only a
// signed-in client confirms (confirmAgentBooking: sign_in otherwise). the draft carries the slot
// and the price, the session its owner and the phone. each answer past the burst limit writes a
// usage row (the payment links limit is a limit, other stops are refusals)
export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  if (!hasAgentAccess(request.cookies.get(PREVIEW_COOKIE)?.value)) return answer({ error: "not_found" }, 404);

  // burst limit per ip, then the Pay action's own first check (botid on this same-origin POST): a
  // bot gets the limit's answer and one usage row, before any other database read
  const ip = await getClientIp();
  if (!(await rateLimit(`ai-agent:confirm:${ip}`, AI_AGENT_CONFIRM_BURST))) return refuse("rate_limited", 429);
  if (!(await agentHuman("AiAgentConfirm"))) {
    void logBotUsage(AiAgentEndpoint.CONFIRM, await botClient(request.cookies.get(GUEST_COOKIE)?.value), startedAt);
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
    const result = await confirmAgentBooking(body, client);
    void logEndpointUsage(AiAgentEndpoint.CONFIRM, client, startedAt, result, CONFIRM_LIMITS);
    return answer(result);
  } catch (error) {
    console.error(`[ai-agent] confirm: ${errorLineOf(error)}`);
    if (client) void logEndpointUsage(AiAgentEndpoint.CONFIRM, client, startedAt, { ok: false, reason: "server_error" }, CONFIRM_LIMITS);
    return refuse("server_error", 500);
  }
}

// the confirm's reasons that are limits, as the usage log names them
const CONFIRM_LIMITS: Record<string, string> = { limit: "payment_links" };
