// packages
import type { ChatStatus } from "ai";

// components
import { UserBubble } from "@/components/clients/ai-agent/user-bubble";
import { ErrorState } from "@/components/clients/ai-agent/error-state";
import { TypingIndicator } from "@/components/clients/ai-agent/typing-indicator";
import { AssistantMessage, AssistantShell } from "@/components/clients/ai-agent/assistant-message";
import { ChangeResultsProvider, changeResultsOf } from "@/components/clients/ai-agent/change-results";
import { ReviewResultsProvider, reviewResultsOf } from "@/components/clients/ai-agent/review-results";

// constants
import { AGENT_ERRORS } from "@/constants/ai-agent/copy";

// types
import type { AgentUIMessage } from "@/types/ai-agent";

// props
interface Props {
  messages: AgentUIMessage[];
  status: ChatStatus;
  error: Error | undefined;
  onSend: (text: string) => void;
  onRetry: () => void;
}

// a client message's text
const textOf = (message: AgentUIMessage) =>
  message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");

// the endpoint's error code (its json body or the stream's error text) to the copy
function errorCopy(error: Error): string {
  const code = /rate_limited|invalid_input/.exec(error.message)?.[0] as keyof typeof AGENT_ERRORS | undefined;
  return AGENT_ERRORS[code ?? "server_error"];
}

// the conversation: client bubbles, assistant replies, the typing dots while waiting, the error
export function MessageList({ messages, status, error, onSend, onRetry }: Props) {
  const busy = status === "submitted" || status === "streaming";
  const last = messages[messages.length - 1];

  return (
    <ChangeResultsProvider value={changeResultsOf(messages)}>
      <ReviewResultsProvider value={reviewResultsOf(messages)}>
        {messages.map((m, i) =>
          m.role === "user" ? (
            <UserBubble key={m.id} text={textOf(m)} />
          ) : (
            <AssistantMessage
              key={m.id}
              message={m}
              running={busy && i === messages.length - 1}
              onSend={onSend}
              disabled={busy}
            />
          ),
        )}

        {/* sent, no reply message yet */}
        {busy && last?.role === "user" && (
          <AssistantShell>
            <TypingIndicator />
          </AssistantShell>
        )}

        {status === "error" && error && <ErrorState message={errorCopy(error)} onRetry={onRetry} />}
      </ReviewResultsProvider>
    </ChangeResultsProvider>
  );
}
