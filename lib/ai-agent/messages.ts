import "server-only";

// shwerni ai agent: the conversation the model reads, made safe first. without saved chats the
// history lives in the browser; with them (a signed-in account's consent) the server loads it and
// the page sends only the new message (savedChatBody). either way nothing in it is trusted:
// - the whole conversation, up to the last AI_AGENT_HISTORY_MAX_MESSAGES, starting at a client
//   message (the model reads it within AI_AGENT_HISTORY_TOKENS: history.ts)
// - client messages keep their text only; the new one must be text within MAX_MESSAGE_CHARS
// - assistant messages keep text, step boundaries and completed parts of this request's tools (its
//   mode's, toolsForMode) whose input and output pass the tool's schemas (unknown keys dropped);
//   any other tool part is dropped (another mode's too: a guest's sign-in card after signing in)
// - every other part (files, reasoning, data, sources, dynamic tools) is dropped
// a forged booking part can only mislead the model's text: the confirm trusts the server's draft only

// packages
import { z } from "zod";
import { safeValidateUIMessages } from "ai";

// constants
import { AI_AGENT_HISTORY_MAX_MESSAGES, MAX_MESSAGE_CHARS } from "@/constants/ai-agent/limits";

// lib
import { AGENT_TOOL_NAMES, AGENT_TOOL_SCHEMAS, type AgentToolName } from "@/lib/ai-agent/schemas";

// types
import type { AgentTools } from "@/lib/ai-agent/tools";
import type { AgentUIMessage } from "@/types/ai-agent";

export type SanitizeResult =
  | { ok: true; messages: AgentUIMessage[] }
  | { ok: false; error: "invalid_input" };

const INVALID = { ok: false, error: "invalid_input" } as const;

// the request body: the transport sends { id, messages } (prepareSendMessagesRequest); a saved
// chat's stored history and its new message come the same way
const bodySchema = z.object({
  messages: z.array(z.unknown()).min(1).max(AI_AGENT_HISTORY_MAX_MESSAGES + 1),
});

const messageSchema = z.object({
  id: z.string().min(1).max(100),
  role: z.enum(["user", "assistant"]),
  parts: z.array(z.unknown()).max(60),
});

const textPart = z.object({ type: z.literal("text"), text: z.string() });

const toolPart = z.object({
  type: z.string().startsWith("tool-"),
  toolCallId: z.string().min(1).max(100),
  state: z.literal("output-available"),
  input: z.unknown(),
  output: z.unknown(),
});

const isAgentTool = (name: string): name is AgentToolName =>
  (AGENT_TOOL_NAMES as readonly string[]).includes(name);

// a saved chat's request: the conversation (none for a new one), the new client message and, for
// a new one only, the conversation so far in the tab (after signing in, or after the consent):
// it becomes the saved chat's opening history, checked like any history
export const conversationIdSchema = z.string().min(1).max(40).regex(/^[a-z0-9]+$/i);
const savedChatSchema = z.object({
  conversationId: conversationIdSchema.nullable().optional(),
  message: z.unknown(),
  opening: z.array(z.unknown()).max(AI_AGENT_HISTORY_MAX_MESSAGES).optional(),
});
export type SavedChatBody = { conversationId: string | null; message: unknown; opening: unknown[] };

/**
 * a saved chat's request body, or null when the body is the browser-held kind ({ messages })
 * @param body the parsed json body
 */
export function savedChatBody(body: unknown): SavedChatBody | null | "invalid" {
  if (typeof body !== "object" || body === null || !("message" in body)) return null;
  const parsed = savedChatSchema.safeParse(body);
  if (!parsed.success) return "invalid";
  const { conversationId: id, message, opening } = parsed.data;
  // the opening history belongs to a new conversation only
  return { conversationId: id ?? null, message, opening: id ? [] : (opening ?? []) };
}

/**
 * one part of a message, rebuilt from known fields only; null drops it
 * @param raw the part as sent or stored
 * @param role its message's role
 * @param allowed the tools of this request's mode
 */
export function cleanPart(
  raw: unknown,
  role: "user" | "assistant",
  allowed: ReadonlySet<string>,
): AgentUIMessage["parts"][number] | null {
  const text = textPart.safeParse(raw);
  if (text.success) {
    const value = text.data.text.slice(0, MAX_MESSAGE_CHARS);
    return value.trim() ? { type: "text", text: value } : null;
  }
  if (role === "user") return null;

  if (typeof raw === "object" && raw !== null && (raw as { type?: unknown }).type === "step-start")
    return { type: "step-start" };

  const tool = toolPart.safeParse(raw);
  if (!tool.success) return null;
  const name = tool.data.type.slice("tool-".length);
  // our tool, and one of this request's (its mode's): another mode's parts never reach the model
  if (!isAgentTool(name) || !allowed.has(name)) return null;

  const schemas = AGENT_TOOL_SCHEMAS[name];
  const input = schemas.input.safeParse(tool.data.input);
  const output = schemas.output.safeParse(tool.data.output);
  if (!input.success || !output.success) return null;

  return {
    type: `tool-${name}`,
    toolCallId: tool.data.toolCallId,
    state: "output-available",
    input: input.data,
    output: output.data,
  } as AgentUIMessage["parts"][number];
}

// the text of a raw client message (for the new message's length check)
function rawText(parts: unknown[]): string {
  return parts
    .map((p) => {
      const t = textPart.safeParse(p);
      return t.success ? t.data.text : "";
    })
    .join("");
}

/**
 * the request body to the messages the model reads, or invalid_input
 * @param body the parsed json body
 * @param tools the request's tools, its mode's only (toolsForMode): only their parts are kept, and
 * their schemas validate them again
 */
export async function sanitizeAgentMessages(body: unknown, tools: AgentTools): Promise<SanitizeResult> {
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return INVALID;

  // the new message: the last one, a client message with text within the limit
  const lastRaw = messageSchema.safeParse(parsed.data.messages.at(-1));
  if (!lastRaw.success || lastRaw.data.role !== "user") return INVALID;
  const newText = rawText(lastRaw.data.parts);
  if (!newText.trim() || newText.length > MAX_MESSAGE_CHARS) return INVALID;

  const allowed = new Set(Object.keys(tools));
  const kept: AgentUIMessage[] = [];
  for (const raw of parsed.data.messages.slice(-AI_AGENT_HISTORY_MAX_MESSAGES)) {
    const message = messageSchema.safeParse(raw);
    if (!message.success) continue;
    const parts = message.data.parts
      .map((p) => cleanPart(p, message.data.role, allowed))
      .filter((p): p is AgentUIMessage["parts"][number] => p !== null);
    // a message left with step boundaries only carries nothing
    if (!parts.some((p) => p.type !== "step-start")) continue;
    kept.push({ id: message.data.id, role: message.data.role, parts });
  }

  // the history starts at a client message
  while (kept.length > 0 && kept[0].role !== "user") kept.shift();
  if (kept.length === 0 || kept[kept.length - 1].role !== "user") return INVALID;

  const valid = await safeValidateUIMessages<AgentUIMessage>({ messages: kept, tools });
  return valid.success ? { ok: true, messages: valid.data } : INVALID;
}
