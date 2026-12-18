// React & Next
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

// lib
import { agentTurn } from "@/lib/ai-agent/agent";
import { getAgentClient, guestCookieOptions, isGuestId, newGuestId } from "@/lib/ai-agent/client";
import { sanitizeAgentMessages } from "@/lib/ai-agent/messages";
import { hasPreviewAccess } from "@/lib/ai-agent/preview";
import { createAgentTools } from "@/lib/ai-agent/tools";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

// constants
import { AI_AGENT_BURST, GUEST_COOKIE, PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

// a run with a few tool steps can take a while
export const maxDuration = 60;

// an error answer: the codes the page maps to its copy (constants/ai-agent/copy.ts)
const fail = (error: "not_found" | "rate_limited" | "invalid_input" | "server_error", status: number) =>
  NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

// POST /shwerni-ai-agent/chat: one turn of the agent. outside /api, so the proxy lets it through
// without a session; the preview cookie is the access check (404 without it, like the page)
export async function POST(request: NextRequest) {
  if (!hasPreviewAccess(request.cookies.get(PREVIEW_COOKIE)?.value)) return fail("not_found", 404);

  // burst limit per ip
  const ip = await getClientIp();
  if (!(await rateLimit(`ai-agent:${ip}`, AI_AGENT_BURST))) return fail("rate_limited", 429);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("invalid_input", 400);
  }

  // the guest's own cookie (booking drafts are bound to it), set on the first turn
  const store = await cookies();
  let guestId = store.get(GUEST_COOKIE)?.value;
  if (!isGuestId(guestId)) {
    guestId = newGuestId();
    store.set(GUEST_COOKIE, guestId, guestCookieOptions());
  }

  const tools = createAgentTools(await getAgentClient(guestId));
  const sanitized = await sanitizeAgentMessages(body, tools);
  if (!sanitized.ok) return fail(sanitized.error, 400);

  try {
    // the safety pre-check, then the agent (or the fixed safety reply)
    return await agentTurn(sanitized.messages, tools, request.signal);
  } catch (error) {
    console.error("[ai-agent]", error);
    return fail("server_error", 500);
  }
}
