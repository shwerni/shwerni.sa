import "server-only";

// shwerni ai agent: what searchConsultants knows beyond the candidates: how often each consultant
// was shown lately (exposure balance, no personal data: cids and counts only) and who this
// conversation already showed (never shown twice)

// packages
import type { ModelMessage } from "ai";

// prisma data
import { getAgentRecentShows } from "@/data/ai-agent/consultants";

// constants
import { EXPOSURE_CACHE_MINUTES, EXPOSURE_DAYS, VISIBLE_CONSULTANT_CARDS } from "@/constants/ai-agent/limits";

// lib
import { errorLineOf } from "@/lib/ai-agent/usage";

// the counts of this server instance, read again after EXPOSURE_CACHE_MINUTES
let cached: { at: number; shows: Map<number, number> } | null = null;

/**
 * each consultant's recent shows (getAgentRecentShows), cached per instance. a failed read counts
 * as none: the search never fails on it
 * @param now the time in ms (tests pass their own)
 */
export async function recentShows(now = Date.now()): Promise<Map<number, number>> {
  if (cached && now - cached.at < EXPOSURE_CACHE_MINUTES * 60_000) return cached.shows;
  try {
    const rows = await getAgentRecentShows(EXPOSURE_DAYS, VISIBLE_CONSULTANT_CARDS);
    cached = { at: now, shows: new Map(rows.map((r) => [Number(r.cid), Number(r.shows)])) };
    return cached.shows;
  } catch (error) {
    console.error(`[ai-agent] recent shows: ${errorLineOf(error)}`);
    return new Map();
  }
}

// tests only: forget the cached counts
export function clearRecentShows() {
  cached = null;
}

// the cids of a searchConsultants result as the model read it (toModelOutput: consultants, more)
function cidsOf(value: unknown): number[] {
  if (!value || typeof value !== "object") return [];
  const v = value as { consultants?: unknown; more?: unknown };
  return [v.consultants, v.more]
    .flatMap((list) => (Array.isArray(list) ? list : []))
    .map((c) => (c && typeof c === "object" ? (c as { cid?: unknown }).cid : null))
    .filter((cid): cid is number => typeof cid === "number" && Number.isInteger(cid));
}

/**
 * the consultants this conversation already showed: every searchConsultants result in the messages
 * the model was given (the history the server checked, plus this reply's earlier steps), the cards
 * behind «اقتراحات أكثر» included
 * @param messages the tool call's messages (the sdk's execute options)
 */
export function shownConsultants(messages: ModelMessage[] | undefined): Set<number> {
  const shown = new Set<number>();
  for (const message of messages ?? []) {
    if (!Array.isArray(message.content)) continue;
    for (const part of message.content) {
      if (part.type !== "tool-result" || part.toolName !== "searchConsultants") continue;
      const output = part.output as { type?: string; value?: unknown };
      if (output?.type === "json") for (const cid of cidsOf(output.value)) shown.add(cid);
    }
  }
  return shown;
}
