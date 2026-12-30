import "server-only";

// shwerni ai agent: saved chats. the terms (AI_AGENT_TERMS_VERSION) must be accepted before any
// message (the chat route checks it, hasCurrentConsent), and every conversation of a guest, a client
// or a consultant is saved; another account's (admin, service …) never is. the server keeps the
// history: the page sends only the new message and the conversation's id, checked against the
// session's owner (the account, or a guest's hashed key) and mode (another owner's id reads exactly
// like a missing one). before saving, every text part goes through redactSensitive, and the
// tool parts lose the booking draft's and the pending change's ids (a reopened card can't confirm:
// the summary asks the agent again). no tool output holds a meeting link, a token or a payment url
// (the cards' buttons go through the link checker by order number). the sidebar's topic is set by
// code from the tools used, never from the client's text; hadBooking and safetyTriggered only turn on

// prisma data
import {
  addClientMessage,
  addReply,
  createConversation,
  getConversationMessages,
  getOwnConversation,
  hasAgentConsent,
  type ChatOwner,
  type StoredMessageRow,
} from "@/data/ai-agent/conversations";

// prisma types
import type { Prisma } from "@/lib/generated/prisma/client";
import { AiAgentMode, AiAgentRole } from "@/lib/generated/prisma/enums";

// constants
import { CHAT_TOPICS, type ChatTopicKey } from "@/constants/ai-agent/copy";
import { AI_AGENT_HISTORY_MAX_MESSAGES, AI_AGENT_TERMS_VERSION } from "@/constants/ai-agent/limits";

// lib
import { cleanPart, type SavedChatBody } from "@/lib/ai-agent/messages";
import { redactSensitive } from "@/lib/ai-agent/redact";

// types
import type { AgentClient } from "@/lib/ai-agent/client";
import type { AgentMode } from "@/lib/ai-agent/schemas";
import type { AgentUIMessage } from "@/types/ai-agent";

/**
 * the saved chats' mode of a session mode, or null: another account's chats are never saved
 * @param mode the session's mode
 */
export const savedModeOf = (mode: AgentMode): AiAgentMode | null =>
  mode === "guest"
    ? AiAgentMode.GUEST
    : mode === "client"
      ? AiAgentMode.CLIENT
      : mode === "consultant"
        ? AiAgentMode.CONSULTANT
        : null;

/**
 * whose consent and chats these are: the signed-in account, else the guest's hashed key; null for a
 * guest without the agent's cookie yet
 * @param client the request's client
 */
export const chatOwnerOf = (client: Pick<AgentClient, "userId" | "guestKey">): ChatOwner | null =>
  client.userId ? { userId: client.userId } : client.guestKey ? { guestKey: client.guestKey } : null;

/**
 * has this session accepted the current terms version: the account's consent, or the guest's
 * (every mode, another account's too)
 * @param client the request's client
 */
export async function hasCurrentConsent(client: Pick<AgentClient, "userId" | "guestKey">): Promise<boolean> {
  const owner = chatOwnerOf(client);
  return !!owner && (await hasAgentConsent(owner, AI_AGENT_TERMS_VERSION));
}

// ─── topic and flags ──────────────────────────────────────────────────────────

// the tools that name a topic, by rank (a later turn only raises it). the consultant's topics
// (today, timings, pricing) and the client's never meet: each mode has its own tools
const TOPIC_RANK: ChatTopicKey[] = ["chat", "today", "timings", "pricing", "recommend", "order", "booking"];
const TOPIC_TOOLS: Record<ChatTopicKey, readonly string[]> = {
  chat: [],
  today: ["getDayOrders", "getOrderLinks", "getConsultantSummary"],
  timings: ["getDayTimings", "proposeWeekdayTimings", "proposeDateTimings"],
  pricing: ["proposePrices", "proposeCoupon", "proposeDiscountMembership"],
  recommend: ["searchConsultants", "getConsultant"],
  order: ["getMyOrders", "getMyOrder", "prepareReview"],
  booking: ["getAvailableTimes", "getConsultantPackages", "prepareBooking"],
};

const toolNameOf = (type: string) => (type.startsWith("tool-") ? type.slice("tool-".length) : null);

