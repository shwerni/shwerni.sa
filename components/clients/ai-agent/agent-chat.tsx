"use client";
// React & Next
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

// packages
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";

// components
import { ChatSidebar } from "@/components/clients/ai-agent/chat-sidebar";
import { Composer } from "@/components/clients/ai-agent/composer";
import { ConsentDialog } from "@/components/clients/ai-agent/consent-dialog";
import { EmptyState } from "@/components/clients/ai-agent/empty-state";
import { GuestChatDelete } from "@/components/clients/ai-agent/guest-chat-delete";
import { MessageList } from "@/components/clients/ai-agent/message-list";
import {
  AgentSessionContext,
  hasSavedConversation,
  saveConversation,
  takeSavedConversation,
  type RestoredConversation,
} from "@/components/clients/ai-agent/agent-session";
import { takeOpeningMessage } from "@/components/clients/ai-agent/opening-message";

// hooks
import { useAutoScroll } from "@/hooks/use-auto-scroll";

// constants
import { AGENT_TITLE, CHAT_SIDEBAR } from "@/constants/ai-agent/copy";
import { AI_AGENT_CONVERSATION_HEADER, AI_AGENT_HISTORY_MAX_MESSAGES, MAX_MESSAGE_CHARS } from "@/constants/ai-agent/limits";

// types
import type { AgentUIMessage } from "@/types/ai-agent";
import type { AgentMode } from "@/lib/ai-agent/schemas";

// icons
import { House, MessagesSquare, SquarePen } from "lucide-react";

// styles
import "@/styles/ai-agent.css";

// what the page tells the transport on each request: saving or not, and the saved conversation
type SavingBody = { saving: boolean; conversationId: string | null };

// set by the page while it is open: the conversation id the endpoint sends back
let onConversation: ((id: string) => void) | null = null;

// the chat endpoint. not saved: the whole conversation, up to AI_AGENT_HISTORY_MAX_MESSAGES (the
// server trims again). saved: the new message and the conversation's id, the server holds the
// history; a new saved conversation sends the tab's conversation so far once, as its opening
// history. the endpoint sends the conversation's id back in a header
const transport = new DefaultChatTransport<AgentUIMessage>({
  api: "/shwerni-ai-agent/chat",
  prepareSendMessagesRequest: ({ id, messages, body }) => {
    const saved = body as Partial<SavingBody> | undefined;
    if (!saved?.saving) return { body: { id, messages: messages.slice(-AI_AGENT_HISTORY_MAX_MESSAGES) } };
    const message = messages[messages.length - 1];
    return {
      body: saved.conversationId
        ? { conversationId: saved.conversationId, message }
        : { message, opening: messages.slice(0, -1).slice(-(AI_AGENT_HISTORY_MAX_MESSAGES - 1)) },
    };
  },
  fetch: async (input, init) => {
    const response = await fetch(input, init);
    const id = response.headers.get(AI_AGENT_CONVERSATION_HEADER);
    if (id) onConversation?.(id);
    return response;
  },
});

// a reopened chat, as the endpoint sends it
async function loadChat(id: string): Promise<AgentUIMessage[] | null> {
  try {
    const response = await fetch(`/shwerni-ai-agent/chats/${encodeURIComponent(id)}`, { cache: "no-store" });
    const data = (await response.json()) as { ok?: boolean; messages?: AgentUIMessage[] };
    return data?.ok === true && Array.isArray(data.messages) ? data.messages : null;
  } catch {
    return null;
  }
}

// back from signing in: the tab's guest chat becomes the account's (and, when the guest accepted
// the current terms, the account's consent is recorded); null when it couldn't move
async function claimChat(id: string): Promise<{ consent: boolean } | null> {
  try {
    const response = await fetch("/shwerni-ai-agent/chats/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: id }),
    });
    const data = (await response.json()) as { ok?: boolean; consent?: boolean };
    return data?.ok === true ? { consent: data.consent === true } : null;
  } catch {
    return null;
  }
}

/**
 * what a kept conversation goes on as: a guest who came back still a guest keeps its saved chat; a
 * client or consultant gets the guest chat moved to the account (with the guest's consent); anything
 * else goes on as a new saved chat (the tab's messages are its opening history)
 * @param kept the conversation kept before the sign-in pages, or null
 * @param saving where the page saves chats
 */
