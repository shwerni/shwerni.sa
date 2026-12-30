import "server-only";

// shwerni ai agent: the history the model reads, within AI_AGENT_HISTORY_TOKENS. the whole current
// conversation goes in (every client message and reply, the fixed ones too), its tool results as
// each tool's model view (toModelOutput). while the estimate is over the budget:
// 1. the oldest tool results are made smaller first (compactToolValue: ids, names, dates and short
//    fields; no instructions, no long lists)
// 2. then, oldest first, left out (a search keeps its cids, so it never shows them again)
// 3. only then the oldest turns go, whole (a client message with its replies); the latest client
//    message always stays. the client's words are never shortened
// the estimate is the json's length over CHARS_PER_TOKEN (arabic runs about 3 characters a token)

// packages
import type { ModelMessage } from "ai";

// the estimate's characters per token
const CHARS_PER_TOKEN = 3;

// a compact value: strings longer than this go (instructions), lists keep their first items
const COMPACT_STRING = 120;
const COMPACT_ITEMS = 6;
const COMPACT_DEPTH = 3;

/**
 * a value's estimated tokens
 * @param value any json value
 */
export const estimateTokens = (value: unknown): number => Math.ceil(JSON.stringify(value ?? null).length / CHARS_PER_TOKEN);

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === "object" && value !== null && !Array.isArray(value);

// a value without long strings, long lists or deep nesting (undefined drops it)
function shrink(value: unknown, depth: number): unknown {
  if (typeof value === "string") return value.length > COMPACT_STRING ? undefined : value;
  if (typeof value !== "object" || value === null) return value;
  if (depth >= COMPACT_DEPTH) return undefined;
  if (Array.isArray(value))
    return value
      .slice(0, COMPACT_ITEMS)
      .map((item) => shrink(item, depth + 1))
      .filter((item) => item !== undefined);
  const out: Obj = {};
  for (const [key, item] of Object.entries(value)) {
    const small = shrink(item, depth + 1);
    if (small !== undefined) out[key] = small;
  }
  return out;
}

// a search result's consultants as the model read them (consultants, then the ones behind the chip)
const searchedOf = (value: unknown): Obj[] =>
  isObj(value)
    ? [value.consultants, value.more].flatMap((list) => (Array.isArray(list) ? list : [])).filter(isObj)
    : [];

/**
 * a tool result's smaller model view: a search keeps each consultant's cid and name (the next
 * search reads the cids: recommend.ts shownConsultants), a consultant his cid, name and audience,
 * anything else its short fields
 * @param toolName the tool
 * @param value its model view (toModelOutput's json value)
 */
export function compactToolValue(toolName: string, value: unknown): unknown {
  if (toolName === "searchConsultants")
    return {
      note: isObj(value) ? (value.note ?? null) : null,
      consultants: searchedOf(value).map((c) => ({ cid: c.cid, name: c.name })),
    };
  if (toolName === "getConsultant" && isObj(value))
    return value.found === false ? { found: false } : { found: true, cid: value.cid, name: value.name, audience: value.audience };
  return shrink(value, 0) ?? {};
}

// a tool result left out: a search keeps only its cids
const omittedValue = (toolName: string, value: unknown): unknown =>
  toolName === "searchConsultants"
    ? { omitted: true, consultants: searchedOf(value).map((c) => ({ cid: c.cid })) }
    : { omitted: true };

// where a tool result is: its message and its part
type ResultAt = { message: number; part: number };

// the tool results, oldest first
function resultsOf(messages: ModelMessage[]): ResultAt[] {
  const at: ResultAt[] = [];
  messages.forEach((message, m) => {
    if (message.role !== "tool" || !Array.isArray(message.content)) return;
    message.content.forEach((part, p) => {
      if (part.type === "tool-result") at.push({ message: m, part: p });
    });
  });
  return at;
}

/**
 * the conversation within the budget (see the header): a copy, the input is never changed
 * @param messages the model messages (convertToModelMessages), ending with the client's message
 * @param budget the most estimated tokens
 */
export function fitHistory(messages: ModelMessage[], budget: number): ModelMessage[] {
  const out = structuredClone(messages);
  const sizes = out.map(estimateTokens);
  let total = sizes.reduce((sum, n) => sum + n, 0);
  if (total <= budget) return out;

  // a tool result's value replaced, the total kept in step
  const replace = (at: ResultAt, next: (toolName: string, value: unknown) => unknown) => {
    const message = out[at.message];
    if (message.role !== "tool") return;
    const part = message.content[at.part];
    if (part.type !== "tool-result") return;
    const value = part.output.type === "json" ? part.output.value : part.output.type === "text" ? part.output.value : null;
    part.output = { type: "json", value: next(part.toolName, value) as never };
    const size = estimateTokens(message);
    total += size - sizes[at.message];
    sizes[at.message] = size;
  };

  const results = resultsOf(out);
  for (const at of results) {
    if (total <= budget) return out;
    replace(at, compactToolValue);
  }
  for (const at of results) {
    if (total <= budget) return out;
    replace(at, omittedValue);
  }

  // the oldest turns, whole: up to the next client message, never the latest one
  let lastUser = out.length - 1;
  while (lastUser > 0 && out[lastUser].role !== "user") lastUser -= 1;
  let start = 0;
  while (total > budget && start < lastUser) {
    do {
      total -= sizes[start];
      start += 1;
    } while (start < lastUser && out[start].role !== "user");
  }
  return out.slice(start);
}
