// shwerni ai agent: the opening message handed over from the website chat window's "احجز مع
// المساعد" (components/clients/bot) to the agent page, through this tab's sessionStorage. the page
// takes it once (it's cleared as it's read) and sends it as the client's first message. client-only

// constants
import { AI_AGENT_OPENING_KEY, AI_AGENT_OPENING_MINUTES, MAX_MESSAGE_CHARS } from "@/constants/ai-agent/limits";

type Opening = { at: number; text: string };

/**
 * keep the client's message for the agent page
 * @param text the client's last message in the chat window
 */
export function saveOpeningMessage(text: string) {
  const value = text.trim().slice(0, MAX_MESSAGE_CHARS);
  if (!value) return;
  try {
    sessionStorage.setItem(AI_AGENT_OPENING_KEY, JSON.stringify({ at: Date.now(), text: value } satisfies Opening));
  } catch {
    // blocked storage: the agent page opens empty
  }
}

/**
 * the kept message, once: cleared as it's read; null when there is none, it's older than
 * AI_AGENT_OPENING_MINUTES, or it can't be read
 */
export function takeOpeningMessage(): string | null {
  try {
    const raw = sessionStorage.getItem(AI_AGENT_OPENING_KEY);
    if (raw === null) return null;
    sessionStorage.removeItem(AI_AGENT_OPENING_KEY);
    const opening = JSON.parse(raw) as Partial<Opening>;
    if (typeof opening?.text !== "string" || typeof opening.at !== "number") return null;
    if (Date.now() - opening.at > AI_AGENT_OPENING_MINUTES * 60_000) return null;
    const text = opening.text.trim().slice(0, MAX_MESSAGE_CHARS);
    return text || null;
  } catch {
    return null;
  }
}
