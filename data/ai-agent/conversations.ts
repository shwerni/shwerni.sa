import "server-only";

// shwerni ai agent: the saved chats (after the consent) and the consent itself, an account's or a
// guest's. every read and write is scoped to its owner in the query: the session's user id, or a
// guest's hashed key with no account (another owner's conversation reads exactly like a missing
// one), and to the session's mode: a conversation of the client mode is never loaded in the
// consultant mode, or the other way, and a guest's only in the guest mode. the messages are saved
// already cleaned (lib/ai-agent/conversation.ts); their order is their createdAt, set here so a
// batch keeps its order

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import type { Prisma } from "@/lib/generated/prisma/client";
import { AiAgentMode, AiAgentRole } from "@/lib/generated/prisma/enums";

// a consent's or a conversation's owner: a signed-in account (the session's user id), or a guest
// (the hash of the agent's guest cookie, guestKeyOf)
export type ChatOwner = { userId: string; guestKey?: undefined } | { guestKey: string; userId?: undefined };

/**
 * the where that scopes a row to its owner: a guest's rows have no account
 * @param owner the session's owner
 */
export const ownerWhere = (owner: ChatOwner) =>
  owner.userId !== undefined ? { userId: owner.userId } : { guestKey: owner.guestKey, userId: null };

// a consent's unique key: the account's or the guest's, with the version
const consentKey = (owner: ChatOwner, version: string): Prisma.AiAgentConsentWhereUniqueInput =>
  owner.userId !== undefined
    ? { userId_version: { userId: owner.userId, version } }
    : { guestKey_version: { guestKey: owner.guestKey, version } };

// a new row's owner columns
const ownerData = (owner: ChatOwner) =>
  owner.userId !== undefined ? { userId: owner.userId, guestKey: null } : { userId: null, guestKey: owner.guestKey };

// one saved message: its role and its cleaned parts
export type SavedMessage = { role: AiAgentRole; parts: Prisma.InputJsonValue };

// a stored message as the history and the reopened chat read it
export type StoredMessageRow = { id: string; role: AiAgentRole; parts: unknown };

// a conversation in the sidebar: its topic (from code, never the client's text) and when it moved
export type ConversationListRow = { id: string; topic: string; updatedAt: Date };

// ─── consent ──────────────────────────────────────────────────────────────────

/**
 * has the account or the guest accepted this version of the terms
 * @param owner the session's owner
 * @param version AI_AGENT_TERMS_VERSION
 */
export async function hasAgentConsent(owner: ChatOwner, version: string): Promise<boolean> {
  const row = await prisma.aiAgentConsent.findUnique({ where: consentKey(owner, version), select: { id: true } });
  return row !== null;
}

/**
 * the account or the guest accepts this version of the terms (again is a no-op: its first date
 * stays)
 * @param owner the session's owner
 * @param version AI_AGENT_TERMS_VERSION
 */
export async function saveAgentConsent(owner: ChatOwner, version: string): Promise<void> {
  await prisma.aiAgentConsent.upsert({
    where: consentKey(owner, version),
    create: { ...ownerData(owner), version },
    update: {},
  });
}

// ─── conversations ────────────────────────────────────────────────────────────

/**
 * one of the owner's conversations in this mode, or null
 * @param id the conversation id the page sent
 * @param owner the session's owner
 * @param mode the session's mode
 */
export async function getOwnConversation(
  id: string,
  owner: ChatOwner,
  mode: AiAgentMode,
): Promise<{ id: string; topic: string } | null> {
  return prisma.aiAgentConversation.findFirst({
    where: { id, ...ownerWhere(owner), mode },
    select: { id: true, topic: true },
  });
}

// createdAt for a batch: one millisecond apart, in order
const stamps = (count: number) => {
  const now = Date.now();
  return Array.from({ length: count }, (_, i) => new Date(now + i));
};

/**
 * a new conversation with its first messages (the opening history, then the client's message)
 * @param owner the session's owner
 * @param mode the session's mode
 * @param topic its first topic
 * @param messages the first messages, oldest first
 */
