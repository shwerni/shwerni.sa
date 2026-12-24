// React & Next
import { NextResponse, type NextRequest } from "next/server";

// lib
import { checkHuman } from "@/lib/bot-protection";
import { getAgentClient } from "@/lib/ai-agent/client";
import { confirmAgentBooking } from "@/lib/ai-agent/confirm";
import { hasPreviewAccess } from "@/lib/ai-agent/preview";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

// constants
import { CONFIRM_ERRORS } from "@/constants/ai-agent/copy";
import { AI_AGENT_CONFIRM_BURST, GUEST_COOKIE, PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

// types
import type { ConfirmBookingResult } from "@/lib/ai-agent/schemas";

// pay creates the order and the gateway's checkout
export const maxDuration = 30;

const NO_STORE = { "Cache-Control": "no-store" };

const answer = (result: ConfirmBookingResult | { error: "not_found" }, status = 200) =>
  NextResponse.json(result, { status, headers: NO_STORE });

const refuse = (reason: "invalid_input" | "rate_limited" | "server_error", status: number) =>
  answer({ ok: false, reason, message: CONFIRM_ERRORS[reason], alternatives: [] }, status);

// POST /shwerni-ai-agent/confirm: the booking summary card's confirm, { draftId, name?,
// acceptTerms }. the preview cookie is the access check (404 without it, like the page); only a
// signed-in client confirms (confirmAgentBooking: sign_in otherwise). the draft carries the slot
// and the price, the session its owner and the phone
export async function POST(request: NextRequest) {
  if (!hasPreviewAccess(request.cookies.get(PREVIEW_COOKIE)?.value)) return answer({ error: "not_found" }, 404);

  // burst limit per ip, then the Pay action's own first check (botid on this same-origin POST)
  const ip = await getClientIp();
  if (!(await rateLimit(`ai-agent:confirm:${ip}`, AI_AGENT_CONFIRM_BURST))) return refuse("rate_limited", 429);
  if (!(await checkHuman("AiAgentConfirm"))) return refuse("server_error", 403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse("invalid_input", 400);
  }

  try {
    const client = await getAgentClient(request.cookies.get(GUEST_COOKIE)?.value);
    return answer(await confirmAgentBooking(body, client));
  } catch (error) {
    console.error("[ai-agent] confirm", error);
    return refuse("server_error", 500);
  }
}
