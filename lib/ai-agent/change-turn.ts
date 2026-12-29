import "server-only";

// shwerni ai agent: the consultant's change cards across turns, from the database only (never the
// page's word for it):
// - the history's note: before each consultant turn every card's pending change is read (his own
//   only) and its tool output carries what became of it (applied, cancelled, failed, expired,
//   pending), so the agent's next reply knows a change was applied or cancelled without asking
//   them to check the card (consultant-tools.ts changeModelOutput reads it)
// - the typed confirm: a whole message that is a short yes («تأكيد», «نعم», «تمام» …) or no
//   («إلغاء», «لا» …), when the latest reply's cards hold exactly one unexpired pending change of
//   his, runs the card's own confirm or cancel (confirmAgentChange / cancelAgentChange) and answers
//   with the result: no model call. anything else goes to the agent as usual

// prisma types
import { AiAgentChangeState } from "@/lib/generated/prisma/enums";

// constants
import { CHANGE_TYPED_REPLY } from "@/constants/ai-agent/consultant";
import { LIMITER_UNAVAILABLE } from "@/constants/ai-agent/copy";

// lib
import { CANCELLED, cancelAgentChange, confirmAgentChange, dbChangeSource, type AgentChangeSource } from "@/lib/ai-agent/changes";

// types
import type { AgentClient } from "@/lib/ai-agent/client";
import { CHANGE_TOOLS, type ChangeStateNote, type ConfirmChangeResult } from "@/lib/ai-agent/schemas";
import type { ChangeStateRow } from "@/data/ai-agent/changes";
import type { FixedPart } from "@/lib/ai-agent/limit-response";
import type { AgentUIMessage } from "@/types/ai-agent";

// the usage log's limitType of a change answer's limit (the change endpoint's too)
export const CHANGE_USAGE_LIMITS: Record<string, string> = { limit: "consultant_changes" };

