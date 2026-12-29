"use client";
// React & Next
import { createContext, useContext } from "react";

// types
import type { ConfirmReviewResult, ReviewResultNote } from "@/lib/ai-agent/schemas";
import type { AgentUIMessage } from "@/types/ai-agent";

// the results of the client's typed «تأكيد» on a review card, by "oid:session" (each typed reply
// carries its result as a data part): the review card shows it as if its button was pressed
const ReviewResults = createContext<ReadonlyMap<string, ConfirmReviewResult>>(new Map());

/**
 * the typed review results in the conversation, by key
 * @param messages the conversation
 */
export function reviewResultsOf(messages: AgentUIMessage[]): Map<string, ConfirmReviewResult> {
  const results = new Map<string, ConfirmReviewResult>();
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type !== "data-reviewResult") continue;
      const note = (part as { data?: ReviewResultNote }).data;
      if (note?.key && typeof note.result?.ok === "boolean") results.set(note.key, note.result);
    }
  }
  return results;
}

export const ReviewResultsProvider = ReviewResults.Provider;

/**
 * a review card's typed result, or null
 * @param key the card's "oid:session"
 */
export function useReviewResult(key: string): ConfirmReviewResult | null {
  return useContext(ReviewResults).get(key) ?? null;
}
