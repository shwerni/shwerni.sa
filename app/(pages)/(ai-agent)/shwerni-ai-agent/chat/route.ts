// React & Next
import { NextResponse, type NextRequest } from "next/server";

// lib
import { agentResponse } from "@/lib/ai-agent/agent";
import { sanitizeAgentMessages } from "@/lib/ai-agent/messages";
import { hasPreviewAccess } from "@/lib/ai-agent/preview";
import { createAgentTools } from "@/lib/ai-agent/tools";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

// constants
import { AI_AGENT_BURST, PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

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

  const tools = createAgentTools();
  const sanitized = await sanitizeAgentMessages(body, tools);
  if (!sanitized.ok) return fail(sanitized.error, 400);

  try {
    return await agentResponse(sanitized.messages, tools, request.signal);
  } catch (error) {
    console.error("[ai-agent]", error);
    return fail("server_error", 500);
  }
}
