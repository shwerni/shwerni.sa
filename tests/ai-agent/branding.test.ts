// shwerni ai agent: branding. the client-facing files never name the ai provider or its products;
// the agent is "مساعد شاورني" only (server-only code keeps the model id and package names)
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const FORBIDDEN = /chatgpt|gpt|openai/i;

// every file under a folder, recursively
const filesUnder = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });

const CLIENT_FILES = [
  ...filesUnder(join(ROOT, "components", "clients", "ai-agent")),
  join(ROOT, "constants", "ai-agent", "copy.ts"),
];

describe("ai agent branding", () => {
  test("the client-facing files are found", () => {
    assert.ok(CLIENT_FILES.length > 10);
  });

  for (const file of CLIENT_FILES) {
    test(`${relative(ROOT, file)} names no ai provider`, () => {
      const lines = readFileSync(file, "utf8").split("\n");
      const hits = lines.flatMap((line, i) => (FORBIDDEN.test(line) ? [`${i + 1}: ${line.trim()}`] : []));
      assert.deepEqual(hits, []);
    });
  }
});
