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
import { MessageList } from "@/components/clients/ai-agent/message-list";
import {
  AgentSessionContext,
  saveConversation,
  takeSavedConversation,
} from "@/components/clients/ai-agent/agent-session";
import { takeOpeningMessage } from "@/components/clients/ai-agent/opening-message";

// hooks
import { useAutoScroll } from "@/hooks/use-auto-scroll";

// constants
import { AGENT_TITLE, CHAT_SIDEBAR } from "@/constants/ai-agent/copy";
import {
  AI_AGENT_CONSENT_LATER_KEY,
  AI_AGENT_CONVERSATION_HEADER,
  MAX_HISTORY_MESSAGES,
  MAX_MESSAGE_CHARS,
} from "@/constants/ai-agent/limits";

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

// the chat endpoint. not saved: the last MAX_HISTORY_MESSAGES messages (the server trims again).
// saved: the new message and the conversation's id, the server holds the history; a new saved
// conversation sends the tab's conversation so far once, as its opening history. the endpoint sends
// the conversation's id back in a header
const transport = new DefaultChatTransport<AgentUIMessage>({
  api: "/shwerni-ai-agent/chat",
  prepareSendMessagesRequest: ({ id, messages, body }) => {
    const saved = body as Partial<SavingBody> | undefined;
    if (!saved?.saving) return { body: { id, messages: messages.slice(-MAX_HISTORY_MESSAGES) } };
    const message = messages[messages.length - 1];
    return {
      body: saved.conversationId
        ? { conversationId: saved.conversationId, message }
        : { message, opening: messages.slice(0, -1).slice(-(MAX_HISTORY_MESSAGES - 1)) },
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

// "ليس الآن" in this tab
const consentLater = () => {
  try {
    return sessionStorage.getItem(AI_AGENT_CONSENT_LATER_KEY) === "1";
  } catch {
    return false;
  }
};
const rememberConsentLater = () => {
  try {
    sessionStorage.setItem(AI_AGENT_CONSENT_LATER_KEY, "1");
  } catch {
    // blocked storage: the dialog opens again on the next load
  }
};

// props
interface Props {
  // the page's session (the sign-in card hides once signed in)
  signedIn: boolean;
  // the page's mode, for the empty state only; the endpoint decides the mode of every message
  mode: AgentMode;
  // a signed-in client or consultant: the saved chats, and whether the terms are accepted. null
  // for a guest and other accounts (no sidebar, nothing saved)
  chats: { consent: boolean } | null;
}

// the shwerni ai agent page: empty state, the conversation, the sticky composer, and for a signed-in
// client or consultant the saved chats' sidebar and consent
export function AgentChat({ signedIn, mode, chats }: Props) {
  const [consent, setConsent] = useState(chats?.consent === true);
  // the consent dialog opens by itself once, unless "ليس الآن" in this tab
  const [consentOpen, setConsentOpen] = useState(() => !!chats && !chats.consent && !consentLater());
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

  // a turn ended: the sidebar's order may have moved
  const { messages, sendMessage, status, stop, regenerate, error, clearError, setMessages } =
    useChat<AgentUIMessage>({ transport, onFinish: () => setRefreshKey((key) => key + 1) });
  const { ref, toBottom } = useAutoScroll<HTMLDivElement>();

  const busy = status === "submitted" || status === "streaming";

  // what each request says about the saved chat (prepareSendMessagesRequest)
  const saving = useMemo<SavingBody>(
    () => ({ saving: consent && !!chats, conversationId }),
    [consent, chats, conversationId],
  );

  // back from signing in: the conversation kept before the sign-in pages, once (it's cleared as
  // it's read)
  useEffect(() => {
    const saved = takeSavedConversation();
    if (!saved) return;
    setMessages(saved);
    // the restored conversation wins over a chat window's opening message
    takeOpeningMessage();
  }, [setMessages]);

  // the sign-in card's links keep the conversation first
  const session = useMemo(
    () => ({ signedIn, saveForSignIn: () => saveConversation(messages) }),
    [signedIn, messages],
  );

  // every chip and card button goes through here: a normal client message
  const send = useCallback(
    (text: string) => {
      const value = text.trim().slice(0, MAX_MESSAGE_CHARS);
      if (!value || busy) return;
      if (error) clearError();
      void sendMessage({ text: value }, { body: saving });
      toBottom();
    },
    [busy, error, clearError, sendMessage, toBottom, saving],
  );

  // from the website chat window's "احجز مع المساعد": its message, sent once as the first one (it's
  // cleared as it's read; a conversation restored from the sign-in pages clears it above)
  useEffect(() => {
    if (messages.length > 0) return;
    const opening = takeOpeningMessage();
    if (opening) send(opening);
  }, [messages.length, send]);

  // the failed turn again (a partial reply is dropped first; a saved chat replaces its unanswered
  // client message)
  const retry = useCallback(() => {
    clearError();
    void regenerate({ body: saving });
  }, [clearError, regenerate, saving]);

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

  // the consent: from now on the chat is saved, as a new conversation (with the tab's so far)
  const accepted = useCallback(() => {
    setConversationId(null);
    setConsent(true);
    setConsentOpen(false);
  }, []);

  const consentChange = useCallback((open: boolean) => {
    if (!open) rememberConsentLater();
    setConsentOpen(open);
  }, []);

  return (
    <div className="flex h-dvh bg-white">
      {/* the tab title, only once the preview is unlocked (react hoists it into the head) */}
      <title>{`${AGENT_TITLE} | شاورني`}</title>

      {chats && (
        <>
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
          <ConsentDialog open={consentOpen} onOpenChange={consentChange} onAccepted={accepted} />
        </>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            {chats && (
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

        <Composer busy={busy} onSend={send} onStop={() => void stop()} />
      </div>
    </div>
  );
}
