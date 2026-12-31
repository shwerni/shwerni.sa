import "server-only";

// packages
import { z } from "zod";

// utils
import { HttpError } from "@/lib/api/http-error";

// lib
import { scheduleChatRefresh } from "@/lib/api/realtime/chat-events";

// prisma data
import { toggleUserBlock } from "@/data/chats";
import type { MeetingLogActor } from "@/data/meeting-log";
import { getBlockedId, getBlockedMeetings, getChatSides, setUserBlock } from "@/data/user-blocks";

// the app's block and unblock, shared by the chat and the blocks list routes. each route checks the
// session and that the chat is the user's own before calling these

export const ChatBlockSchema = z.object({ blocked: z.boolean() });

type OwnerActor = NonNullable<MeetingLogActor>;

// the website's per-meeting block, its failure as an error
async function toggleMeeting(mid: string, blocked: boolean, actor: OwnerActor) {
  const result = await toggleUserBlock(mid, blocked, actor);
  if ("error" in result) throw new Error(`meeting block not saved: ${result.error}`);
}

/**
 * the client blocks or unblocks the chat's consultant
 * @param userId the session's client
 * @param mid their own meeting (checked by the route)
 * @param blocked the new state
 */
export async function setClientBlock(userId: string, mid: string, blocked: boolean) {
  const sides = await getChatSides(mid);
  if (!sides) throw new HttpError("not found", 404);
  // a center consultant without an account has no user to block
  if (!sides.consultant.userId) {
    throw new HttpError("لا يمكن حظر هذا المستشار، تواصل مع دعم شاورني", 400);
  }

  await setUserBlock(userId, sides.consultant.userId, blocked);
  // the consultant's open chat reloads (blockedByClient)
  scheduleChatRefresh(mid);
  return { blocked };
}

// the consultant unblocks a client: the row and every chat blocked between them
async function unblockClient(actor: OwnerActor, clientId: string) {
  for (const mid of await getBlockedMeetings(actor.id, clientId)) {
    await toggleMeeting(mid, false, actor);
  }
  await setUserBlock(actor.id, clientId, false);
}

/**
 * the consultant blocks or unblocks the chat's client: the website's block of this chat, and the
 * pair's row (an account only; a guest booking has the chat's block alone)
 * @param actor the session's consultant
 * @param mid their own meeting (checked by the route)
 * @param blocked the new state
 */
export async function setOwnerBlock(actor: OwnerActor, mid: string, blocked: boolean) {
  const sides = await getChatSides(mid);
  if (!sides) throw new HttpError("not found", 404);

  // already in that state: not again (a second marker would show the messages the first one hid)
  if (sides.meetingBlocked !== blocked) await toggleMeeting(mid, blocked, actor);

  if (sides.clientId) {
    if (blocked) await setUserBlock(actor.id, sides.clientId, true);
    else await unblockClient(actor, sides.clientId);
  }
  return { blocked };
}

/**
 * a client removes one of their own blocks from the list
 * @param userId the session's client
 * @param id the block's id from the url
 */
export async function removeClientBlock(userId: string, id: string) {
  const blockedId = await getBlockedId(userId, id);
  if (!blockedId) throw new HttpError("not found", 404);
  await setUserBlock(userId, blockedId, false);
  return { blocked: false };
}

/**
 * a consultant removes one of their own blocks from the list
 * @param actor the session's consultant
 * @param id the block's id from the url
 */
export async function removeOwnerBlock(actor: OwnerActor, id: string) {
  const clientId = await getBlockedId(actor.id, id);
  if (!clientId) throw new HttpError("not found", 404);
  await unblockClient(actor, clientId);
  return { blocked: false };
}
