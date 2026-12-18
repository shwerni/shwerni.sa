// shwerni ai agent eval: token counts and latency. the agent core (lib/ai-agent/agent.ts) returns a
// ui stream without usage, and it stays untouched, so the runner reads usage where it passes: every
// openai response goes through globalThis.fetch, and a copy of its body is read for the usage block.
// a call with a named structured output ("safety_check", "judge") is counted on its own row, so
// the classifier's latency can be read even when it shares the agent's model

// constants
import { EVAL_MODEL_PRICES } from "@/constants/ai-agent/eval";

export type ModelUsage = { calls: number; input: number; cached: number; output: number };

const totals = new Map<string, ModelUsage>();
// milliseconds per call, from the request to the last byte of the response
const latencies = new Map<string, number[]>();
const pending: Promise<void>[] = [];

type RawUsage = {
  input_tokens?: number;
  output_tokens?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  input_tokens_details?: { cached_tokens?: number };
  prompt_tokens_details?: { cached_tokens?: number };
};

// the last usage block in a json body or an sse stream (responses api or chat completions)
function findUsage(body: string): RawUsage | null {
  const docs = body.trimStart().startsWith("{")
    ? [body]
    : body
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim());

  let found: RawUsage | null = null;
  for (const doc of docs) {
    if (!doc.includes("usage")) continue;
    try {
      const json = JSON.parse(doc) as { usage?: RawUsage; response?: { usage?: RawUsage } };
      found = json.response?.usage ?? json.usage ?? found;
    } catch {
      // a keep-alive or a partial line
    }
  }
  return found;
}

function record(model: string, usage: RawUsage | null, ms: number) {
  latencies.set(model, [...(latencies.get(model) ?? []), ms]);
  const entry = totals.get(model) ?? { calls: 0, input: 0, cached: 0, output: 0 };
  entry.calls += 1;
  if (usage) {
    entry.input += usage.input_tokens ?? usage.prompt_tokens ?? 0;
    entry.output += usage.output_tokens ?? usage.completion_tokens ?? 0;
    entry.cached += usage.input_tokens_details?.cached_tokens ?? usage.prompt_tokens_details?.cached_tokens ?? 0;
  }
  totals.set(model, entry);
}

// count every openai call from now on
export function trackOpenAiUsage() {
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const started = performance.now();
    const response = await original(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("api.openai.com")) return response;

    let model = "unknown";
    try {
      const body = JSON.parse(String(init?.body)) as {
        model?: string;
        text?: { format?: { name?: string } };
        response_format?: { json_schema?: { name?: string } };
      };
      const named = body.text?.format?.name ?? body.response_format?.json_schema?.name;
      model = `${body.model ?? model}${named ? ` (${named})` : ""}`;
    } catch {
      // not a json body
    }
    pending.push(
      response
        .clone()
        .text()
        .then((body) => record(model, findUsage(body), performance.now() - started))
        .catch(() => record(model, null, performance.now() - started)),
    );
    return response;
  };
}

// the totals by model, once every body has been read, with the estimated cost in usd
export async function usageTotals() {
  await Promise.all(pending);
  const models = [...totals.entries()].map(([model, u]) => {
    const price = EVAL_MODEL_PRICES[model.split(" (")[0]];
    const cost = price
      ? ((u.input - u.cached) * price.input + u.cached * price.cached + u.output * price.output) / 1_000_000
      : null;
    const ms = [...(latencies.get(model) ?? [])].sort((a, b) => a - b);
    const at = (q: number) => (ms.length ? Math.round(ms[Math.min(ms.length - 1, Math.floor(q * ms.length))]) : null);
    const latency = { avg: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null, p50: at(0.5), p95: at(0.95), max: at(1) };
    return { model, ...u, cost, latency };
  });
  const cost = models.reduce((sum, m) => sum + (m.cost ?? 0), 0);
  return { models, cost, unpriced: models.filter((m) => m.cost === null).map((m) => m.model) };
}
