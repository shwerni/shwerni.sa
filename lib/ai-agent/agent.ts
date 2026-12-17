import "server-only";

// shwerni ai agent: one chat turn. openai through the ai sdk (OPENAI_API_KEY), the read-only
// tools, at most MAX_TOOL_STEPS steps; the last step runs with toolChoice "none", so every
// request ends with text. the reply streams back as ui message parts (text and tool parts)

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
} from "@/constants/ai-agent/limits";

// lib
import { buildInstructions } from "@/lib/ai-agent/prompt";

// types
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
 * stream the agent's reply to a sanitized conversation
 * @param messages the conversation (sanitizeAgentMessages), ending with the client's message
 * @param tools the request's tools (createAgentTools)
 * @param abortSignal the request's signal: the client's stop button ends the run
 */
export async function agentResponse(
  messages: AgentUIMessage[],
  tools: AgentTools,
  abortSignal: AbortSignal,
): Promise<Response> {
  const modelMessages = await convertToModelMessages(messages, {
    tools,
    ignoreIncompleteToolCalls: true,
  });

  const result = streamText({
    model: openai(AI_AGENT_MODEL),
    instructions: buildInstructions(),
    messages: modelMessages,
    tools,
    stopWhen: isStepCount(MAX_TOOL_STEPS),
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