/**
 * a conversation's topic after these messages: the highest of its current one and the tools used
 * @param messages the turn's messages
 * @param current its topic so far (one of CHAT_TOPICS), or null for a new one
 */
export function topicOf(messages: AgentUIMessage[], current: string | null): string {
  let rank = Math.max(0, TOPIC_RANK.findIndex((key) => CHAT_TOPICS[key] === current));
  for (const message of messages)
    for (const part of message.parts) {
      const name = toolNameOf(part.type);
      if (!name) continue;
      const key = TOPIC_RANK.findIndex((k) => TOPIC_TOOLS[k].includes(name));
      if (key > rank) rank = key;
    }
  return CHAT_TOPICS[TOPIC_RANK[rank]];
}

/**
 * did this reply show a booking summary (prepareBooking with a draft)
 * @param message the reply
 */
export const showedBooking = (message: AgentUIMessage): boolean =>
  message.parts.some(
    (p) => p.type === "tool-prepareBooking" && p.state === "output-available" && !!(p.output as { draft?: unknown })?.draft,
  );

// ─── what is saved ────────────────────────────────────────────────────────────

const PROPOSE_TOOLS = ["proposeWeekdayTimings", "proposeDateTimings", "proposeCoupon", "proposePrices", "proposeDiscountMembership"];

// an object without one key
const without = (value: object, key: string) => Object.fromEntries(Object.entries(value).filter(([k]) => k !== key));

// a tool output as saved: without the draft's id (a reopened summary can't be confirmed) and
// without a change card's result (the server reads it again each turn). the change's id stays: the
// next turn's history reads what became of the change, and a typed «تأكيد» finds it
// (change-turn.ts); a reopened chat's page never gets it (forReopen)
function outputForSave(name: string, output: unknown): unknown {
  if (!output || typeof output !== "object") return output;
  if (name === "prepareBooking") {
    const draft = (output as { draft?: object | null }).draft;
    return draft ? { ...output, draft: without(draft, "draftId") } : output;
  }
  if (PROPOSE_TOOLS.includes(name)) return without(output, "result");
  return output;
}

/**
 * a reopened chat's messages as the page gets them: change cards without their ids, so a reopened
 * card can't be confirmed (it says it's from an earlier chat)
 * @param messages the stored messages (storedMessages)
 */
export function forReopen(messages: AgentUIMessage[]): AgentUIMessage[] {
  return messages.map((message) => ({
    ...message,
    parts: message.parts.map((part) => {
      const name = toolNameOf(part.type);
      if (!name || !PROPOSE_TOOLS.includes(name) || !("output" in part)) return part;
      const output = part.output as { change?: object | null } | undefined;
      return output?.change
        ? ({ ...part, output: { ...output, change: without(output.change, "changeId") } } as typeof part)
        : part;
    }),
  }));
}

// a tool's input as saved: the model wrote it from the client's text, so its strings are redacted too
function inputForSave(value: unknown): unknown {
  if (typeof value === "string") return redactSensitive(value);
  if (Array.isArray(value)) return value.map(inputForSave);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, inputForSave(item)]));
  return value;
}

/**
 * a message's parts as they are saved: text and tool inputs redacted (redactSensitive), finished
 * tool parts without the draft's and the change's ids, step boundaries; nothing else
 * @param message a checked message (sanitizeAgentMessages) or a finished reply
 */
export function partsForSave(message: AgentUIMessage): Prisma.InputJsonValue {
  const parts: Prisma.InputJsonObject[] = [];
  for (const part of message.parts) {
    if (part.type === "text") {
      const text = redactSensitive(part.text);
      if (text.trim()) parts.push({ type: "text", text });
      continue;
    }
    if (part.type === "step-start") {
      parts.push({ type: "step-start" });
      continue;
    }
    const name = toolNameOf(part.type);
    if (!name || !("state" in part) || part.state !== "output-available") continue;
    parts.push({
      type: part.type,
      toolCallId: part.toolCallId,
      state: "output-available",
      input: inputForSave(part.input) as Prisma.InputJsonValue,
      output: outputForSave(name, part.output) as Prisma.InputJsonValue,
    });
  }
  return parts;
}

/**
 * stored messages as ui messages, each part checked again with this mode's tool schemas (cleanPart):
 * a part the current schemas refuse is dropped, a message left empty too
 * @param rows the stored messages, oldest first
 * @param allowed the tools of the session's mode
 */
