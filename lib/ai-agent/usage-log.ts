import "server-only";

// shwerni ai agent: one usage row per request (the chat, confirm and change endpoints), from the
// request's meter, once the reply ended and the agent's run settled (its tokens are in; at most
// SETTLE_WAIT_MS after the end). never message text. a failed write is logged and never reaches the
// client; on vercel the function stays up for it (after)

// React & Next
import { after } from "next/server";

// prisma data
import { insertUsage } from "@/data/ai-agent/usage";

// prisma types
import { AiAgentOutcome, AiAgentUsageMode, type AiAgentEndpoint } from "@/lib/generated/prisma/enums";

// constants
import { LIMITER_UNAVAILABLE } from "@/constants/ai-agent/copy";

// lib
import { costOf, endMeter, errorLineOf, ipHashOf, newTurnMeter, type TurnMeter } from "@/lib/ai-agent/usage";

// types
import type { AgentClient } from "@/lib/ai-agent/client";
import type { AgentMode } from "@/lib/ai-agent/schemas";

// how long the row waits for the agent's tokens after the reply ended
const SETTLE_WAIT_MS = 3000;

const USAGE_MODE: Record<AgentMode, AiAgentUsageMode> = {
  guest: AiAgentUsageMode.GUEST,
  client: AiAgentUsageMode.CLIENT,
  consultant: AiAgentUsageMode.CONSULTANT,
  other: AiAgentUsageMode.OTHER,
};

export type UsageContext = {
  endpoint: AiAgentEndpoint;
  client: Pick<AgentClient, "mode" | "userId" | "guestKey">;
  ipHash: string | null;
  conversationId?: string | null;
};

export type UsageOutcome = { outcome: AiAgentOutcome; limitType?: string | null; errorCode?: string | null };

/**
 * a model turn's outcome from its meter: the safety reply, a failure (the fixed reply), the client
 * leaving (ok, "aborted"), or ok
 * @param meter the request's meter
 */
export function turnOutcome(meter: TurnMeter): UsageOutcome {
  // the fixed safety reply; an abuse card already shown in the chat is the agent's reply instead
  if (meter.safety.level && meter.safety.level !== "none" && !meter.safety.repeated) return { outcome: AiAgentOutcome.SAFETY };
  if (meter.errorCode) return { outcome: AiAgentOutcome.ERROR, errorCode: meter.errorCode };
  if (meter.aborted) return { outcome: AiAgentOutcome.OK, errorCode: "aborted" };
  return { outcome: AiAgentOutcome.OK };
}

/**
 * a confirm's or a change's outcome: ok; a limit (its type); a server failure or a money limit's
 * counter that couldn't answer (ERROR); any other reason is a refusal (slot taken, price changed,
 * expired, changed …), the reason in errorCode
 * @param result the endpoint's answer
 * @param limits the reasons that are limits, with their limitType
 */
export function endpointOutcome(
  result: { ok: true } | { ok: false; reason: string },
  limits: Record<string, string>,
): UsageOutcome {
  if (result.ok) return { outcome: AiAgentOutcome.OK };
  if (limits[result.reason]) return { outcome: AiAgentOutcome.LIMIT, limitType: limits[result.reason], errorCode: result.reason };
  // a failure of ours, never the client's: a server error, or a money limit's counter that couldn't
  // answer (a health problem in the monitor, not a limit)
  if (result.reason === "server_error" || result.reason === LIMITER_UNAVAILABLE)
    return { outcome: AiAgentOutcome.ERROR, errorCode: result.reason };
  return { outcome: AiAgentOutcome.REFUSED, errorCode: result.reason };
}

/**
 * a confirm's or a change's row (no model call: no tokens)
 * @param endpoint the endpoint
 * @param client the request's client
 * @param startedAt when the request started (ms)
 * @param result the endpoint's answer
 * @param limits the reasons that are limits, with their limitType
 */
export function logEndpointUsage(
  endpoint: AiAgentEndpoint,
  client: Pick<AgentClient, "mode" | "userId" | "guestKey" | "ip">,
  startedAt: number,
  result: { ok: true } | { ok: false; reason: string },
  limits: Record<string, string>,
): Promise<void> {
  const meter = newTurnMeter();
  meter.startedAt = startedAt;
  meter.settle();
  endMeter(meter, false);
  return logUsage(meter, { endpoint, client, ipHash: ipHashOf(client.ip) }, () => endpointOutcome(result, limits));
}

/**
 * the request's row, built from the meter
 * @param meter the request's meter
 * @param context the endpoint and who asked
 * @param result the outcome
 */
export function usageRowOf(meter: TurnMeter, context: UsageContext, result: UsageOutcome) {
  const { usd, sar } = costOf(meter);
  return {
    endpoint: context.endpoint,
    mode: USAGE_MODE[context.client.mode],
    userId: context.client.userId,
    guestKey: context.client.userId ? null : context.client.guestKey,
    ipHash: context.ipHash,
    conversationId: context.conversationId ?? null,
    agentModel: meter.agent.model,
    inputTokens: meter.agent.input,
    cachedTokens: meter.agent.cached,
    outputTokens: meter.agent.output,
    safetyModel: meter.safety.model,
    safetyInputTokens: meter.safety.input,
    safetyCachedTokens: meter.safety.cached,
    safetyOutputTokens: meter.safety.output,
    costUsd: usd,
    costSar: sar,
    firstTokenMs: meter.firstVisibleMs,
    totalMs: meter.totalMs ?? Date.now() - meter.startedAt,
    steps: meter.steps,
    tools: meter.tools,
    outcome: result.outcome,
    errorCode: result.errorCode ?? null,
    safetyLevel: meter.safety.level,
    safetyTimedOut: meter.safety.timedOut,
    safetyRetried: meter.safety.retried,
    safetyFallback: meter.safety.fallback,
    limitType: result.limitType ?? null,
  };
}

/**
 * write the request's row once its reply ended (and the agent's run settled, or SETTLE_WAIT_MS
 * passed). never throws
 * @param meter the request's meter
 * @param context the endpoint and who asked
 * @param decide the outcome, read when the row is written
 */
export function logUsage(meter: TurnMeter, context: UsageContext, decide: () => UsageOutcome): Promise<void> {
  const write = (async () => {
    await meter.ended;
    await Promise.race([meter.settled, new Promise((resolve) => setTimeout(resolve, SETTLE_WAIT_MS))]);
    await insertUsage(usageRowOf(meter, context, decide()));
  })().catch((error) => console.error(`[ai-agent] usage log: ${errorLineOf(error)}`));

  // keep a serverless function up until the row is written (outside a request, e.g. a test: no-op)
  try {
    after(write);
  } catch {
    // not in a request scope
  }
  return write;
}
