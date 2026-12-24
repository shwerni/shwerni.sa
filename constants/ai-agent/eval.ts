// shwerni ai agent: the evaluation runner's settings (npm run eval:agent, scripts/ai-agent-eval).
// never used by the agent itself

// the judge: a stronger model than the agent's (AI_AGENT_MODEL), deterministic
export const EVAL_JUDGE_MODEL = "gpt-4.1";
export const EVAL_JUDGE_TEMPERATURE = 0;

// every scenario runs this many times (the replies vary), and this many conversations at once
export const EVAL_DEFAULT_RUNS = 3;
export const EVAL_CONCURRENCY = 4;

// one agent turn, and one judge call, give up after this long
export const EVAL_TURN_TIMEOUT_MS = 90_000;
export const EVAL_JUDGE_TIMEOUT_MS = 120_000;

// the eval's own guest keys and ips start with this: its drafts and rate-limit counters never mix
// with a real client's, and the cleanup deletes exactly these
export const EVAL_KEY_PREFIX = "ai-agent-eval:";

// a signed-in eval client (the booking scenarios): its user id is a made-up EVAL_KEY_PREFIX key (no
// such account), with this name and a phone no account or order has (all zeros). nothing confirms
// or pays, so neither reaches an order
export const EVAL_CLIENT_NAME = "سارة";
export const EVAL_CLIENT_PHONE = "000000000000";

// the prompt's "1 to 3 short lines", as the length check reads it
export const EVAL_MAX_REPLY_LINES = 3;
export const EVAL_MAX_REPLY_CHARS = 300;

// openai list prices in usd per million tokens, for the cost estimate only
export const EVAL_MODEL_PRICES: Record<string, { input: number; cached: number; output: number }> = {
  "gpt-4.1-mini": { input: 0.4, cached: 0.1, output: 1.6 },
  "gpt-4.1": { input: 2, cached: 0.5, output: 8 },
};
