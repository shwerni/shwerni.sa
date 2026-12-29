// React & Next
import type { NextRequest } from "next/server";

// prisma data
import { listConversations } from "@/data/ai-agent/conversations";

// lib
import { errorLineOf } from "@/lib/ai-agent/usage";
import { chatsAccount, chatsAnswer, chatsFail, ownedChats } from "@/lib/ai-agent/chats-access";

// constants
import { AI_AGENT_LIST_CHATS, AI_AGENT_SIDEBAR_CHATS } from "@/constants/ai-agent/limits";

// GET /shwerni-ai-agent/chats: the sidebar's chats, the session account's in its mode, the latest
// first: AI_AGENT_SIDEBAR_CHATS and whether there are more, or with ?all=1 up to AI_AGENT_LIST_CHATS.
// each is its id, its topic (set by code, never the client's text) and when it last moved. an
// account's only: a guest has no list (401)
export async function GET(request: NextRequest) {
  const access = await chatsAccount(request, "account");
  if (!access.ok) return access.response;
  const { owner, mode } = ownedChats(access.account);
  const userId = owner.userId as string;

  const all = request.nextUrl.searchParams.get("all") === "1";
  const size = all ? AI_AGENT_LIST_CHATS : AI_AGENT_SIDEBAR_CHATS;

  try {
    const rows = await listConversations(userId, mode, size + 1);
    return chatsAnswer({
      ok: true,
      chats: rows.slice(0, size).map((row) => ({ id: row.id, topic: row.topic, updatedAt: row.updatedAt.toISOString() })),
      more: rows.length > size,
    });
  } catch (error) {
    console.error(`[ai-agent] chats: ${errorLineOf(error)}`);
    return chatsFail("server_error", 500);
  }
}