export function storedMessages(rows: StoredMessageRow[], allowed: ReadonlySet<string>): AgentUIMessage[] {
  const messages: AgentUIMessage[] = [];
  for (const row of rows) {
    const role = row.role === AiAgentRole.USER ? "user" : "assistant";
    const raw = Array.isArray(row.parts) ? row.parts : [];
    const parts = raw
      .map((p) => cleanPart(p, role, allowed))
      .filter((p): p is AgentUIMessage["parts"][number] => p !== null);
    if (parts.some((p) => p.type !== "step-start")) messages.push({ id: row.id, role, parts });
  }
  return messages;
}

// ─── one saved turn ───────────────────────────────────────────────────────────

export type SavedChat = {
  // the session's owner and mode
  owner: ChatOwner;
  mode: AiAgentMode;
  // the conversation when the page sent one (the session's own), null for a new one
  conversation: { id: string; topic: string } | null;
  // the history before the new message: the stored one, or the tab's opening history (unchecked
  // here: the caller checks it with the new message, sanitizeAgentMessages)
  history: unknown[];
};

/**
 * a saved chat's request, from the session only (the caller checked the consent): its conversation
 * (the owner's, in this mode) and the history the model reads. not_found: not one of the owner's;
 * invalid_input: no saving here (another account, or a guest without the cookie)
 * @param client the request's client
 * @param body the request's saved-chat body
 * @param allowed the tools of the session's mode
 */
export async function openSavedChat(
  client: AgentClient,
  body: SavedChatBody,
  allowed: ReadonlySet<string>,
): Promise<{ ok: true; chat: SavedChat } | { ok: false; error: "not_found" | "invalid_input" }> {
  const mode = savedModeOf(client.mode);
  const owner = chatOwnerOf(client);
  // a guest's chat is the guest key's; an account's the account's
  if (!mode || !owner || (mode === AiAgentMode.GUEST) !== (owner.guestKey !== undefined))
    return { ok: false, error: "invalid_input" };
  if (!body.conversationId) return { ok: true, chat: { owner, mode, conversation: null, history: body.opening } };

  const conversation = await getOwnConversation(body.conversationId, owner, mode);
  if (!conversation) return { ok: false, error: "not_found" };
  // the whole conversation (up to the cap): the model reads it within its token budget
  const rows = await getConversationMessages(conversation.id, owner, AI_AGENT_HISTORY_MAX_MESSAGES);
  // a client message left without a reply is replaced by the new one (addClientMessage)
  if (rows.length > 0 && rows[rows.length - 1].role === AiAgentRole.USER) rows.pop();
  return { ok: true, chat: { owner, mode, conversation, history: storedMessages(rows, allowed) } };
}

/**
 * save the turn's client message (and, for a new conversation, its opening history): the
 * conversation's id and topic for the reply
 * @param chat the saved chat (openSavedChat)
 * @param messages the checked conversation, ending with the new client message
 */
export async function saveClientTurn(chat: SavedChat, messages: AgentUIMessage[]): Promise<{ id: string; topic: string }> {
  const latest = messages[messages.length - 1];
  if (chat.conversation) {
    await addClientMessage(chat.conversation.id, chat.owner, partsForSave(latest));
    return chat.conversation;
  }
  const topic = topicOf(messages, null);
  const id = await createConversation(
    chat.owner,
    chat.mode,
    topic,
    messages.map((m) => ({ role: m.role === "user" ? AiAgentRole.USER : AiAgentRole.ASSISTANT, parts: partsForSave(m) })),
  );
  return { id, topic };
}

/**
 * save the turn's reply, with the topic and the flags it sets
 * @param owner the session's owner
 * @param conversation the conversation (saveClientTurn)
 * @param reply the finished reply
 * @param flagged the safety check fired on this turn
 */
export async function saveReply(
  owner: ChatOwner,
  conversation: { id: string; topic: string },
  reply: AgentUIMessage,
  flagged: boolean,
): Promise<void> {
  await addReply(conversation.id, owner, partsForSave(reply), {
    topic: topicOf([reply], conversation.topic),
    hadBooking: showedBooking(reply),
    safetyTriggered: flagged,
  });
}
