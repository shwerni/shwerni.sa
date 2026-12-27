import "server-only";

// shwerni ai agent: a signed-in account's saved chats (after its consent) and the consent itself.
// every read and write is scoped to the session's user id in the query (another account's
// conversation reads exactly like a missing one), and to the session's mode: a conversation of the
// client mode is never loaded in the consultant mode, or the other way. the messages are saved
// already cleaned (lib/ai-agent/conversation.ts); their order is their createdAt, set here so a
// batch keeps its order

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import type { Prisma } from "@/lib/generated/prisma/client";
import { AiAgentRole, type AiAgentMode } from "@/lib/generated/prisma/enums";

// one saved message: its role and its cleaned parts
export type SavedMessage = { role: AiAgentRole; parts: Prisma.InputJsonValue };

// a stored message as the history and the reopened chat read it
export type StoredMessageRow = { id: string; role: AiAgentRole; parts: unknown };

// a conversation in the sidebar: its topic (from code, never the client's text) and when it moved
export type ConversationListRow = { id: string; topic: string; updatedAt: Date };

// ─── consent ──────────────────────────────────────────────────────────────────

/**
 * has the account accepted this version of the terms
 * @param userId the session's user
 * @param version AI_AGENT_TERMS_VERSION
 */
export async function hasAgentConsent(userId: string, version: string): Promise<boolean> {
  const row = await prisma.aiAgentConsent.findUnique({
    where: { userId_version: { userId, version } },
    select: { id: true },
  });
  return row !== null;
}

/**
 * the account accepts this version of the terms (again is a no-op: its first date stays)
 * @param userId the session's user
 * @param version AI_AGENT_TERMS_VERSION
 */
export async function saveAgentConsent(userId: string, version: string): Promise<void> {
  await prisma.aiAgentConsent.upsert({
    where: { userId_version: { userId, version } },
    create: { userId, version },
    update: {},
  });
}

// ─── conversations ────────────────────────────────────────────────────────────

/**
 * one of the account's conversations in this mode, or null
 * @param id the conversation id the page sent
 * @param userId the session's user
 * @param mode the session's mode
 */
export async function getOwnConversation(
  id: string,
  userId: string,
  mode: AiAgentMode,
): Promise<{ id: string; topic: string } | null> {
  return prisma.aiAgentConversation.findFirst({ where: { id, userId, mode }, select: { id: true, topic: true } });
}

// createdAt for a batch: one millisecond apart, in order
const stamps = (count: number) => {
  const now = Date.now();
  return Array.from({ length: count }, (_, i) => new Date(now + i));
};

/**
 * a new conversation with its first messages (the opening history, then the client's message)
 * @param userId the session's user
 * @param mode the session's mode
 * @param topic its first topic
 * @param messages the first messages, oldest first
 */
export async function createConversation(
  userId: string,
  mode: AiAgentMode,
  topic: string,
  messages: SavedMessage[],
): Promise<string> {
  const at = stamps(messages.length);
  const row = await prisma.aiAgentConversation.create({
    data: {
      userId,
      mode,
      topic,
      messages: { create: messages.map((m, i) => ({ role: m.role, parts: m.parts, createdAt: at[i] })) },
    },
    select: { id: true },
  });
  return row.id;
}

/**
 * the conversation's latest messages, oldest first (its owner's only)
 * @param id the conversation
 * @param userId the session's user
 * @param take how many at most
 */
export async function getConversationMessages(id: string, userId: string, take: number): Promise<StoredMessageRow[]> {
  const rows = await prisma.aiAgentMessage.findMany({
    where: { conversationId: id, conversation: { userId } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: { id: true, role: true, parts: true },
  });
  return rows.reverse();
}

/**
 * the client's new message. a client message left without a reply (the last turn failed, or it is
 * being retried) is replaced by it, so the history never holds two in a row
 * @param id the conversation (the caller checked it is the account's)
 * @param userId the session's user
 * @param parts the cleaned parts
 */
export async function addClientMessage(id: string, userId: string, parts: Prisma.InputJsonValue): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const last = await tx.aiAgentMessage.findFirst({
      where: { conversationId: id, conversation: { userId } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, role: true },
    });
    if (last?.role === AiAgentRole.USER) await tx.aiAgentMessage.delete({ where: { id: last.id } });
    await tx.aiAgentMessage.create({ data: { conversationId: id, role: AiAgentRole.USER, parts } });
    // updatedAt moves (the sidebar's order); its owner's only
    await tx.aiAgentConversation.updateMany({ where: { id, userId }, data: { updatedAt: new Date() } });
  });
}

/**
 * the agent's reply, and what the turn tells about the conversation: its topic, a booking summary
 * shown, the safety check fired (a flag only ever turns on)
 * @param id the conversation (the caller checked it is the account's)
 * @param userId the session's user
 * @param parts the cleaned parts
 * @param state the topic and the flags after this turn
 */
export async function addReply(
  id: string,
  userId: string,
  parts: Prisma.InputJsonValue,
  state: { topic: string; hadBooking: boolean; safetyTriggered: boolean },
): Promise<void> {
  await prisma.$transaction([
    prisma.aiAgentMessage.create({ data: { conversationId: id, role: AiAgentRole.ASSISTANT, parts } }),
    prisma.aiAgentConversation.updateMany({
      where: { id, userId },
      data: {
        topic: state.topic,
        ...(state.hadBooking ? { hadBooking: true } : {}),
        ...(state.safetyTriggered ? { safetyTriggered: true } : {}),
      },
    }),
  ]);
}

/**
 * the account's conversations in this mode, the latest first
 * @param userId the session's user
 * @param mode the session's mode
 * @param take how many
 */
export async function listConversations(userId: string, mode: AiAgentMode, take: number): Promise<ConversationListRow[]> {
  return prisma.aiAgentConversation.findMany({
    where: { userId, mode },
    orderBy: { updatedAt: "desc" },
    take,
    select: { id: true, topic: true, updatedAt: true },
  });
}

/**
 * delete one of the account's conversations and its messages (the cascade); false when it isn't
 * one of the account's in this mode
 * @param id the conversation
 * @param userId the session's user
 * @param mode the session's mode
 */
export async function deleteConversation(id: string, userId: string, mode: AiAgentMode): Promise<boolean> {
  const { count } = await prisma.aiAgentConversation.deleteMany({ where: { id, userId, mode } });
  return count > 0;
}
