// React & Next
import type { NextRequest } from "next/server";

// prisma data
import { deleteConversation, getConversationMessages, getOwnConversation } from "@/data/ai-agent/conversations";

// lib
import { errorLineOf } from "@/lib/ai-agent/usage";
import { chatsAccount, chatsAnswer, chatsFail, ownedChats } from "@/lib/ai-agent/chats-access";
import { forReopen, storedMessages } from "@/lib/ai-agent/conversation";
import { conversationIdSchema } from "@/lib/ai-agent/messages";

// constants
import { AI_AGENT_REOPEN_MESSAGES } from "@/constants/ai-agent/limits";

type Props = { params: Promise<{ id: string }> };

// GET /shwerni-ai-agent/chats/<id>: reopen one of the session account's chats (its mode's): its
// latest messages, each part checked again with this mode's tool schemas. another account's id
// answers exactly like a missing one. an account's only: a guest sees just the tab's current chat
// and never reopens one (401)
export async function GET(request: NextRequest, { params }: Props) {
  const access = await chatsAccount(request, "account");
  if (!access.ok) return access.response;
  const { owner, mode, tools } = ownedChats(access.account);

  const id = conversationIdSchema.safeParse((await params).id);
  if (!id.success) return chatsFail("not_found", 404);

  try {
    const conversation = await getOwnConversation(id.data, owner, mode);
    if (!conversation) return chatsFail("not_found", 404);
    const rows = await getConversationMessages(conversation.id, owner, AI_AGENT_REOPEN_MESSAGES);
    return chatsAnswer({ ok: true, id: conversation.id, messages: forReopen(storedMessages(rows, tools)) });
  } catch (error) {
    console.error(`[ai-agent] chat open: ${errorLineOf(error)}`);
    return chatsFail("server_error", 500);
  }
}

// DELETE /shwerni-ai-agent/chats/<id>: delete one of the session owner's chats and its messages (a
// real delete): an account's in its mode, or a guest's current chat by its guest key. another
// owner's id answers exactly like a missing one
export async function DELETE(request: NextRequest, { params }: Props) {
  const access = await chatsAccount(request, "owner", "AiAgentChatDelete");
  if (!access.ok) return access.response;
  const { owner, mode } = ownedChats(access.account);

  const id = conversationIdSchema.safeParse((await params).id);
  if (!id.success) return chatsFail("not_found", 404);

  try {
    if (!(await deleteConversation(id.data, owner, mode))) return chatsFail("not_found", 404);
    return chatsAnswer({ ok: true });
  } catch (error) {
    console.error(`[ai-agent] chat delete: ${errorLineOf(error)}`);
    return chatsFail("server_error", 500);
  }
}
