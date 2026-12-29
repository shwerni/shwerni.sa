import "server-only";

// shwerni ai agent: the saved-chats endpoints' access (the consent, the sidebar's list, reopening,
// deleting and, after sign-in, moving a guest chat). the preview cookie is the access check (404
// without it, like the page), then a burst limit per ip, then the session and who each endpoint
// allows: anyone (the consent: an account's, or a guest's by the guest cookie), an owner of saved
// chats (a delete: a client's or a consultant's account in its mode, or a guest's key in the guest
// mode), or an account only (the list, reopening, the move: a guest has no chat list, so a shared
// device never shows another visitor's chats). every read below is scoped to that owner and mode;
// an id from the page is only looked up there

// React & Next
import { NextResponse, type NextRequest } from "next/server";

// lib
import { agentHuman } from "@/lib/ai-agent/bot-guard";
import { getAgentClient, type AgentClient } from "@/lib/ai-agent/client";
import { chatOwnerOf, savedModeOf } from "@/lib/ai-agent/conversation";
import { hasAgentAccess } from "@/lib/ai-agent/preview";
import { AGENT_MODE_TOOLS } from "@/lib/ai-agent/schemas";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

// constants
import { AI_AGENT_CHATS_BURST, GUEST_COOKIE, PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

// prisma data
import type { ChatOwner } from "@/data/ai-agent/conversations";

// prisma types
import { AiAgentMode } from "@/lib/generated/prisma/enums";

const NO_STORE = { "Cache-Control": "no-store" };

export type ChatsError = "not_found" | "rate_limited" | "unauthorized" | "invalid_input" | "server_error";

/**
 * a saved-chats endpoint's json answer, never cached
 * @param body the answer
 * @param status the http status
 */
export const chatsAnswer = (body: object, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/**
 * an error answer
 * @param error the error code
 * @param status the http status
 */
export const chatsFail = (error: ChatsError, status: number) => chatsAnswer({ ok: false, error }, status);

// who an endpoint allows: anyone (the consent), an owner of saved chats (a delete), an account's
// saved chats only (the list, reopening, the move)
export type ChatsAllow = "anyone" | "owner" | "account";

export type ChatsAccount = {
  // the request's client (the session, and the guest cookie's key)
  client: AgentClient;
  // the saved chats' owner and mode: null for "anyone" when there is none (another account's
  // chats aren't saved; a guest may have no cookie yet)
  owner: ChatOwner | null;
  mode: AiAgentMode | null;
  // the tools of the session's mode: a reopened chat keeps only their parts
  tools: ReadonlySet<string>;
};

/**
 * the request's account for the saved chats, or the answer that refuses it
 * @param request the request
 * @param allow who this endpoint allows (ChatsAllow)
 * @param botAction a write's name in the botid log (the consent, a delete, the move): botid checks
 *   it after the burst limit; a bot gets the limit's answer before the session is read (no usage
 *   row: the usage log has no saved-chats endpoint). the reads (the list, reopening) leave it out
 */
export async function chatsAccount(
  request: NextRequest,
  allow: ChatsAllow,
  botAction?: string,
): Promise<{ ok: true; account: ChatsAccount } | { ok: false; response: NextResponse }> {
  if (!hasAgentAccess(request.cookies.get(PREVIEW_COOKIE)?.value))
    return { ok: false, response: chatsFail("not_found", 404) };

  // burst limit per ip
  const ip = await getClientIp();
  if (!(await rateLimit(`ai-agent:chats:${ip}`, AI_AGENT_CHATS_BURST)))
    return { ok: false, response: chatsFail("rate_limited", 429) };
  if (botAction && !(await agentHuman(botAction))) return { ok: false, response: chatsFail("rate_limited", 429) };

  // the session only
  const client = await getAgentClient(request.cookies.get(GUEST_COOKIE)?.value);
  const tools = new Set(AGENT_MODE_TOOLS[client.mode]);
  const mode = savedModeOf(client.mode);
  const owner = chatOwnerOf(client);
  // saved chats: a guest's by the guest key, an account's by the account (another account: none)
  const saves = !!mode && !!owner && (mode === AiAgentMode.GUEST) === (owner.guestKey !== undefined);

  if (allow === "anyone") return { ok: true, account: { client, owner, mode: saves ? mode : null, tools } };
  if (!saves || (allow === "account" && mode === AiAgentMode.GUEST))
    return { ok: false, response: chatsFail("unauthorized", 401) };
  return { ok: true, account: { client, owner, mode, tools } };
}

/**
 * an endpoint's owner and mode once chatsAccount allowed "owner" or "account" (both are set then)
 * @param account the allowed account
 */
export const ownedChats = (account: ChatsAccount) => ({
  owner: account.owner as ChatOwner,
  mode: account.mode as AiAgentMode,
  tools: account.tools,
});
