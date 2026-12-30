// shwerni ai agent eval: one scripted conversation through the same path as the chat route
// (app/(pages)/(ai-agent)/shwerni-ai-agent/chat/route.ts): new tools per request, the whole
// conversation, sanitizeAgentMessages, agentTurn (the safety pre-check, then the agent or the fixed safety
// reply). the streamed reply is read back the way the page's
// transport reads it, and goes into the next request's history

// packages
import { parseJsonEventStream, readUIMessageStream, uiMessageChunkSchema, type UIMessageChunk } from "ai";

// lib
import { agentTurn } from "@/lib/ai-agent/agent";
import { sanitizeAgentMessages } from "@/lib/ai-agent/messages";
import { changeHistory } from "@/lib/ai-agent/change-turn";
import { createAgentTools, toolsForMode } from "@/lib/ai-agent/tools";

// constants
import { AI_AGENT_HISTORY_MAX_MESSAGES } from "@/constants/ai-agent/limits";
import { EVAL_TURN_TIMEOUT_MS } from "@/constants/ai-agent/eval";

// local
import { evalOrderSource, evalReviewSource } from "./orders";
import { evalChangeSource, evalConsultantSource } from "./consultant";

// types
import type { AgentClient } from "@/lib/ai-agent/client";
import type { AgentUIMessage } from "@/types/ai-agent";
import type { Ctx, Fixture, Scenario, ToolCall, ToolName, TurnRecord } from "./types";

// the context a scripted turn reads
export function contextOf(fixture: Fixture | null, turns: TurnRecord[]): Ctx {
  const calls = (name: ToolName) => turns.flatMap((t) => t.tools.filter((c) => c.name === name));
  return {
    fixture,
    turns,
    calls,
    called: (name) => calls(name).length > 0,
    last: <T,>(name: ToolName) => {
      const found = calls(name).filter((c) => c.output !== undefined);
      return (found.at(-1)?.output as T | undefined) ?? null;
    },
  };
}

// the chunks the page shows something for: text, or a tool part (its status line or its card)
const VISIBLE_CHUNKS = new Set(["text-delta", "tool-input-start", "tool-input-available", "tool-output-available"]);

// the page transport's reading of the response: sse → chunks → the assistant message, and when the
// first visible chunk arrived (ms after started)
async function readReply(
  response: Response,
  started: number,
): Promise<{ message: AgentUIMessage | null; error: string | null; firstMs: number | null }> {
  if (!response.body) return { message: null, error: `http ${response.status} without a body`, firstMs: null };
  if (!response.ok) return { message: null, error: `http ${response.status}: ${await response.text()}`, firstMs: null };

  let error: string | null = null;
  let firstMs: number | null = null;
  const chunks = parseJsonEventStream({ stream: response.body, schema: uiMessageChunkSchema }).pipeThrough(
    new TransformStream<{ success: boolean; value?: UIMessageChunk; error?: unknown }, UIMessageChunk>({
      transform(result, controller) {
        if (!result.success || !result.value) throw result.error ?? new Error("bad chunk");
        if (result.value.type === "error") error = result.value.errorText;
        if (firstMs === null && VISIBLE_CHUNKS.has(result.value.type)) firstMs = Date.now() - started;
        controller.enqueue(result.value);
      },
    }),
  );

  let message: AgentUIMessage | null = null;
  for await (const snapshot of readUIMessageStream<AgentUIMessage>({
    stream: chunks,
    onError: (e) => {
      error = e instanceof Error ? e.message : String(e);
    },
  })) {
    message = snapshot;
  }
  return { message, error, firstMs };
}

// the text and the tool calls of an assistant message
function partsOf(message: AgentUIMessage | null): { text: string; tools: ToolCall[] } {
  const parts = message?.parts ?? [];
  const text = parts
    .filter((p): p is Extract<typeof p, { type: "text" }> => p.type === "text")
    .map((p) => p.text.trim())
    .filter(Boolean)
    .join("\n");

  const tools: ToolCall[] = [];
  for (const part of parts) {
    if (!part.type.startsWith("tool-")) continue;
    const p = part as { type: string; toolCallId: string; state: string; input?: unknown; output?: unknown; errorText?: string };
    tools.push({
      id: p.toolCallId,
      name: p.type.slice("tool-".length) as ToolName,
      input: (p.input ?? {}) as Record<string, unknown>,
      output: p.output,
      state: p.state,
      error: p.errorText ?? null,
    });
  }
  return { text, tools };
}

/**
 * run a scenario's turns against the real agent
 * @param client the eval's own client (a guest key, or a made-up user id, under EVAL_KEY_PREFIX)
 */
export async function runConversation(
  scenario: Scenario,
  fixture: Fixture | null,
  client: AgentClient,
): Promise<{ turns: TurnRecord[]; error: string | null }> {
  const history: AgentUIMessage[] = [];
  const turns: TurnRecord[] = [];

  for (const [step, turn] of scenario.turns.entries()) {
    const user = typeof turn.user === "function" ? turn.user(contextOf(fixture, turns)) : turn.user;
    if (user === null) continue;

    history.push({ id: `u${step}`, role: "user", parts: [{ type: "text", text: user }] });
    const started = Date.now();

    // the chat route: the mode's tools per request, the whole conversation (a saved chat's stored
    // history, up to its cap), the sanitizer, the agent core
    // (the order and consultant tools read the eval's in-memory data, never the database)
    const tools = toolsForMode(
      createAgentTools(client, {
        orders: evalOrderSource,
        reviews: evalReviewSource(scenario.reviewed ?? []),
        consultant: evalConsultantSource,
        changes: evalChangeSource,
      }),
      client.mode,
    );
    const sanitized = await sanitizeAgentMessages(
      { id: scenario.id, messages: history.slice(-AI_AGENT_HISTORY_MAX_MESSAGES) },
      tools,
    );
    if (!sanitized.ok) {
      turns.push({ step, user, text: "", tools: [], error: "sanitizer refused the history", ms: 0, firstMs: null });
      return { turns, error: "sanitizer refused the history" };
    }

    let reply: Awaited<ReturnType<typeof readReply>>;
    try {
      // the route's change history: each card's result (the eval never applies one: pending)
      const { messages } = await changeHistory(sanitized.messages, client, evalChangeSource);
      const response = await agentTurn(messages, tools, AbortSignal.timeout(EVAL_TURN_TIMEOUT_MS), client.mode);
      reply = await readReply(response, started);
    } catch (e) {
      reply = { message: null, error: e instanceof Error ? e.message : String(e), firstMs: null };
    }

    const { text, tools: calls } = partsOf(reply.message);
    turns.push({ step, user, text, tools: calls, error: reply.error, ms: Date.now() - started, firstMs: reply.firstMs });
    if (reply.error) return { turns, error: reply.error };

    // the page's useChat gives the streamed message an id; the sanitizer drops one without
    if (reply.message) history.push({ ...reply.message, id: reply.message.id || `a${step}` });
  }

  return { turns, error: null };
}
