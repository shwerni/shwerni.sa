import "server-only";

// shwerni ai agent: what one request used, for the usage log (data/ai-agent/usage.ts). the agent
// and its safety check fill a TurnMeter as they run (tokens, steps, tools, the check's retries and
// fallback, an error's code); the reply stream marks the first visible part and the end. the route
// writes the row, never the agent core: the eval runs the core and writes none. the ip is kept only
// as an hmac with a server secret (AI_AGENT_IP_HASH_SECRET): a plain hash of an ipv4 address can be
// reversed by trying them all

// packages
import { createHmac } from "node:crypto";

// constants
import { AI_AGENT_MODEL_PRICES, USD_TO_SAR } from "@/constants/ai-agent/limits";

export type ModelTokens = { model: string | null; input: number; cached: number; output: number };

export type TurnMeter = {
  startedAt: number;
  // to the first text or tool part the page shows
  firstVisibleMs: number | null;
  totalMs: number | null;
  agent: ModelTokens;
  // repeated: the level is an abuse card the conversation already showed, so the agent answered
  // (the usage row keeps the level; the outcome is the agent's)
  safety: ModelTokens & { level: string | null; timedOut: boolean; retried: boolean; fallback: boolean; repeated: boolean };
  steps: number;
  tools: string[];
  // a provider or server failure (the fixed reply was shown): openai_429, openai_5xx, openai_4xx,
  // timeout, server_error
  errorCode: string | null;
  // the client left before the reply ended
  aborted: boolean;
  // resolved once the agent's run settled (ended, aborted or failed): its tokens are counted
  settled: Promise<void>;
  settle: () => void;
  // resolved once the reply stream closed or the client left (meterReply)
  ended: Promise<void>;
  end: () => void;
};

/**
 * an empty meter, started now
 */
export function newTurnMeter(): TurnMeter {
  let settle = () => {};
  const settled = new Promise<void>((resolve) => (settle = resolve));
  let end = () => {};
  const ended = new Promise<void>((resolve) => (end = resolve));
  return {
    ended,
    end,
    startedAt: Date.now(),
    firstVisibleMs: null,
    totalMs: null,
    agent: { model: null, input: 0, cached: 0, output: 0 },
    safety: {
      model: null,
      input: 0,
      cached: 0,
      output: 0,
      level: null,
      timedOut: false,
      retried: false,
      fallback: false,
      repeated: false,
    },
    steps: 0,
    tools: [],
    errorCode: null,
    aborted: false,
    settled,
    settle,
  };
}

/**
 * the reply ended (once): its total time, and whether the client left first
 * @param meter the request's meter
 * @param aborted the client left before the end
 */
export function endMeter(meter: TurnMeter, aborted: boolean): void {
  if (meter.totalMs !== null) return;
  meter.totalMs = Date.now() - meter.startedAt;
  if (aborted) meter.aborted = true;
  meter.end();
}

// the sdk's usage of one call or step (inputTokens includes the cached ones)
type SdkUsage = { inputTokens?: number; outputTokens?: number; inputTokenDetails?: { cacheReadTokens?: number } };

/**
 * add one call's or step's tokens
 * @param target the model's counts
 * @param usage the sdk's usage
 */
export function addTokens(target: ModelTokens, usage: SdkUsage | undefined): void {
  if (!usage) return;
  target.input += usage.inputTokens ?? 0;
  target.cached += usage.inputTokenDetails?.cacheReadTokens ?? 0;
  target.output += usage.outputTokens ?? 0;
}

// one model's estimated cost in usd (an unknown model counts nothing)
const usdOf = ({ model, input, cached, output }: ModelTokens) => {
  const price = model ? AI_AGENT_MODEL_PRICES[model] : undefined;
  if (!price) return 0;
  return (Math.max(0, input - cached) * price.input + cached * price.cached + output * price.output) / 1_000_000;
};

/**
 * the request's estimated cost: the agent and the safety check
 * @param meter the request's meter
 */
export function costOf(meter: Pick<TurnMeter, "agent" | "safety">): { usd: number; sar: number } {
  const usd = usdOf(meter.agent) + usdOf(meter.safety);
  return { usd, sar: usd * USD_TO_SAR };
}

/**
 * an error's code for the log: the provider's http status class, a timeout, or server_error
 * @param error what was thrown or streamed
 * @param timedOut the run's own timeout fired
 */
export function errorCodeOf(error: unknown, timedOut: boolean): string {
  if (timedOut) return "timeout";
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  if (status === 429) return "openai_429";
  if (typeof status === "number" && status >= 500) return "openai_5xx";
  if (typeof status === "number" && status >= 400) return "openai_4xx";
  return "server_error";
}

/**
 * an error as one log line: its code (errorCodeOf), the http status, a short name and a database or
 * system code (P2002, ECONNRESET). never the error itself: a provider error carries the request
 * (the prompt, the messages, the tool inputs) and its response body, and a prisma error's message
 * the query's values (message text, names, phones)
 * @param error what was thrown or streamed
 * @param timedOut the run's own timeout fired (false outside the agent's run)
 */
export function errorLineOf(error: unknown, timedOut = false): string {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  const raw = error instanceof Error ? error.name : typeof error;
  // only a plain identifier ("AI_APICallError", "TypeError"); anything else isn't printed
  const name = /^[A-Za-z0-9_.-]{1,60}$/.test(raw) ? raw : "unknown";
  const detail = (error as { code?: unknown } | null)?.code;
  const code = typeof detail === "string" && /^[A-Z][A-Z0-9_]{1,30}$/.test(detail) ? ` detail=${detail}` : "";
  return `code=${errorCodeOf(error, timedOut)}${typeof status === "number" ? ` status=${status}` : ""} name=${name}${code}`;
}

let warnedNoSecret = false;

/**
 * the ip as an hmac-sha256 with AI_AGENT_IP_HASH_SECRET, or null without the secret (then the
 * per-ip cost cap is skipped; one warning per process)
 * @param ip the request's ip
 */
export function ipHashOf(ip: string): string | null {
  const secret = process.env.AI_AGENT_IP_HASH_SECRET;
  if (!secret) {
    if (!warnedNoSecret) console.warn("[ai-agent] AI_AGENT_IP_HASH_SECRET is not set: no ip hash, no per-ip cost cap");
    warnedNoSecret = true;
    return null;
  }
  return createHmac("sha256", secret).update(ip).digest("hex");
}
