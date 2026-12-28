/* eslint-disable @typescript-eslint/no-require-imports -- a --require preload is commonjs */
// the eval runner's preload (npm run eval:agent). the agent's code runs here in plain node, not in
// next, so:
// - the env files load the way `next dev` loads them (values are never printed)
// - "server-only" resolves to an empty module (the test preload's hook)
// - next/cache's cacheTag / cacheLife are no-ops: outside next they throw, and "use cache" is a
//   plain string here, so the cached reads (campaigns, pricing settings) just run uncached
// - the rate limiter counts in memory, never in the database's rate_limit table: every key holds
//   the run's own eval key (its user, guest and ip), so each conversation starts at zero and a limit
//   fires only when a conversation itself goes past it. the real counter is a remote round trip with
//   an 800 ms timeout, and the money limits are fail-closed: under the eval's concurrency a slow
//   round trip used to refuse a first draft with "limit"
const path = require("node:path");

const root = path.resolve(__dirname, "../..");

require("@next/env").loadEnvConfig(root, true, { info() {}, error: console.error });
require(path.join(root, "tests/support/setup.cjs"));

const nextCache = require("next/cache");
globalThis.stubModule("next/cache", { ...nextCache, cacheTag() {}, cacheLife() {} });

// the eval's own counters, by key (a run takes minutes: well inside every window). the file's own
// path: tsx (and so the "@/" alias) loads only after this preload
const counts = new Map();
const within = (key, limit) => {
  const count = (counts.get(key) ?? 0) + 1;
  counts.set(key, count);
  return count <= limit;
};
globalThis.stubModule(path.join(root, "lib/rate-limit.ts"), {
  rateLimit: async (key, { limit }) => within(key, limit),
  moneyRateLimit: async (key, { limit }) => (within(key, limit) ? "allowed" : "limited"),
  // the eval's change counts are in memory too: no timeout, no retry
  retryWithTimeout: (run) => run(),
  getClientIp: async () => "eval",
});
