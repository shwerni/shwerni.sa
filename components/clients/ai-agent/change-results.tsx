"use client";
// React & Next
import { createContext, useContext } from "react";

// types
import type { ChangeResultNote, ConfirmChangeResult } from "@/lib/ai-agent/schemas";
import type { AgentUIMessage } from "@/types/ai-agent";

// the results of the consultant's typed «تأكيد» / «إلغاء», by change id (each typed reply carries
// its change's result as a data part): the change's card shows it as if its button was pressed
const ChangeResults = createContext<ReadonlyMap<string, ConfirmChangeResult>>(new Map());

/**
 * the typed results in the conversation, by change id
 * @param messages the conversation
 */
export function changeResultsOf(messages: AgentUIMessage[]): Map<string, ConfirmChangeResult> {
  const results = new Map<string, ConfirmChangeResult>();
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type !== "data-changeResult") continue;
      const note = (part as { data?: ChangeResultNote }).data;
      if (note?.changeId && typeof note.result?.ok === "boolean") results.set(note.changeId, note.result);
    }
  }
  return results;
}

export const ChangeResultsProvider = ChangeResults.Provider;

/**
 * a change's typed result, or null
 * @param changeId the card's change id
 */
export function useChangeResult(changeId: string | undefined): ConfirmChangeResult | null {
  const results = useContext(ChangeResults);
  return changeId ? (results.get(changeId) ?? null) : null;
}
