import "server-only";

// shwerni ai agent: the fixed replies no model writes. a limit (the daily messages, the per-user
// cost cap, the burst): MESSAGE_LIMIT_LINE and the customer service card; a signed-in account
// gets the reason's line above it (not the burst), a guest the sign-in card first. the day's budget used up, or a failed model call: UNAVAILABLE_LINE and the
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
  limitLine,
  SUPPORT_LABEL,
  SUPPORT_WHATSAPP,
  UNAVAILABLE_LINE,
} from "@/constants/ai-agent/copy";

// types
import type { ChangeResultNote, ReviewResultNote } from "@/lib/ai-agent/schemas";
import type { AgentUIMessage } from "@/types/ai-agent";

// one piece of a fixed reply: a line, a card, a typed change's or review's result (a data part the
// page's change or review card reads; the history sanitizer drops it), or the consent's mark (a
// data part: the page opens the consent dialog again)
export type FixedPart =
  | { text: string }
  | { card: "support" | "signIn" }
  | { changeResult: ChangeResultNote }
  | { reviewResult: ReviewResultNote }
  | { consentRequired: true };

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
    if ("changeResult" in part) {
      chunks.push({ type: "data-changeResult", data: part.changeResult } as UIMessageChunk);
      continue;
    }
    if ("reviewResult" in part) {
      chunks.push({ type: "data-reviewResult", data: part.reviewResult } as UIMessageChunk);
      continue;
    }
    if ("consentRequired" in part) {
      chunks.push({ type: "data-consentRequired", data: {} } as UIMessageChunk);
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
export const fixedStream = (parts: FixedPart[]) =>
  createUIMessageStream<AgentUIMessage>({
    execute: ({ writer }) => {
      writer.write({ type: "start" });
      writer.write({ type: "start-step" });
      for (const chunk of fixedChunks(parts)) writer.write(chunk as never);
      writer.write({ type: "finish-step" });
      writer.write({ type: "finish" });
    },
  });

// the limit reply's parts: a guest gets the sign-in card first (its title is the reason); a
// signed-in account the reason's line above the support line, when the limit has one
const limitParts = (guest: boolean, reason: string | null): FixedPart[] => [
  ...(guest ? [{ card: "signIn" } as const] : []),
  { text: !guest && reason ? limitLine(reason) : MESSAGE_LIMIT_LINE },
  { card: "support" },
];

// the budget's and a failure's parts
export const UNAVAILABLE_PARTS: FixedPart[] = [{ text: UNAVAILABLE_LINE }, { card: "support" }];

/**
 * a limit's reply, as a ui message stream
 * @param guest the requester isn't signed in (the sign-in card too)
 * @param reason a signed-in account's reason line (LIMIT_REASONS), or null (the burst: none)
 */
export const limitStream = (guest = false, reason: string | null = null) => fixedStream(limitParts(guest, reason));

/**
 * a limit's reply, as the chat endpoint's response
 * @param guest the requester isn't signed in
 * @param reason a signed-in account's reason line, or null
 */
export const limitResponse = (guest = false, reason: string | null = null): Response =>
  createUIMessageStreamResponse({ stream: limitStream(guest, reason) });

/**
 * the day's budget used up, or a failed model call: the unavailable line and the support card
 */
export const unavailableStream = () => fixedStream(UNAVAILABLE_PARTS);
