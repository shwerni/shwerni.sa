/* eslint-disable @typescript-eslint/no-require-imports */
// lib/rate-limit's failure mode: by default a limiter that can't count (a database error, a
// timeout) lets the request through; with failClosed it refuses. the money limits (moneyRateLimit)
// wait longer, try once more, and answer "unavailable" when the counter still can't. the database
// is stubbed
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

// the counter: a count, an error, or never answering (the timeout)
let answer: () => Promise<{ count: number }[]> = async () => [{ count: 1 }];
stubModule("@/lib/database/db", { __esModule: true, default: { $queryRaw: () => answer() } });
stubModule("next/headers", { headers: async () => new Headers() });

const { MONEY_LIMIT_TIMEOUT_MS, moneyRateLimit, rateLimit, retryWithTimeout } = require("@/lib/rate-limit");

const DAY = { limit: 3, window: "1 d" };

// the limiter's own error line, kept out of the test output
const quiet = async <T>(run: () => Promise<T>): Promise<T> => {
  const error = console.error;
  console.error = () => {};
  try {
    return await run();
  } finally {
    console.error = error;
  }
};

beforeEach(() => {
  answer = async () => [{ count: 1 }];
});

test("a count within or over the limit decides, either way", async () => {
  assert.equal(await rateLimit("k", DAY), true);
  assert.equal(await rateLimit("k", DAY, { failClosed: true }), true);
  answer = async () => [{ count: 4 }];
  assert.equal(await rateLimit("k", DAY), false);
  assert.equal(await rateLimit("k", DAY, { failClosed: true }), false);
});

test("a database error: open by default, closed with failClosed", async () => {
  answer = async () => {
    throw new Error("connection refused");
  };
  assert.equal(await quiet(() => rateLimit("k", DAY)), true);
  assert.equal(await quiet(() => rateLimit("k", DAY, { failClosed: true })), false);
});

test("a counter that never answers (the timeout): open by default, closed with failClosed", async () => {
  answer = () => new Promise(() => {});
  assert.equal(await quiet(() => rateLimit("k", DAY)), true);
  assert.equal(await quiet(() => rateLimit("k", DAY, { failClosed: true })), false);
});

// ---------------------------------------------------------------------------------------------
// the money limits: a longer timeout, one retry, and "unavailable" (never "limited") when the
// counter still can't answer
// ---------------------------------------------------------------------------------------------
const FAST = { timeoutMs: 20 };

// answers in turn: a timeout (never answers), an error, or a count
const inTurn = (...steps: ("timeout" | "error" | number)[]) => {
  let calls = 0;
  answer = () => {
    const step = steps[Math.min(calls++, steps.length - 1)];
    if (step === "timeout") return new Promise(() => {});
    if (step === "error") return Promise.reject(new Error("connection refused"));
    return Promise.resolve([{ count: step }]);
  };
  return () => calls;
};

test("money limit: the timeout is 3 s (the message limits keep theirs)", () => {
  assert.equal(MONEY_LIMIT_TIMEOUT_MS, 3000);
});

test("money limit: a count decides: allowed within, limited over", async () => {
  inTurn(3);
  assert.equal(await moneyRateLimit("k", DAY, FAST), "allowed");
  inTurn(4);
  assert.equal(await moneyRateLimit("k", DAY, FAST), "limited");
});

test("money limit: a timeout, then the retry answers: its count decides", async () => {
  let calls = inTurn("timeout", 1);
  assert.equal(await moneyRateLimit("k", DAY, FAST), "allowed");
  assert.equal(calls(), 2);
  calls = inTurn("timeout", 4);
  assert.equal(await moneyRateLimit("k", DAY, FAST), "limited");
  calls = inTurn("error", 2);
  assert.equal(await moneyRateLimit("k", DAY, FAST), "allowed");
  assert.equal(calls(), 2);
});

test("money limit: two timeouts (or failures): unavailable, never limited, and no third try", async () => {
  let calls = inTurn("timeout", "timeout", 1);
  assert.equal(await quiet(() => moneyRateLimit("k", DAY, FAST)), "unavailable");
  assert.equal(calls(), 2);
  calls = inTurn("error", "timeout");
  assert.equal(await quiet(() => moneyRateLimit("k", DAY, FAST)), "unavailable");
  assert.equal(calls(), 2);
});

test("retryWithTimeout: a second try after a failure; the second failure throws", async () => {
  let tries = 0;
  assert.equal(await retryWithTimeout(async () => (++tries === 1 ? Promise.reject(new Error("x")) : 7), 20), 7);
  assert.equal(tries, 2);
  tries = 0;
  await assert.rejects(retryWithTimeout(() => (++tries, new Promise(() => {})), 20), /rate limit timeout/);
  assert.equal(tries, 2);
});
