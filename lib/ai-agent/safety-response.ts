import "server-only";

// shwerni ai agent: the fixed safety reply, streamed instead of the agent when the pre-check
// (safety-check.ts) flags the latest client message. no model writes it: the parts are the same
// tool parts the agent's tools produce, so the page renders the same cards and the next request's
// sanitizer accepts them as history
// - crisis and harm_others: the safety card (kind crisis: the fixed line, 911 and 937)
// - abuse: one fixed empathy line, the safety card (kind abuse: the 1919 line), then the service
//   card for an individual consultation (the consultants page). never reconciliation

// packages
import { randomUUID } from "node:crypto";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";

// constants
import { ABUSE_EMPATHY_LINE, safetyCard } from "@/constants/ai-agent/safety";
import { getAvailableServices } from "@/constants/ai-agent/services";

// types
import type { SafetyLevel } from "@/lib/ai-agent/safety-check";
import type { AgentUIMessage } from "@/types/ai-agent";

/**
 * the fixed reply for a flagged message, as the chat endpoint's response
 * @param level the pre-check's level (never "none")
 */
export async function safetyResponse(level: Exclude<SafetyLevel, "none">): Promise<Response> {
  return createUIMessageStreamResponse({ stream: await safetyStream(level) });
}

/**
 * the fixed reply for a flagged message, as a ui message stream
 * @param level the pre-check's level (never "none")
 */
export async function safetyStream(level: Exclude<SafetyLevel, "none">) {
  const kind = level === "abuse" ? "abuse" : "crisis";
  const services = kind === "abuse" ? await getAvailableServices(["consultants"]) : [];

  return createUIMessageStream<AgentUIMessage>({
    execute: ({ writer }) => {
      writer.write({ type: "start" });
      writer.write({ type: "start-step" });

      if (kind === "abuse") {
        const id = randomUUID();
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: ABUSE_EMPATHY_LINE });
        writer.write({ type: "text-end", id });
      }

      const safetyId = `safety-${randomUUID()}`;
      writer.write({ type: "tool-input-available", toolCallId: safetyId, toolName: "showSafety", input: { kind } });
      writer.write({ type: "tool-output-available", toolCallId: safetyId, output: safetyCard(kind) });

      if (services.length > 0) {
        const servicesId = `services-${randomUUID()}`;
        writer.write({ type: "tool-input-available", toolCallId: servicesId, toolName: "getServices", input: { keys: ["consultants"] } });
        writer.write({ type: "tool-output-available", toolCallId: servicesId, output: { services } });
      }

      writer.write({ type: "finish-step" });
      writer.write({ type: "finish" });
    },
  });
}
