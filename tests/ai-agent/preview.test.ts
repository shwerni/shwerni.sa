// shwerni ai agent: the hidden preview gate (lib/ai-agent/preview.ts)
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";

import { hasPreviewAccess, isValidPreviewKey, previewToken } from "@/lib/ai-agent/preview";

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
