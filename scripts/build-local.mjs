// local build (npm run build:local): the types are checked once, by tsc, instead of twice (tsc, then
// next build's own typescript pass). the route types first (next typegen: tsc reads .next/types),
// then tsc (incremental), then the prebuild check, then next build with SHWERNI_SKIP_NEXT_TYPECHECK
// (next.config.ts: next only validates the tsconfig). vercel runs "build" as it is, with next's pass
import { spawnSync } from "node:child_process";

const started = Date.now();

// one step: its output as is; a failed step stops the build with its exit code
function run(command, env = {}) {
  const result = spawnSync(command, { stdio: "inherit", shell: true, env: { ...process.env, ...env } });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("npx next typegen");
run("npx tsc --noEmit -p .");
// "build"'s own prebuild (npm runs it only before "build")
run("npm run prebuild");
run("npx next build", { SHWERNI_SKIP_NEXT_TYPECHECK: "1" });

console.log(`build:local took ${((Date.now() - started) / 60_000).toFixed(1)} min`);
