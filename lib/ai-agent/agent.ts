import "server-only";

// shwerni ai agent: one chat turn. the safety pre-check runs first (safety-check.ts): a flagged
// message gets the fixed safety reply (safety-response.ts) and the agent doesn't run. otherwise
// openai through the ai sdk (OPENAI_API_KEY), the tools, at most MAX_TOOL_STEPS steps; the last
// step runs with toolChoice "none", so every request ends with text, and a step that shows the
// crisis card ends the run. the reply streams back as ui message parts (text and tool parts)

// packages
import { openai } from "@ai-sdk/openai";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
} from "ai";

// constants
import {
  AI_AGENT_MODEL,
  AI_AGENT_TEMPERATURE,
  MAX_OUTPUT_TOKENS,
  MAX_TOOL_STEPS,
  SAFETY_CHECK_CONTEXT_MESSAGES,
} from "@/constants/ai-agent/limits";

// lib
import { buildInstructions } from "@/lib/ai-agent/prompt";
import { checkSafety } from "@/lib/ai-agent/safety-check";
import { safetyResponse } from "@/lib/ai-agent/safety-response";

// types
import type { AgentMode } from "@/lib/ai-agent/schemas";
import type { AgentTools } from "@/lib/ai-agent/tools";
import type { AgentUIMessage } from "@/types/ai-agent";

/**
 * per-step settings: the last allowed step (stepNumber counts from 0) can't call tools, so the run
 * ends with text. tools stay declared there, because the conversation has tool calls in it
 * @param options the step about to run
 */
export const prepareAgentStep = ({ stepNumber }: { stepNumber: number }) =>
  stepNumber >= MAX_TOOL_STEPS - 1 ? { toolChoice: "none" as const } : {};

/**
 * stop after a step that showed the crisis card: the card carries the fixed safety message, so no
 * further step writes text (the model used to write the line again after the tool result)
 */
export const stopAfterCrisisCard = ({ steps }: { steps: { toolCalls: { toolName: string; input: unknown }[] }[] }) =>
  steps
    .at(-1)
    ?.toolCalls.some((c) => c.toolName === "showSafety" && (c.input as { kind?: string } | undefined)?.kind === "crisis") ??
  false;

// the client's latest message and the ones before it, for the safety pre-check (oldest first)
export const clientTexts = (messages: AgentUIMessage[]): string[] =>
  messages
    .filter((m) => m.role === "user")
    .slice(-(SAFETY_CHECK_CONTEXT_MESSAGES + 1))
    .map((m) =>
      m.parts
        .map((p) => (p.type === "text" ? p.text : ""))
        .join(" ")
        .trim(),
    );

/**
 * one chat turn, as the chat route runs it: the safety pre-check first; a flagged message gets
 * the fixed safety reply and the agent doesn't run. otherwise (or when the check fails) the agent
 * @param messages the conversation (sanitizeAgentMessages), ending with the client's message
 * @param tools the request's tools, its mode's only (toolsForMode)
 * @param abortSignal the request's signal
 * @param mode the request's mode, from the session (lib/ai-agent/client.ts)
 */
export async function agentTurn(
  messages: AgentUIMessage[],
  tools: AgentTools,
  abortSignal: AbortSignal,
  mode: AgentMode,
): Promise<Response> {
  const { level } = await checkSafety(clientTexts(messages), abortSignal);
  if (level !== "none") return safetyResponse(level);
  return agentResponse(messages, tools, abortSignal, mode);
}

/**
 * stream the agent's reply to a sanitized conversation
 * @param messages the conversation (sanitizeAgentMessages), ending with the client's message
 * @param tools the request's tools, its mode's only (toolsForMode)
 * @param abortSignal the request's signal: the client's stop button ends the run
 * @param mode the request's mode: its instructions (prompt.ts)
 */
export async function agentResponse(
  messages: AgentUIMessage[],
  tools: AgentTools,
  abortSignal: AbortSignal,
  mode: AgentMode,
): Promise<Response> {
  const modelMessages = await convertToModelMessages(messages, {
    tools,
    ignoreIncompleteToolCalls: true,
  });

  const result = streamText({
    model: openai(AI_AGENT_MODEL),
    instructions: buildInstructions(mode),
    messages: modelMessages,
    tools,
    stopWhen: [isStepCount(MAX_TOOL_STEPS), stopAfterCrisisCard],
    prepareStep: prepareAgentStep,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    temperature: AI_AGENT_TEMPERATURE,
    abortSignal,
    onError: ({ error }) => {
      console.error("[ai-agent]", error);
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream<AgentTools, AgentUIMessage>({
      stream: result.stream,
      tools,
      // the client shows its own copy; no error details leave the server
      onError: () => "server_error",
    }),
  });
}
