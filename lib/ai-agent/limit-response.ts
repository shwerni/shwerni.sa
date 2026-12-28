import "server-only";

// shwerni ai agent: the fixed replies no model writes. a limit (the daily messages, the per-user
// cost cap, the burst): MESSAGE_LIMIT_LINE and the customer service card, and for a guest the
// sign-in card first. the day's budget used up, or a failed model call: UNAVAILABLE_LINE and the
// customer service card. the cards are the same tool parts the agent's own tools produce
// (getSupport in every mode, showSignIn in guest mode), so the next request's sanitizer keeps them

// packages
import { randomUUID } from "node:crypto";
import { createUIMessageStream, createUIMessageStreamResponse, type UIMessageChunk } from "ai";

// constants
import {
  AGENT_LOGIN_URL,
  AGENT_REGISTER_URL,
  MESSAGE_LIMIT_LINE,
  SUPPORT_LABEL,
  SUPPORT_WHATSAPP,
  UNAVAILABLE_LINE,
} from "@/constants/ai-agent/copy";

// types
import type { AgentUIMessage } from "@/types/ai-agent";

// one piece of a fixed reply
type FixedPart = { text: string } | { card: "support" | "signIn" };

/**
 * a fixed reply's parts as stream chunks, inside one open step (no start or finish)
 * @param parts the lines and cards, in order
 */
export function fixedChunks(parts: FixedPart[]): UIMessageChunk[] {
  const chunks: UIMessageChunk[] = [];
  for (const part of parts) {
    if ("text" in part) {
      const id = randomUUID();
      chunks.push({ type: "text-start", id }, { type: "text-delta", id, delta: part.text }, { type: "text-end", id });
      continue;
    }
    const toolCallId = `${part.card}-${randomUUID()}`;
    if (part.card === "support") {
      chunks.push(
        { type: "tool-input-available", toolCallId, toolName: "getSupport", input: { reason: "other" } },
        { type: "tool-output-available", toolCallId, output: { url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" } },
      );
    } else {
      chunks.push(
        { type: "tool-input-available", toolCallId, toolName: "showSignIn", input: { reason: "booking" } },
        {
          type: "tool-output-available",
          toolCallId,
          output: { reason: "limit", loginUrl: AGENT_LOGIN_URL, registerUrl: AGENT_REGISTER_URL },
        },
      );
    }
  }
  return chunks;
}

// a whole fixed reply as a ui message stream
const fixedStream = (parts: FixedPart[]) =>
  createUIMessageStream<AgentUIMessage>({
    execute: ({ writer }) => {
      writer.write({ type: "start" });
      writer.write({ type: "start-step" });
      for (const chunk of fixedChunks(parts)) writer.write(chunk as never);
      writer.write({ type: "finish-step" });
      writer.write({ type: "finish" });
    },
  });

// the limit reply's parts: a guest gets the sign-in card first
const limitParts = (guest: boolean): FixedPart[] => [
  ...(guest ? [{ card: "signIn" } as const] : []),
  { text: MESSAGE_LIMIT_LINE },
  { card: "support" },
];

// the budget's and a failure's parts
export const UNAVAILABLE_PARTS: FixedPart[] = [{ text: UNAVAILABLE_LINE }, { card: "support" }];

/**
 * a limit's reply, as a ui message stream
 * @param guest the requester isn't signed in (the sign-in card too)
 */
export const limitStream = (guest = false) => fixedStream(limitParts(guest));

/**
 * a limit's reply, as the chat endpoint's response
 * @param guest the requester isn't signed in
 */
export const limitResponse = (guest = false): Response => createUIMessageStreamResponse({ stream: limitStream(guest) });

/**
 * the day's budget used up, or a failed model call: the unavailable line and the support card
 */
export const unavailableStream = () => fixedStream(UNAVAILABLE_PARTS);
