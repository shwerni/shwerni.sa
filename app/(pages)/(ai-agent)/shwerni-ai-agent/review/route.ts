// React & Next
import { NextResponse, type NextRequest } from "next/server";

// lib
import { errorLineOf } from "@/lib/ai-agent/usage";
import { agentHuman } from "@/lib/ai-agent/bot-guard";
import { getAgentClient } from "@/lib/ai-agent/client";
import { hasAgentAccess } from "@/lib/ai-agent/preview";
import { confirmAgentReview } from "@/lib/ai-agent/reviews";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

// constants
import { REVIEW_ERRORS } from "@/constants/ai-agent/copy";
import { AI_AGENT_REVIEW_BURST, GUEST_COOKIE, PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

// types
import type { ConfirmReviewResult, ReviewConfirmReason } from "@/lib/ai-agent/schemas";

const NO_STORE = { "Cache-Control": "no-store" };

const answer = (result: ConfirmReviewResult | { error: "not_found" }, status = 200) =>
  NextResponse.json(result, { status, headers: NO_STORE });

const refuse = (reason: ReviewConfirmReason, status: number) =>
  answer({ ok: false, reason, message: REVIEW_ERRORS[reason] }, status);

// POST /shwerni-ai-agent/review: the review card's تأكيد, { oid, session, rate, comment }. the
// preview cookie is the access check (404 without it, like the page); only a signed-in client
// sends (confirmAgentReview: sign_in otherwise), and every order check runs again on the server
// (their own order, paid, completed, within the review days, not reviewed, one send per session).
// the model is never part of this. no usage row: the usage log's endpoints have no review value yet
export async function POST(request: NextRequest) {
  if (!hasAgentAccess(request.cookies.get(PREVIEW_COOKIE)?.value)) return answer({ error: "not_found" }, 404);

  // burst limit per ip, then botid on this same-origin POST, before any other database read
  const ip = await getClientIp();
  if (!(await rateLimit(`ai-agent:review-ip:${ip}`, AI_AGENT_REVIEW_BURST))) return refuse("rate_limited", 429);
  if (!(await agentHuman("AiAgentReview"))) return refuse("rate_limited", 429);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse("invalid_input", 400);
  }

  try {
    const client = await getAgentClient(request.cookies.get(GUEST_COOKIE)?.value);
    return answer(await confirmAgentReview(body, client));
  } catch (error) {
    console.error(`[ai-agent] review: ${errorLineOf(error)}`);
    return refuse("server_error", 500);
  }
}
