/* eslint-disable @typescript-eslint/no-require-imports */
// lib/rate-limit's failure mode, for the agent's money-related limits: by default a limiter that
// can't count (a database error, a timeout) lets the request through; with failClosed it refuses.
// the database is stubbed
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

// the counter: a count, an error, or never answering (the timeout)
let answer: () => Promise<{ count: number }[]> = async () => [{ count: 1 }];
stubModule("@/lib/database/db", { __esModule: true, default: { $queryRaw: () => answer() } });
stubModule("next/headers", { headers: async () => new Headers() });

const { rateLimit } = require("@/lib/rate-limit");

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
