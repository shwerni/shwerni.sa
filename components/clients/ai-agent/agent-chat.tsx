"use client";
// React & Next
import Image from "next/image";
import { useCallback, useEffect, useMemo } from "react";

// packages
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";

// components
import { Composer } from "@/components/clients/ai-agent/composer";
import { EmptyState } from "@/components/clients/ai-agent/empty-state";
import { MessageList } from "@/components/clients/ai-agent/message-list";
import {
  AgentSessionContext,
  saveConversation,
  takeSavedConversation,
} from "@/components/clients/ai-agent/agent-session";

// hooks
import { useAutoScroll } from "@/hooks/use-auto-scroll";

// constants
import { AGENT_TITLE } from "@/constants/ai-agent/copy";
import { MAX_HISTORY_MESSAGES, MAX_MESSAGE_CHARS } from "@/constants/ai-agent/limits";

// types
import type { AgentUIMessage } from "@/types/ai-agent";
import type { AgentMode } from "@/lib/ai-agent/schemas";

// icons
import { SquarePen } from "lucide-react";

// styles
import "@/styles/ai-agent.css";

// the chat endpoint, with the last MAX_HISTORY_MESSAGES messages only (the server trims again)
const transport = new DefaultChatTransport<AgentUIMessage>({
  api: "/shwerni-ai-agent/chat",
  prepareSendMessagesRequest: ({ id, messages }) => ({
    body: { id, messages: messages.slice(-MAX_HISTORY_MESSAGES) },
  }),
});

// props
interface Props {
  // the page's session (the sign-in card hides once signed in)
  signedIn: boolean;
  // the page's mode, for the empty state only; the endpoint decides the mode of every message
  mode: AgentMode;
}

// the shwerni ai agent page: empty state, the conversation, the sticky composer
export function AgentChat({ signedIn, mode }: Props) {
  const { messages, sendMessage, status, stop, regenerate, error, clearError, setMessages } =
    useChat<AgentUIMessage>({ transport });
  const { ref, toBottom } = useAutoScroll<HTMLDivElement>();

  const busy = status === "submitted" || status === "streaming";

  // back from signing in: the conversation kept before the sign-in pages, once (it's cleared as
  // it's read)
  useEffect(() => {
    const saved = takeSavedConversation();
    if (saved) setMessages(saved);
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
      void sendMessage({ text: value });
      toBottom();
    },
    [busy, error, clearError, sendMessage, toBottom],
  );

  // the failed turn again (a partial reply is dropped first)
  const retry = useCallback(() => {
    clearError();
    void regenerate();
  }, [clearError, regenerate]);

  // a new conversation
  const reset = useCallback(() => {
    if (busy) void stop();
    clearError();
    setMessages([]);
  }, [busy, stop, clearError, setMessages]);

  return (
    <div className="flex h-dvh flex-col bg-white">
      {/* the tab title, only once the preview is unlocked (react hoists it into the head) */}
      <title>{`${AGENT_TITLE} | شاورني`}</title>

      {/* top bar */}
      <header className="flex h-14 shrink-0 items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <Image src="/svg/shwerni-logo-icon.svg" alt="" width={22} height={22} />
          <span className="text-sm font-semibold text-slate-800">{AGENT_TITLE}</span>
        </div>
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
  );
}
