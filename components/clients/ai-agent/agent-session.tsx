"use client";
// React & Next
import { createContext, useContext } from "react";

// constants
import { AI_AGENT_RESTORE_KEY, AI_AGENT_RESTORE_MINUTES, MAX_HISTORY_MESSAGES } from "@/constants/ai-agent/limits";

// types
import type { AgentUIMessage } from "@/types/ai-agent";

// the page's session, as the cards need it: signed in or not (the page reads the session on the
// server; the chat endpoint decides the mode itself), and how to keep the conversation while the
// client goes to sign in
type AgentSession = {
  signedIn: boolean;
  saveForSignIn: () => void;
};

export const AgentSessionContext = createContext<AgentSession>({ signedIn: false, saveForSignIn: () => {} });

export const useAgentSession = () => useContext(AgentSessionContext);

// what the tab keeps while the client signs in
type Saved = { at: number; messages: AgentUIMessage[] };

/**
 * keep the conversation in this tab's sessionStorage (the last MAX_HISTORY_MESSAGES, the same
 * history the endpoint reads) before the sign-in pages
 * @param messages the conversation
 */
export function saveConversation(messages: AgentUIMessage[]) {
  try {
    const saved: Saved = { at: Date.now(), messages: messages.slice(-MAX_HISTORY_MESSAGES) };
    sessionStorage.setItem(AI_AGENT_RESTORE_KEY, JSON.stringify(saved));
  } catch {
    // storage full or blocked: the client starts a new conversation after signing in
  }
}

/**
 * the kept conversation, once: it is removed as it's read, and ignored after
 * AI_AGENT_RESTORE_MINUTES. the endpoint checks every message again, so this only checks the shape
 */
export function takeSavedConversation(): AgentUIMessage[] | null {
  try {
    const raw = sessionStorage.getItem(AI_AGENT_RESTORE_KEY);
    sessionStorage.removeItem(AI_AGENT_RESTORE_KEY);
    if (!raw) return null;

    const saved = JSON.parse(raw) as Partial<Saved>;
    if (typeof saved.at !== "number" || Date.now() - saved.at > AI_AGENT_RESTORE_MINUTES * 60_000) return null;
    if (!Array.isArray(saved.messages)) return null;

    const messages = saved.messages.filter(
      (m): m is AgentUIMessage =>
        !!m &&
        typeof m.id === "string" &&
        (m.role === "user" || m.role === "assistant") &&
        Array.isArray(m.parts),
    );
    return messages.length > 0 ? messages.slice(-MAX_HISTORY_MESSAGES) : null;
  } catch {
    return null;
  }
}
