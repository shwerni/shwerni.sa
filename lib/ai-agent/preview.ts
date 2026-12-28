import "server-only";

// shwerni ai agent: the hidden preview gate. /shwerni-ai-agent?preview=<key> unlocks the page when
// the key equals AI_AGENT_PREVIEW_KEY (server env only); the cookie then holds an hmac of the key,
// never the key itself, so changing the key locks every browser out again. an unset or short key
// keeps the page hidden for everyone

// packages
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// constants
import { AI_AGENT_PUBLIC } from "@/constants/ai-agent/launch";
import { PREVIEW_KEY_MIN_LENGTH } from "@/constants/ai-agent/limits";

// the configured key, or null when unset or too short
function previewKey(): string | null {
  const key = process.env.AI_AGENT_PREVIEW_KEY?.trim();
  return key && key.length >= PREVIEW_KEY_MIN_LENGTH ? key : null;
}

// equal strings, in constant time (both sides hashed first, so lengths never leak)
function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

// the cookie value for a key
function tokenFor(key: string): string {
  return createHmac("sha256", key).update("shwerni-ai-agent-preview:v1").digest("base64url");
}

/**
 * the cookie value to set after a valid key, or null when the gate is closed
 */
export function previewToken(): string | null {
  const key = previewKey();
  return key ? tokenFor(key) : null;
}

/**
 * is this the preview key?
 * @param candidate the ?preview= value
 */
export function isValidPreviewKey(candidate: string | null | undefined): boolean {
  const key = previewKey();
  if (!key || !candidate) return false;
  return safeEqual(candidate, key);
}

/**
 * does this cookie value open the preview?
 * @param cookie the preview cookie's value
 */
export function hasPreviewAccess(cookie: string | null | undefined): boolean {
  const token = previewToken();
  if (!token || !cookie) return false;
  return safeEqual(cookie, token);
}

/**
 * may this request use the agent (the page and every agent route)? everyone once launched
 * (AI_AGENT_PUBLIC); until then, the preview cookie only
 * @param cookie the preview cookie's value
 * @param launched the launch switch (a test passes it)
 */
export function hasAgentAccess(cookie: string | null | undefined, launched: boolean = AI_AGENT_PUBLIC): boolean {
  return launched || hasPreviewAccess(cookie);
}
