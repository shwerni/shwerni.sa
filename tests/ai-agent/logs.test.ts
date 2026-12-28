// the ai agent's logs (static): no console call in the agent's code (lib/ai-agent, data/ai-agent,
// the agent's routes and components, the retention cron) is handed an error object or prints one
// other than through errorLineOf (or the safety check's describeFailure, the cron's errorCode). an
// error's message and properties can carry the prompt, message text, names, phones and tool inputs.
// and no limiter key holds a phone (the limiter's error log prints its key)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DIRS = [
  "lib/ai-agent",
  "data/ai-agent",
  "app/(pages)/(ai-agent)",
  "components/clients/ai-agent",
  "app/api/cron/ai-agent",
];

// every .ts / .tsx file under the agent's folders
const files = (dir: string): string[] =>
  readdirSync(path.join(ROOT, dir)).flatMap((name) => {
    const rel = path.join(dir, name);
    if (statSync(path.join(ROOT, rel)).isDirectory()) return files(rel);
    return /\.tsx?$/.test(name) ? [rel] : [];
  });

const sources = DIRS.flatMap(files).map((file) => ({ file, text: readFileSync(path.join(ROOT, file), "utf8") }));

// each console call's arguments (up to its closing ");")
const consoleCalls = sources.flatMap(({ file, text }) =>
  [...text.matchAll(/console\.(?:error|warn|log|info|debug|trace)\(([\s\S]*?)\);/g)].map((m) => ({ file, args: m[1] })),
);

// the helpers that turn an error into a code
const SAFE = /\b(?:errorLineOf|describeFailure|errorCode)\(\s*(?:error|err)\b/g;

test("the scan reads the agent's files and finds their logs", () => {
  assert.ok(sources.length > 30, `only ${sources.length} files`);
  assert.ok(consoleCalls.length >= 20, `only ${consoleCalls.length} console calls`);
});

test("no console call gets an error object", () => {
  for (const { file, args } of consoleCalls)
    assert.ok(!/(^|,)\s*(?:error|err|e|reason|cause)\s*(?:$|,)/.test(args), `${file}: console(${args.trim()})`);
});

test("an error reaches a log line only through errorLineOf (describeFailure, errorCode)", () => {
  for (const { file, args } of consoleCalls) {
    const rest = args.replace(SAFE, "");
    // what's left may name an error only as text, never as a value: no ${error…} and no error.message
    assert.ok(!/\$\{\s*(?:error|err)\b/.test(rest), `${file}: console(${args.trim()})`);
    assert.ok(!/\b(?:error|err)\.(?:message|stack|cause|requestBodyValues|responseBody|meta)\b/.test(rest), `${file}: console(${args.trim()})`);
  }
});

test("no limiter key holds a phone", () => {
  for (const { file, text } of sources) {
    const keys = [...text.matchAll(/rateLimit\(\s*(`[^`]*`)/g)].map((m) => m[1]);
    for (const key of keys) assert.ok(!/phone/i.test(key), `${file}: rateLimit(${key})`);
  }
});
