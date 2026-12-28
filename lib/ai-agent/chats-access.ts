import "server-only";

// shwerni ai agent: the saved-chats endpoints' access (the consent, the sidebar's list, reopening and
// deleting a chat). the preview cookie is the access check (404 without it, like the page), then a
// burst limit per ip, then the session: a signed-in client or platform consultant, in its own mode.
// every read below is scoped to that account and mode; an id from the page is only looked up there

// React & Next
import { NextResponse, type NextRequest } from "next/server";

// lib
import { agentHuman } from "@/lib/ai-agent/bot-guard";
import { getAgentClient } from "@/lib/ai-agent/client";
import { savedModeOf } from "@/lib/ai-agent/conversation";
import { hasAgentAccess } from "@/lib/ai-agent/preview";
import { AGENT_MODE_TOOLS } from "@/lib/ai-agent/schemas";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

// constants
import { AI_AGENT_CHATS_BURST, GUEST_COOKIE, PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

// prisma types
import type { AiAgentMode } from "@/lib/generated/prisma/enums";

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

export type ChatsAccount = {
  userId: string;
  mode: AiAgentMode;
  // the tools of the session's mode: a reopened chat keeps only their parts
  tools: ReadonlySet<string>;
};

/**
 * the request's account for the saved chats, or the answer that refuses it
 * @param request the request
 * @param botAction a write's name in the botid log (the consent, a delete): botid checks it after
 *   the burst limit; a bot gets the limit's answer before the session is read (no usage row: the
 *   usage log has no saved-chats endpoint). the reads (the list, reopening) leave it out
 */
export async function chatsAccount(
  request: NextRequest,
  botAction?: string,
): Promise<{ ok: true; account: ChatsAccount } | { ok: false; response: NextResponse }> {
  if (!hasAgentAccess(request.cookies.get(PREVIEW_COOKIE)?.value))
    return { ok: false, response: chatsFail("not_found", 404) };

  // burst limit per ip
  const ip = await getClientIp();
  if (!(await rateLimit(`ai-agent:chats:${ip}`, AI_AGENT_CHATS_BURST)))
    return { ok: false, response: chatsFail("rate_limited", 429) };
  if (botAction && !(await agentHuman(botAction))) return { ok: false, response: chatsFail("rate_limited", 429) };

  // the session only: a guest's or another account's chats are never saved
  const client = await getAgentClient(request.cookies.get(GUEST_COOKIE)?.value);
  const mode = savedModeOf(client.mode);
  if (!client.userId || !mode) return { ok: false, response: chatsFail("unauthorized", 401) };

  return { ok: true, account: { userId: client.userId, mode, tools: new Set(AGENT_MODE_TOOLS[client.mode]) } };
}