export async function createConversation(
  owner: ChatOwner,
  mode: AiAgentMode,
  topic: string,
  messages: SavedMessage[],
): Promise<string> {
  const at = stamps(messages.length);
  const row = await prisma.aiAgentConversation.create({
    data: {
      ...ownerData(owner),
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
 * @param owner the session's owner
 * @param take how many at most
 */
export async function getConversationMessages(id: string, owner: ChatOwner, take: number): Promise<StoredMessageRow[]> {
  const rows = await prisma.aiAgentMessage.findMany({
    where: { conversationId: id, conversation: ownerWhere(owner) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: { id: true, role: true, parts: true },
  });
  return rows.reverse();
}

/**
 * the client's new message. a client message left without a reply (the last turn failed, or it is
 * being retried) is replaced by it, so the history never holds two in a row
 * @param id the conversation (the caller checked it is the owner's)
 * @param owner the session's owner
 * @param parts the cleaned parts
 */
export async function addClientMessage(id: string, owner: ChatOwner, parts: Prisma.InputJsonValue): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const last = await tx.aiAgentMessage.findFirst({
      where: { conversationId: id, conversation: ownerWhere(owner) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, role: true },
    });
    if (last?.role === AiAgentRole.USER) await tx.aiAgentMessage.delete({ where: { id: last.id } });
    await tx.aiAgentMessage.create({ data: { conversationId: id, role: AiAgentRole.USER, parts } });
    // updatedAt moves (the sidebar's order); its owner's only
    await tx.aiAgentConversation.updateMany({ where: { id, ...ownerWhere(owner) }, data: { updatedAt: new Date() } });
  });
}

/**
 * the agent's reply, and what the turn tells about the conversation: its topic, a booking summary
 * shown, the safety check fired (a flag only ever turns on)
 * @param id the conversation (the caller checked it is the owner's)
 * @param owner the session's owner
 * @param parts the cleaned parts
 * @param state the topic and the flags after this turn
 */
export async function addReply(
  id: string,
  owner: ChatOwner,
  parts: Prisma.InputJsonValue,
  state: { topic: string; hadBooking: boolean; safetyTriggered: boolean },
): Promise<void> {
  await prisma.$transaction([
    prisma.aiAgentMessage.create({ data: { conversationId: id, role: AiAgentRole.ASSISTANT, parts } }),
    prisma.aiAgentConversation.updateMany({
      where: { id, ...ownerWhere(owner) },
      data: {
        topic: state.topic,
        ...(state.hadBooking ? { hadBooking: true } : {}),
        ...(state.safetyTriggered ? { safetyTriggered: true } : {}),
      },
    }),
  ]);
}

/**
 * the account's conversations in this mode, the latest first (an account's only: a guest has no
 * list, so a shared device never shows another visitor's chats)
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
 * delete one of the owner's conversations and its messages (the cascade); false when it isn't one
 * of the owner's in this mode
 * @param id the conversation
 * @param owner the session's owner
 * @param mode the session's mode
 */
export async function deleteConversation(id: string, owner: ChatOwner, mode: AiAgentMode): Promise<boolean> {
  const { count } = await prisma.aiAgentConversation.deleteMany({ where: { id, ...ownerWhere(owner), mode } });
  return count > 0;
}

/**
 * after sign-in: the tab's guest conversation becomes the account's (its mode the session's), and
 * when the guest accepted this terms version, the account's consent for it is recorded too. only a
 * guest conversation of this guest key, with no account, that moved since `since` (the sign-in
 * restore's window); null when there is none (nothing changes), else whether the account now has
 * this version's consent
 * @param id the conversation the tab kept
 * @param guestKey the guest cookie's hash
 * @param userId the session's user
 * @param mode the session's mode (client or consultant)
 * @param since the oldest updatedAt still moved
 * @param version AI_AGENT_TERMS_VERSION
 */
export async function claimGuestConversation(
  id: string,
  guestKey: string,
  userId: string,
  mode: AiAgentMode,
  since: Date,
  version: string,
): Promise<{ consent: boolean } | null> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.aiAgentConversation.updateMany({
      where: { id, guestKey, userId: null, mode: AiAgentMode.GUEST, updatedAt: { gte: since } },
      data: { userId, guestKey: null, mode },
    });
    if (count === 0) return null;

    const consented = await tx.aiAgentConsent.findUnique({
      where: { guestKey_version: { guestKey, version } },
      select: { id: true },
    });
    if (consented) {
      await tx.aiAgentConsent.upsert({
        where: { userId_version: { userId, version } },
        create: { userId, guestKey: null, version },
        update: {},
      });
      return { consent: true };
    }
    const own = await tx.aiAgentConsent.findUnique({
      where: { userId_version: { userId, version } },
      select: { id: true },
    });
    return { consent: own !== null };
  });
}
