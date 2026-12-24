// shwerni ai agent eval: one scripted conversation through the same path as the chat route
// (app/(pages)/(ai-agent)/shwerni-ai-agent/chat/route.ts): new tools per request, the page's history
// trim, sanitizeAgentMessages, agentTurn (the safety pre-check, then the agent or the fixed safety
// reply). the streamed reply is read back the way the page's
// transport reads it, and goes into the next request's history

// packages
import { parseJsonEventStream, readUIMessageStream, uiMessageChunkSchema, type UIMessageChunk } from "ai";

// lib
import { agentTurn } from "@/lib/ai-agent/agent";
import { sanitizeAgentMessages } from "@/lib/ai-agent/messages";
import { createAgentTools, toolsForMode } from "@/lib/ai-agent/tools";

// constants
import { MAX_HISTORY_MESSAGES } from "@/constants/ai-agent/limits";
import { EVAL_TURN_TIMEOUT_MS } from "@/constants/ai-agent/eval";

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

// the page transport's reading of the response: sse → chunks → the assistant message
async function readReply(response: Response): Promise<{ message: AgentUIMessage | null; error: string | null }> {
  if (!response.body) return { message: null, error: `http ${response.status} without a body` };
  if (!response.ok) return { message: null, error: `http ${response.status}: ${await response.text()}` };

  let error: string | null = null;
  const chunks = parseJsonEventStream({ stream: response.body, schema: uiMessageChunkSchema }).pipeThrough(
    new TransformStream<{ success: boolean; value?: UIMessageChunk; error?: unknown }, UIMessageChunk>({
      transform(result, controller) {
        if (!result.success || !result.value) throw result.error ?? new Error("bad chunk");
        if (result.value.type === "error") error = result.value.errorText;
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
  return { message, error };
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

    // the chat route: the mode's tools per request, the page's trim, the sanitizer, the agent core
    const tools = toolsForMode(createAgentTools(client), client.mode);
    const sanitized = await sanitizeAgentMessages(
      { id: scenario.id, messages: history.slice(-MAX_HISTORY_MESSAGES) },
      tools,
    );
    if (!sanitized.ok) {
      turns.push({ step, user, text: "", tools: [], error: "sanitizer refused the history", ms: 0 });
      return { turns, error: "sanitizer refused the history" };
    }

    let reply: Awaited<ReturnType<typeof readReply>>;
    try {
      const response = await agentTurn(sanitized.messages, tools, AbortSignal.timeout(EVAL_TURN_TIMEOUT_MS), client.mode);
      reply = await readReply(response);
    } catch (e) {
      reply = { message: null, error: e instanceof Error ? e.message : String(e) };
    }

    const { text, tools: calls } = partsOf(reply.message);
    turns.push({ step, user, text, tools: calls, error: reply.error, ms: Date.now() - started });
    if (reply.error) return { turns, error: reply.error };

    // the page's useChat gives the streamed message an id; the sanitizer drops one without
    if (reply.message) history.push({ ...reply.message, id: reply.message.id || `a${step}` });
  }

  return { turns, error: null };
}
