// React & Next
import type { NextRequest } from "next/server";

// packages
import { z } from "zod";

// prisma data
import { claimGuestConversation } from "@/data/ai-agent/conversations";

// lib
import { errorLineOf } from "@/lib/ai-agent/usage";
import { chatsAccount, chatsAnswer, chatsFail, ownedChats } from "@/lib/ai-agent/chats-access";
import { conversationIdSchema } from "@/lib/ai-agent/messages";

// constants
import { AI_AGENT_RESTORE_MINUTES, AI_AGENT_TERMS_VERSION } from "@/constants/ai-agent/limits";

const bodySchema = z.object({ conversationId: conversationIdSchema });

// POST /shwerni-ai-agent/chats/claim: back from signing in, the tab's guest conversation (the id the
// tab kept with the conversation before the sign-in pages) becomes the session account's, in its
// mode. only a guest conversation of this browser's guest cookie, with no account, that moved within
// the sign-in restore's window (AI_AGENT_RESTORE_MINUTES); and when that guest accepted the current
// terms, the account's consent is recorded too (consent: whether the account has it now). anything
// else answers not_found and nothing changes. an account's only (a guest or another account: 401)
export async function POST(request: NextRequest) {
  const access = await chatsAccount(request, "account", "AiAgentChatClaim");
  if (!access.ok) return access.response;
  const { owner, mode } = ownedChats(access.account);
  const guestKey = access.account.client.guestKey;
  if (!guestKey) return chatsFail("not_found", 404);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return chatsFail("invalid_input", 400);
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return chatsFail("invalid_input", 400);

  try {
    const since = new Date(Date.now() - AI_AGENT_RESTORE_MINUTES * 60_000);
    const moved = await claimGuestConversation(
      parsed.data.conversationId,
      guestKey,
      owner.userId as string,
      mode,
      since,
      AI_AGENT_TERMS_VERSION,
    );
    if (!moved) return chatsFail("not_found", 404);
    return chatsAnswer({ ok: true, id: parsed.data.conversationId, consent: moved.consent });
  } catch (error) {
    console.error(`[ai-agent] chat claim: ${errorLineOf(error)}`);
    return chatsFail("server_error", 500);
  }
}