async function restoredChat(
  kept: RestoredConversation | null,
  saving: "account" | "guest" | null,
): Promise<{ conversationId: string | null; consent: boolean }> {
  const id = kept?.conversationId ?? null;
  if (!id) return { conversationId: null, consent: false };
  if (saving === "guest") return { conversationId: id, consent: false };
  if (saving !== "account") return { conversationId: null, consent: false };
  const claimed = await claimChat(id);
  return claimed ? { conversationId: id, consent: claimed.consent } : { conversationId: null, consent: false };
}

// props
interface Props {
  // the page's session (the sign-in card hides once signed in)
  signedIn: boolean;
  // the page's mode, for the empty state only; the endpoint decides the mode of every message
  mode: AgentMode;
  // the current terms are accepted (the account's or the guest's): nothing is sent before
  consent: boolean;
  // where the chats are saved: a client's or a consultant's account (the sidebar), a guest's key
  // (the current chat only, with its delete), or nowhere (another account)
  saving: "account" | "guest" | null;
}

// the shwerni ai agent page: empty state, the conversation, the sticky composer, the consent every
// visitor accepts before the first message, for a signed-in client or consultant the saved chats'
// sidebar, and for a guest the current chat's delete
export function AgentChat({ signedIn, mode, consent: accepted, saving }: Props) {
  const [consent, setConsent] = useState(accepted);
  // the consent dialog opens before the first message, unless a kept conversation is being restored
  // (a guest chat moved after sign-in brings its consent: the restore opens it otherwise)
  const [consentOpen, setConsentOpen] = useState(() => !accepted && !hasSavedConversation());
  const [sheetOpen, setSheetOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // the endpoint started a saved conversation: its id for the next message
  useEffect(() => {
    onConversation = setConversationId;
    return () => {
      onConversation = null;
    };
  }, []);

  // a turn ended: the sidebar's order may have moved. the endpoint refused a message without the
  // current consent (its fixed reply carries a mark): the dialog again
  const { messages, sendMessage, status, stop, regenerate, error, clearError, setMessages } =
    useChat<AgentUIMessage>({
      transport,
      onFinish: () => setRefreshKey((key) => key + 1),
      onData: (part) => {
        if (part.type !== "data-consentRequired") return;
        setConsent(false);
        setConsentOpen(true);
      },
    });
  const { ref, toBottom } = useAutoScroll<HTMLDivElement>();

  const busy = status === "submitted" || status === "streaming";

  // what each request says about the saved chat (prepareSendMessagesRequest)
  const body = useMemo<SavingBody>(() => ({ saving: saving !== null, conversationId }), [saving, conversationId]);

  // back from signing in (or from the sign-in pages without signing in): the conversation kept
  // before them, once (it's cleared as it's read). a guest's saved chat moves to the account and
  // goes on as its saved chat; one that can't move goes on as a new saved chat (the tab's messages
  // are its opening history). a guest who came back still a guest goes on with the same chat
  useEffect(() => {
    const kept = takeSavedConversation();
    if (kept) {
      setMessages(kept.messages);
      // the restored conversation wins over a chat window's opening message
      takeOpeningMessage();
    }
    // the consent dialog waited for this (a moved chat may bring the account's consent)
    void restoredChat(kept, saving).then((next) => {
      if (next.conversationId) {
        setConversationId(next.conversationId);
        setRefreshKey((key) => key + 1);
      }
      if (next.consent) {
        setConsent(true);
        setConsentOpen(false);
      } else if (!accepted) setConsentOpen(true);
    });
  }, [setMessages, saving, accepted]);

  // the sign-in card's links keep the conversation (and its saved id) first
  const session = useMemo(
    () => ({ signedIn, saveForSignIn: () => saveConversation(messages, conversationId) }),
    [signedIn, messages, conversationId],
  );

  // a client message, once the consent is accepted
  const deliver = useCallback(
    (text: string) => {
      const value = text.trim().slice(0, MAX_MESSAGE_CHARS);
      if (!value || busy) return;
      if (error) clearError();
      void sendMessage({ text: value }, { body });
      toBottom();
    },
    [busy, error, clearError, sendMessage, toBottom, body],
  );

  // every chip and card button goes through here: a normal client message (none before the
  // consent: the dialog again)
  const send = useCallback(
    (text: string) => {
      if (!consent) return setConsentOpen(true);
      deliver(text);
    },
    [consent, deliver],
  );

  // from the website chat window's "احجز مع المساعد": its message, sent once as the first one, once
  // the consent is accepted (it's cleared as it's read; a conversation restored from the sign-in
  // pages clears it above)
  useEffect(() => {
    if (!consent || messages.length > 0) return;
    const opening = takeOpeningMessage();
    if (opening) deliver(opening);
  }, [consent, messages.length, deliver]);

  // the failed turn again (a partial reply is dropped first; a saved chat replaces its unanswered
  // client message)
  const retry = useCallback(() => {
    clearError();
    void regenerate({ body });
  }, [clearError, regenerate, body]);

  // a new conversation (a saved one starts with its first message)
  const reset = useCallback(() => {
    if (busy) void stop();
    clearError();
    setMessages([]);
    setConversationId(null);
  }, [busy, stop, clearError, setMessages]);

  // a saved chat from the sidebar: its messages, and its id for the next message
  const openChat = useCallback(
    async (id: string) => {
      const loaded = await loadChat(id);
      if (!loaded) return false;
      if (busy) void stop();
      clearError();
      setMessages(loaded);
      setConversationId(id);
      toBottom();
      return true;
    },
    [busy, stop, clearError, setMessages, toBottom],
  );

  // the open chat was deleted: a new one
  const deleted = useCallback(
    (id: string) => {
      if (conversationId === id) reset();
    },
    [conversationId, reset],
  );

  // the consent: from now on the chat is saved (a conversation already saved goes on)
  const consented = useCallback(() => {
    setConsent(true);
    setConsentOpen(false);
  }, []);

  return (
    <div className="flex h-dvh bg-white">
      {/* the tab title, only once the preview is unlocked (react hoists it into the head) */}
      <title>{`${AGENT_TITLE} | شاورني`}</title>

      {saving === "account" && (
        <ChatSidebar
          consent={consent}
          current={conversationId}
          refreshKey={refreshKey}
          sheetOpen={sheetOpen}
          onSheetOpenChange={setSheetOpen}
          onNew={reset}
          onOpen={openChat}
          onDeleted={deleted}
          onEnable={() => setConsentOpen(true)}
        />
      )}
      <ConsentDialog open={consentOpen} guest={!signedIn} onAccepted={consented} />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            {saving === "account" && (
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                aria-label={CHAT_SIDEBAR.open}
                className="flex size-9 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-50 md:hidden"
              >
                <MessagesSquare className="size-4.5" strokeWidth={1.5} />
              </button>
            )}
            <Image src="/svg/shwerni-logo-icon.svg" alt="" width={22} height={22} />
            <span className="text-sm font-semibold text-slate-800">{AGENT_TITLE}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {/* a guest's current saved chat: its delete (a guest has no chat list) */}
            {saving === "guest" && conversationId && (
              <GuestChatDelete conversationId={conversationId} onDeleted={reset} />
            )}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={reset}
                aria-label="محادثة جديدة"
                className="flex size-9 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-50"
              >
                <SquarePen className="size-4.5" strokeWidth={1.5} />
              </button>
            )}
            {/* back to the website's home (title: the hover tooltip on desktop) */}
            <Link
              href="/"
              aria-label="الرئيسية"
              title="الرئيسية"
              className="flex size-9 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-50"
            >
              <House className="size-4.5" strokeWidth={1.5} />
            </Link>
          </div>
        </header>

        {/* conversation (its first child is what the auto-scroll follows) */}
        <div ref={ref} className="flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-6 px-4 py-4">
            {messages.length === 0 ? (
              <EmptyState consultant={mode === "consultant"} onPick={send} />
            ) : (
              <AgentSessionContext.Provider value={session}>
                <MessageList messages={messages} status={status} error={error} onSend={send} onRetry={retry} />
              </AgentSessionContext.Provider>
            )}
          </div>
        </div>

        <Composer busy={busy} disabled={!consent} onSend={send} onStop={() => void stop()} />
      </div>
    </div>
  );
}
