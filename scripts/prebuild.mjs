// "build"'s prebuild: the better-auth fields check (npm run check:auth-fields,
// docs/tests/check-better-auth-fields.ts) runs on vercel (VERCEL is set) on every build. locally
// only when a file it guards changed: the prisma schema, the app's auth mapping
// (lib/auth/mobile-auth.ts) or the lockfile (a better-auth upgrade), uncommitted or committed and
// not pushed yet. a git that can't answer runs the check
import { spawnSync } from "node:child_process";

const GUARDED = ["prisma", "lib/auth/mobile-auth.ts", "package-lock.json"];

// a git command's output, or null when it fails
function git(args) {
  const result = spawnSync("git", args, { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : null;
}

function guardedChanged() {
  const uncommitted = git(["status", "--porcelain", "--", ...GUARDED]);
  // no upstream (a new branch): git fails, so the check runs
  const unpushed = git(["log", "@{upstream}..HEAD", "--name-only", "--format=", "--", ...GUARDED]);
  if (uncommitted === null || unpushed === null) return true;
  return uncommitted !== "" || unpushed !== "";
}

if (!process.env.VERCEL && !guardedChanged()) {
  console.log("prebuild: check:auth-fields skipped (local, no prisma, auth mapping or lockfile change)");
  process.exit(0);
}

const result = spawnSync("npm run check:auth-fields", { stdio: "inherit", shell: true });
process.exit(result.status ?? 1);
