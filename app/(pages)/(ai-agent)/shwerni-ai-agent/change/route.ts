// React & Next
import { NextResponse, type NextRequest } from "next/server";

// lib
import { getAgentClient } from "@/lib/ai-agent/client";
import { confirmAgentChange } from "@/lib/ai-agent/changes";
import { hasPreviewAccess } from "@/lib/ai-agent/preview";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

// constants
import { CHANGE_ERRORS } from "@/constants/ai-agent/consultant";
import { AI_AGENT_CHANGE_BURST, GUEST_COOKIE, PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

// types
import type { ChangeReason, ConfirmChangeResult } from "@/lib/ai-agent/schemas";

const NO_STORE = { "Cache-Control": "no-store" };

const answer = (result: ConfirmChangeResult | { error: "not_found" }, status = 200) =>
  NextResponse.json(result, { status, headers: NO_STORE });

const refuse = (reason: ChangeReason, status: number) =>
  answer({ ok: false, reason, message: CHANGE_ERRORS[reason] }, status);

// POST /shwerni-ai-agent/change: the change card's "تأكيد", { changeId }. the preview cookie is the
// access check (404 without it, like the page); the session decides everything else
// (confirmAgentChange: his own approved consultant, his own pending change, once). the model is
// never part of this
export async function POST(request: NextRequest) {
  if (!hasPreviewAccess(request.cookies.get(PREVIEW_COOKIE)?.value)) return answer({ error: "not_found" }, 404);

  // burst limit per ip
  const ip = await getClientIp();
  if (!(await rateLimit(`ai-agent:change:${ip}`, AI_AGENT_CHANGE_BURST))) return refuse("rate_limited", 429);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse("invalid_input", 400);
  }

  try {
    const client = await getAgentClient(request.cookies.get(GUEST_COOKIE)?.value);
    return answer(await confirmAgentChange(body, client));
  } catch (error) {
    console.error("[ai-agent] change", error);
    return refuse("server_error", 500);
  }
}