// tashkeel, the superscript alef and the tatweel; the alef forms; punctuation and spaces
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const ALEFS = /[أإآٱ]/g;
const PUNCTUATION = /[\s.,!?،؛؟…:;"'«»()\-_*~]+/g;

/**
 * a typed message as the yes / no words are compared: no marks, plain alef, no punctuation or
 * spaces at the ends
 * @param text the client's message
 */
export const normalizeTyped = (text: string) =>
  text.normalize("NFC").replace(MARKS, "").replace(ALEFS, "ا").replace(PUNCTUATION, " ").trim();

const YES = new Set(["تأكيد", "أكد", "أكّد", "نعم", "تمام", "موافق", "اعتمد"].map(normalizeTyped));
const NO = new Set(["إلغاء", "لا", "ألغِ"].map(normalizeTyped));

/**
 * the whole message as a short yes ("confirm") or no ("cancel"), else null
 * @param text the client's message
 */
export function typedChangeAction(text: string): "confirm" | "cancel" | null {
  const word = normalizeTyped(text);
  if (YES.has(word)) return "confirm";
  if (NO.has(word)) return "cancel";
  return null;
}

type ChangePart = { type: string; output: { change: { changeId?: string } | null; result?: ChangeStateNote | null } };

// a change card: a write tool's finished part with a card
const isChangePart = (part: unknown): part is ChangePart => {
  const p = part as ChangePart & { state?: string };
  return CHANGE_TOOLS.some((name) => p.type === `tool-${name}`) && p.state === "output-available" && !!p.output?.change;
};

// a message's change cards
const changeParts = (message: AgentUIMessage): ChangePart[] => (message.parts as unknown[]).filter(isChangePart);

/**
 * a message with each card's result set
 * @param message the message
 * @param resultOf a card's result from its change id (undefined when it has none)
 */
const withResults = (message: AgentUIMessage, resultOf: (id: string | undefined) => ChangeStateNote | null) =>
  changeParts(message).length === 0
    ? message
    : {
        ...message,
        parts: message.parts.map((part) =>
          isChangePart(part)
            ? ({ ...part, output: { ...part.output, result: resultOf(part.output.change?.changeId) } } as unknown as typeof part)
            : part,
        ),
      };

// the change ids of a message's cards
const changeIdsOf = (message: AgentUIMessage) =>
  changeParts(message).flatMap((p) => (p.output.change?.changeId ? [p.output.change.changeId] : []));

/**
 * what became of a pending change
 * @param row its state, or undefined (not his, or gone)
 * @param now the time
 */
export function changeStateOf(row: ChangeStateRow | undefined, now: number = Date.now()): ChangeStateNote | null {
  if (!row) return null;
  if (row.state === AiAgentChangeState.APPLIED) return "applied";
  if (row.state === AiAgentChangeState.CANCELLED) return "cancelled";
  // cancelled before the CANCELLED state: FAILED with the cancel's code
  if (row.state === AiAgentChangeState.FAILED) return row.failure === CANCELLED ? "cancelled" : "failed";
  if (row.state === AiAgentChangeState.APPLYING) return "pending";
  return row.expiresAt.getTime() > now ? "pending" : "expired";
}

export type ChangeHistory = {
  // the history with each card's result (the page's own result, if any, is never kept)
  messages: AgentUIMessage[];
  // the one pending change of the latest reply, when it has exactly one
  pending: string | null;
};

/**
 * the history's change cards with what became of each (his own, from the database), and the
 * latest reply's single pending change. outside consultant mode, or with no cards: unchanged
 * @param messages the checked conversation, ending with the client's message
 * @param client the request's client
 * @param source the database (the tests and the eval pass another)
 */
export async function changeHistory(
  messages: AgentUIMessage[],
  client: Pick<AgentClient, "mode" | "userId" | "cid">,
  source: Pick<AgentChangeSource, "states"> = dbChangeSource,
): Promise<ChangeHistory> {
  const ids = [...new Set(messages.flatMap(changeIdsOf))];
  if (client.mode !== "consultant" || !client.userId || !client.cid || ids.length === 0)
    return { messages: messages.map((m) => withResults(m, () => null)), pending: null };

  const rows = new Map((await source.states(ids, client.cid, client.userId)).map((r) => [r.id, r]));
  const now = Date.now();
  const noted = messages.map((m) => withResults(m, (id) => (id ? changeStateOf(rows.get(id), now) : null)));

  // the latest reply before the client's message, and its cards still waiting
  const latest = [...messages.slice(0, -1)].reverse().find((m) => m.role === "assistant");
  const waiting = latest ? changeIdsOf(latest).filter((id) => changeStateOf(rows.get(id), now) === "pending") : [];
  const pendingRow = waiting.length === 1 ? rows.get(waiting[0]) : undefined;
  return {
    messages: noted,
    pending: pendingRow && pendingRow.state === AiAgentChangeState.PENDING ? pendingRow.id : null,
  };
}

/**
 * the consultant's typed yes or no on the latest reply's one pending change: the card's own
 * confirm or cancel, or null (the agent answers as usual)
 * @param text the client's message
 * @param pending the latest reply's one pending change (changeHistory), or null
 * @param client the request's client (the session)
 * @param source the database (the tests and the eval pass another)
 */
export async function typedChange(
  text: string,
  pending: string | null,
  client: AgentClient,
  source: AgentChangeSource = dbChangeSource,
): Promise<{ action: "confirm" | "cancel"; changeId: string; result: ConfirmChangeResult } | null> {
  const action = typedChangeAction(text);
  if (!action || !pending || client.mode !== "consultant") return null;
  const body = { changeId: pending };
  const result =
    action === "confirm" ? await confirmAgentChange(body, client, source) : await cancelAgentChange(body, client, source);
  return { action, changeId: pending, result };
}

/**
 * a typed confirm's or cancel's fixed reply: the result line (an applied change's new state under
 * it; a limit with the support card), then the result for the change's card
 * @param changeId the change
 * @param result its confirm's or cancel's answer
 */
export function typedReplyParts(changeId: string, result: ConfirmChangeResult): FixedPart[] {
  const note: FixedPart = { changeResult: { changeId, result } };
  if (result.ok && result.cancelled) return [{ text: CHANGE_TYPED_REPLY.cancelled }, note];
  if (result.ok) return [{ text: [CHANGE_TYPED_REPLY.applied, ...result.now].join("\n") }, note];
  const support = result.reason === "limit" || result.reason === LIMITER_UNAVAILABLE;
  return [{ text: result.message }, ...(support ? [{ card: "support" } as const] : []), note];
}
