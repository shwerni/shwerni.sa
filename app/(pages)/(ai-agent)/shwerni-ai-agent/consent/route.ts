// React & Next
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

// prisma data
import { saveAgentConsent, type ChatOwner } from "@/data/ai-agent/conversations";

// lib
import { errorLineOf } from "@/lib/ai-agent/usage";
import { chatsAccount, chatsAnswer, chatsFail } from "@/lib/ai-agent/chats-access";
import { guestCookieOptions, guestKeyOf, newGuestId } from "@/lib/ai-agent/client";

// constants
import { AI_AGENT_TERMS_VERSION, GUEST_COOKIE } from "@/constants/ai-agent/limits";

// POST /shwerni-ai-agent/consent: the consent dialog's "أوافق وأبدأ". the session's account, or a
// guest by the agent's guest cookie (set here on a guest's first visit), accepts the current terms
// version (AI_AGENT_TERMS_VERSION), with its date; nothing is read from the body. the chat endpoint
// answers no message before it (chat/route.ts)
export async function POST(request: NextRequest) {
  const access = await chatsAccount(request, "anyone", "AiAgentConsent");
  if (!access.ok) return access.response;

  try {
    let owner: ChatOwner | null = access.account.owner;
    if (!owner) {
      // a guest's first visit: the guest cookie the chat endpoint reads from now on
      const guestId = newGuestId();
      (await cookies()).set(GUEST_COOKIE, guestId, guestCookieOptions());
      owner = { guestKey: guestKeyOf(guestId) };
    }
    await saveAgentConsent(owner, AI_AGENT_TERMS_VERSION);
    return chatsAnswer({ ok: true });
  } catch (error) {
    console.error(`[ai-agent] consent: ${errorLineOf(error)}`);
    return chatsFail("server_error", 500);
  }
}
