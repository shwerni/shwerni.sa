// React & Next
import type { NextRequest } from "next/server";

// prisma data
import { saveAgentConsent } from "@/data/ai-agent/conversations";

// lib
import { errorLineOf } from "@/lib/ai-agent/usage";
import { chatsAccount, chatsAnswer, chatsFail } from "@/lib/ai-agent/chats-access";

// constants
import { AI_AGENT_TERMS_VERSION } from "@/constants/ai-agent/limits";

// POST /shwerni-ai-agent/consent: the consent dialog's "أوافق". the session's account accepts the
// current terms version (AI_AGENT_TERMS_VERSION), with its date; nothing is read from the body.
// from then on its chats are saved (chat/route.ts)
export async function POST(request: NextRequest) {
  const access = await chatsAccount(request, "AiAgentConsent");
  if (!access.ok) return access.response;

  try {
    await saveAgentConsent(access.account.userId, AI_AGENT_TERMS_VERSION);
    return chatsAnswer({ ok: true });
  } catch (error) {
    console.error(`[ai-agent] consent: ${errorLineOf(error)}`);
    return chatsFail("server_error", 500);
  }
}
