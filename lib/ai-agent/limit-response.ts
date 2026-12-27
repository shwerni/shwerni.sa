import "server-only";

// shwerni ai agent: the fixed reply when a client is over the daily message cap (the chat route:
// AI_AGENT_GUEST_MESSAGES_DAY, AI_AGENT_GUEST_IP_MESSAGES_DAY, AI_AGENT_USER_MESSAGES_DAY). no
// model runs: one fixed line, then the customer service card, as the same getSupport tool part
// the agent's own tool produces (every mode has getSupport, so the next request's sanitizer keeps it)

// packages
import { randomUUID } from "node:crypto";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";

// constants
import { MESSAGE_LIMIT_LINE, SUPPORT_LABEL, SUPPORT_WHATSAPP } from "@/constants/ai-agent/copy";

// types
import type { AgentUIMessage } from "@/types/ai-agent";

/**
 * the daily cap's reply, as the chat endpoint's response
 */
export function limitResponse(): Response {
  return createUIMessageStreamResponse({ stream: limitStream() });
}

/**
 * the daily cap's reply, as a ui message stream
 */
export function limitStream() {
  return createUIMessageStream<AgentUIMessage>({
    execute: ({ writer }) => {
      writer.write({ type: "start" });
      writer.write({ type: "start-step" });

      const id = randomUUID();
      writer.write({ type: "text-start", id });
      writer.write({ type: "text-delta", id, delta: MESSAGE_LIMIT_LINE });
      writer.write({ type: "text-end", id });

      const supportId = `support-${randomUUID()}`;
      writer.write({ type: "tool-input-available", toolCallId: supportId, toolName: "getSupport", input: { reason: "other" } });
      writer.write({
        type: "tool-output-available",
        toolCallId: supportId,
        output: { url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" },
      });

      writer.write({ type: "finish-step" });
      writer.write({ type: "finish" });
    },
  });
}
