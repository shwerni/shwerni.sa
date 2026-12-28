// shwerni ai agent: the hidden preview gate (lib/ai-agent/preview.ts)
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { hasAgentAccess, hasPreviewAccess, isValidPreviewKey, previewToken } from "@/lib/ai-agent/preview";
import { AI_AGENT_PUBLIC } from "@/constants/ai-agent/launch";

const KEY = "a-long-enough-preview-key-123";

afterEach(() => {
  delete process.env.AI_AGENT_PREVIEW_KEY;
});

describe("preview gate", () => {
  test("no key configured: closed for every key and cookie", () => {
    assert.equal(previewToken(), null);
    assert.equal(isValidPreviewKey(KEY), false);
    assert.equal(hasPreviewAccess("anything"), false);
  });

  test("a key shorter than 16 characters counts as unset", () => {
    process.env.AI_AGENT_PREVIEW_KEY = "short";
    assert.equal(isValidPreviewKey("short"), false);
    assert.equal(previewToken(), null);
  });

  test("only the exact key unlocks", () => {
    process.env.AI_AGENT_PREVIEW_KEY = KEY;
    assert.equal(isValidPreviewKey(KEY), true);
    assert.equal(isValidPreviewKey(`${KEY}x`), false);
    assert.equal(isValidPreviewKey(""), false);
    assert.equal(isValidPreviewKey(null), false);
  });

  test("the cookie holds a token derived from the key, never the key", () => {
    process.env.AI_AGENT_PREVIEW_KEY = KEY;
    const token = previewToken();
    assert.ok(token);
    assert.notEqual(token, KEY);
    assert.equal(hasPreviewAccess(token), true);
    assert.equal(hasPreviewAccess(KEY), false);
    assert.equal(hasPreviewAccess(undefined), false);
  });

  test("changing the key locks old cookies out", () => {
    process.env.AI_AGENT_PREVIEW_KEY = KEY;
    const old = previewToken();
    process.env.AI_AGENT_PREVIEW_KEY = `${KEY}-rotated`;
    assert.equal(hasPreviewAccess(old), false);
  });
});

describe("launch switch", () => {
  test("not launched: exactly the preview cookie's rule", () => {
    process.env.AI_AGENT_PREVIEW_KEY = KEY;
    const token = previewToken();
    assert.equal(hasAgentAccess(token, false), true);
    for (const cookie of [undefined, null, "", KEY, "anything"]) assert.equal(hasAgentAccess(cookie, false), false, String(cookie));
    delete process.env.AI_AGENT_PREVIEW_KEY;
    assert.equal(hasAgentAccess(token, false), false);
  });

  test("launched: open without the cookie, even with no preview key set", () => {
    for (const cookie of [undefined, null, "", "anything"]) assert.equal(hasAgentAccess(cookie, true), true, String(cookie));
  });

  test("the default is the switch in constants/ai-agent/launch.ts", () => {
    assert.equal(hasAgentAccess(undefined), AI_AGENT_PUBLIC);
  });

  test("the page and every agent route check access through the switch, never the cookie alone", () => {
    const dir = "app/(pages)/(ai-agent)/shwerni-ai-agent";
    const gated = [
      "page.tsx",
      "chat/route.ts",
      "confirm/route.ts",
      "change/route.ts",
      "go/[action]/[oid]/[session]/route.ts",
      "lib/ai-agent/chats-access.ts",
    ];
    for (const file of gated) {
      const source = readFileSync(file.startsWith("lib/") ? file : join(dir, file), "utf8");
      assert.ok(source.includes("hasAgentAccess("), file);
      assert.ok(!source.includes("hasPreviewAccess"), file);
    }
    // the saved-chats endpoints all start with chatsAccount (lib/ai-agent/chats-access.ts)
    for (const file of ["consent/route.ts", "chats/route.ts", "chats/[id]/route.ts"])
      assert.ok(readFileSync(join(dir, file), "utf8").includes("chatsAccount("), file);
  });
});
