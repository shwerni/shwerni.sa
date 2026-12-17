/* eslint-disable @typescript-eslint/no-require-imports -- a --require preload is commonjs */
// the eval runner's preload (npm run eval:agent). the agent's code runs here in plain node, not in
// next, so:
// - the env files load the way `next dev` loads them (values are never printed)
// - "server-only" resolves to an empty module (the test preload's hook)
// - next/cache's cacheTag / cacheLife are no-ops: outside next they throw, and "use cache" is a
//   plain string here, so the cached reads (campaigns, pricing settings) just run uncached
const path = require("node:path");

const root = path.resolve(__dirname, "../..");

require("@next/env").loadEnvConfig(root, true, { info() {}, error: console.error });
require(path.join(root, "tests/support/setup.cjs"));

const nextCache = require("next/cache");
globalThis.stubModule("next/cache", { ...nextCache, cacheTag() {}, cacheLife() {} });
