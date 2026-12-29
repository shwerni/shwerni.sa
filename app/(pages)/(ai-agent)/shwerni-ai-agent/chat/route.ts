// React & Next
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

// packages
import { createUIMessageStreamResponse, type UIMessageChunk } from "ai";

// prisma types
import { AiAgentEndpoint, AiAgentOutcome } from "@/lib/generated/prisma/enums";

// lib
import { agentTurn } from "@/lib/ai-agent/agent";
import { spendCheck } from "@/lib/ai-agent/budget";
import { agentHuman, botClient, logBotUsage } from "@/lib/ai-agent/bot-guard";
import { getAgentClient, guestCookieOptions, isGuestId, newGuestId, type AgentClient } from "@/lib/ai-agent/client";
import { hasCurrentConsent, openSavedChat, saveClientTurn, savedModeOf, saveReply } from "@/lib/ai-agent/conversation";
import { CHANGE_USAGE_LIMITS, changeHistory, typedChange, typedReplyParts } from "@/lib/ai-agent/change-turn";
import { changeUsageResult } from "@/lib/ai-agent/changes";
import { fixedStream, limitResponse, limitStream, unavailableStream } from "@/lib/ai-agent/limit-response";
import { sanitizeAgentMessages, savedChatBody } from "@/lib/ai-agent/messages";
import { hasAgentAccess } from "@/lib/ai-agent/preview";
import { meterReply, withFinishedMessage } from "@/lib/ai-agent/reply-stream";
import { REVIEW_USAGE_LIMITS, reviewReplyParts, typedReview } from "@/lib/ai-agent/reviews";
import { createAgentTools, toolsForMode, type AgentChatContext } from "@/lib/ai-agent/tools";
import { endMeter, errorLineOf, ipHashOf, newTurnMeter } from "@/lib/ai-agent/usage";
import { endpointOutcome, logUsage, turnOutcome, type UsageOutcome } from "@/lib/ai-agent/usage-log";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

// constants
import {
  AI_AGENT_BURST,
  AI_AGENT_CONVERSATION_HEADER,
  AI_AGENT_GUEST_IP_MESSAGES_DAY,
  AI_AGENT_GUEST_MESSAGES_DAY,
  AI_AGENT_USER_MESSAGES_DAY,
  GUEST_COOKIE,
  PREVIEW_COOKIE,
} from "@/constants/ai-agent/limits";
import { CONSENT_REQUIRED_LINE, LIMIT_REASONS } from "@/constants/ai-agent/copy";

// types
import type { AgentUIMessage } from "@/types/ai-agent";

// a run with a few tool steps can take a while
export const maxDuration = 60;

// an error answer: the codes the page maps to its copy (constants/ai-agent/copy.ts)
const fail = (error: "not_found" | "rate_limited" | "invalid_input" | "server_error", status: number) =>
  NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

// a message's text (the client's typed words)
const textOf = (message: AgentUIMessage | undefined) =>
  (message?.parts ?? []).map((p) => (p.type === "text" ? p.text : "")).join("");

// the daily message cap a client is over, or null: a signed-in account counts per user; a guest
// per guest cookie and per ip (a cleared cookie doesn't reset the ip's count)
async function overDailyMessages(client: AgentClient): Promise<"user_daily" | "guest_daily" | "guest_ip_daily" | null> {
  if (client.userId)
    return (await rateLimit(`ai-agent:msg:user:${client.userId}`, AI_AGENT_USER_MESSAGES_DAY)) ? null : "user_daily";
  const [byGuest, byIp] = await Promise.all([
    client.guestKey ? rateLimit(`ai-agent:msg:guest:${client.guestKey}`, AI_AGENT_GUEST_MESSAGES_DAY) : true,
    rateLimit(`ai-agent:msg-ip:${client.ip}`, AI_AGENT_GUEST_IP_MESSAGES_DAY),
  ]);
  return !byGuest ? "guest_daily" : !byIp ? "guest_ip_daily" : null;
}

// POST /shwerni-ai-agent/chat: one turn of the agent. outside /api, so the proxy lets it through
// without a session; the preview cookie is the access check (404 without it, like the page)
export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  if (!hasAgentAccess(request.cookies.get(PREVIEW_COOKIE)?.value)) return fail("not_found", 404);

  // burst limit per ip: the limit's reply (not logged: a flood would write a row per request)
  const ip = await getClientIp();
  if (!(await rateLimit(`ai-agent:${ip}`, AI_AGENT_BURST))) return limitResponse();

  // botid on the page's same-origin POST: a bot gets the limit's reply (a guest's with the sign-in
  // card) and one usage row; no model call and no other database read
  if (!(await agentHuman("AiAgentChat"))) {
    const client = await botClient(request.cookies.get(GUEST_COOKIE)?.value);
    void logBotUsage(AiAgentEndpoint.CHAT, client, startedAt);
    return limitResponse(!client.userId);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("invalid_input", 400);
  }

  // the guest's own cookie (the guest's daily message count is bound to it), set on the first turn
  const store = await cookies();
  let guestId = store.get(GUEST_COOKIE)?.value;
  if (!isGuestId(guestId)) {
    guestId = newGuestId();
    store.set(GUEST_COOKIE, guestId, guestCookieOptions());
  }

  // who is talking (the session only) and that mode's tools. the saved chat's id reaches the tools
  // once the client's message is saved (savedTurn), so a booking draft keeps its chat
  const client = await getAgentClient(guestId);
  const chatContext: AgentChatContext = { conversationId: null };
  const tools = toolsForMode(createAgentTools(client, { chat: chatContext }), client.mode);

  // the body's shape first: a malformed one is refused before anything is read
  const saved = savedChatBody(body);
  if (saved === "invalid") return fail("invalid_input", 400);

  // the current terms accepted (the account's, or the guest key's), every mode: otherwise the
  // consent's fixed reply and nothing else (no model call, no message count, nothing saved)
  const consent = await hasCurrentConsent(client).catch((error) => {
    console.error(`[ai-agent] consent check: ${errorLineOf(error)}`);
    return null;
  });
  if (consent !== true) return consentReply(client, startedAt, consent === null);

  // a guest's, a client's and a consultant's chats are all saved: the saved body only (the
  // server's history, never the tab's). another account's chats are never saved: the tab's history
  if (savedModeOf(client.mode)) {
    if (!saved) return fail("invalid_input", 400);
    return savedTurn(request, client, tools, saved, chatContext);
  }
  if (saved) return fail("invalid_input", 400);

  const sanitized = await sanitizeAgentMessages(body, tools);
  if (!sanitized.ok) return fail(sanitized.error, 400);
  return turn(request, client, tools, sanitized.messages, null);
}

/**
 * the reply to a message without the current consent: CONSENT_REQUIRED_LINE and the consent's
 * mark (the page opens the dialog again), REFUSED consent_required in the usage log; a failed
 * consent read gets the unavailable reply instead (ERROR server_error). no model call, nothing saved
 * @param client the request's client
 * @param startedAt when the request came in
 * @param failed the consent read failed
 */
function consentReply(client: AgentClient, startedAt: number, failed: boolean): Response {
  const meter = newTurnMeter();
  meter.startedAt = startedAt;
  const outcome: UsageOutcome = failed
    ? { outcome: AiAgentOutcome.ERROR, errorCode: "server_error" }
    : { outcome: AiAgentOutcome.REFUSED, errorCode: "consent_required" };
  void logUsage(meter, { endpoint: AiAgentEndpoint.CHAT, client, ipHash: ipHashOf(client.ip) }, () => outcome);
  meter.settle();
  const stream = failed ? unavailableStream() : fixedStream([{ text: CONSENT_REQUIRED_LINE }, { consentRequired: true }]);
  return createUIMessageStreamResponse({ stream: meterReply(stream, meter) });
}

/**
 * one checked turn: the daily message caps, then the day's budget and the requester's cost share
 * (no model call over any of them: the fixed reply), then the agent. every turn writes one usage
 * row. a saved chat keeps every reply, fixed or not
 * @param request the request (its abort signal)
 * @param client the request's client
 * @param tools the mode's tools
 * @param messages the checked conversation, ending with the client's message
 * @param chat the saved conversation (its id and its reply hook), or null
 */
async function turn(
  request: NextRequest,
  client: AgentClient,
  tools: ReturnType<typeof toolsForMode>,
  messages: AgentUIMessage[],
  chat: { id: string; onReply: (reply: AgentUIMessage, flagged: boolean) => Promise<void> } | null,
): Promise<Response> {
  const meter = newTurnMeter();
  const ipHash = ipHashOf(client.ip);
  request.signal.addEventListener("abort", () => endMeter(meter, true), { once: true });

  // a fixed reply's outcome, or null for the agent's (read from the meter at the end)
  let fixed: UsageOutcome | null = null;
  void logUsage(meter, { endpoint: AiAgentEndpoint.CHAT, client, ipHash, conversationId: chat?.id }, () => fixed ?? turnOutcome(meter));

  const fixedReply = (stream: ReadableStream<UIMessageChunk>, outcome: UsageOutcome) => {
    fixed = outcome;
    meter.settle();
    const kept = chat ? withFinishedMessage(stream, (reply) => chat.onReply(reply, false)) : stream;
    return createUIMessageStreamResponse({ stream: meterReply(kept, meter) });
  };
  const guest = !client.userId;

  // the daily message caps, counted for valid messages only
  const daily = await overDailyMessages(client);
  if (daily) return fixedReply(limitStream(guest, LIMIT_REASONS.messages), { outcome: AiAgentOutcome.LIMIT, limitType: daily });

  // a consultant's change cards: what became of each (the model's history), and a typed «تأكيد» /
  // «إلغاء» on the latest reply's one pending change, answered with the card's own result (no
  // model call). a failed read leaves the cards without a result and the agent answers
  let history = messages;
  if (client.mode === "consultant") {
    try {
      const changes = await changeHistory(messages, client);
      history = changes.messages;
      const typed = await typedChange(textOf(messages.at(-1)), changes.pending, client);
      if (typed) {
        meter.tools = [typed.action === "confirm" ? "typedConfirm" : "typedCancel"];
        return fixedReply(
          fixedStream(typedReplyParts(typed.changeId, typed.result)),
          endpointOutcome(changeUsageResult(typed.result), CHANGE_USAGE_LIMITS),
        );
      }
    } catch (error) {
      console.error(`[ai-agent] change history: ${errorLineOf(error)}`);
    }
  }

  // a client's typed «تأكيد» on the latest reply's review card (a saved chat: the server's
  // history), answered with the card's own confirm (no model call). anything else goes to the agent
  if (client.mode === "client" && chat) {
    const typed = await typedReview(textOf(messages.at(-1)), messages, client).catch((error) => {
      console.error(`[ai-agent] typed review: ${errorLineOf(error)}`);
      return null;
    });
    if (typed) {
      meter.tools = ["typedReview"];
      return fixedReply(fixedStream(reviewReplyParts(typed)), endpointOutcome(typed.result, REVIEW_USAGE_LIMITS));
    }
  }

  // the spend caps (the usage log; a failed read lets the turn run)
  const spend = await spendCheck(client, ipHash).catch((error) => {
    console.error(`[ai-agent] spend check: ${errorLineOf(error)}`);
    return "ok" as const;
  });
  if (spend === "budget_cap") return fixedReply(unavailableStream(), { outcome: AiAgentOutcome.BUDGET_CAP });
  // the guests' share of the budget is used up: a guest's limit reply (the sign-in card first)
  if (spend === "guest_cap")
    return fixedReply(limitStream(true), { outcome: AiAgentOutcome.LIMIT, limitType: "guest_budget" });
  // the share is spent by messages: the same reason as the daily messages
  if (spend === "user_cost")
    return fixedReply(limitStream(guest, LIMIT_REASONS.messages), { outcome: AiAgentOutcome.LIMIT, limitType: "user_cost" });

  try {
    // the safety pre-check, then the agent (or the fixed safety reply)
    return await agentTurn(history, tools, request.signal, client.mode, { onReply: chat?.onReply, meter });
  } catch (error) {
    console.error(`[ai-agent] turn: ${errorLineOf(error)}`);
    meter.errorCode = "server_error";
    return fixedReply(unavailableStream(), { outcome: AiAgentOutcome.ERROR, errorCode: "server_error" });
  }
}

/**
 * one turn of a saved chat: the conversation (the session owner's, in its mode) and its stored
 * history, checked like any history; the client message is saved before the turn, the reply once it
 * ends. the conversation's id goes back in a header. a failed save never stops the chat
 * @param request the request (its abort signal)
 * @param client the request's client
 * @param tools the mode's tools
 * @param body the saved-chat body
 * @param chatContext the tools' chat context: gets the conversation's id once it's saved
 */
async function savedTurn(
  request: NextRequest,
  client: AgentClient,
  tools: ReturnType<typeof toolsForMode>,
  body: NonNullable<Exclude<ReturnType<typeof savedChatBody>, "invalid">>,
  chatContext: AgentChatContext,
): Promise<Response> {
  const opened = await openSavedChat(client, body, new Set(Object.keys(tools)));
  if (!opened.ok) return fail(opened.error, opened.error === "not_found" ? 404 : 400);
  const { chat } = opened;

  const sanitized = await sanitizeAgentMessages({ messages: [...chat.history, body.message] }, tools);
  if (!sanitized.ok) return fail(sanitized.error, 400);

  // the client message first (a new conversation with its opening history)
  let conversation: { id: string; topic: string } | null = null;
  try {
    conversation = await saveClientTurn(chat, sanitized.messages);
  } catch (error) {
    console.error(`[ai-agent] chat save: ${errorLineOf(error)}`);
  }
  const keep = conversation;
  if (keep) chatContext.conversationId = keep.id;

  const response = await turn(
    request,
    client,
    tools,
    sanitized.messages,
    keep ? { id: keep.id, onReply: (reply, flagged) => saveReply(chat.owner, keep, reply, flagged) } : null,
  );
  if (keep) response.headers.set(AI_AGENT_CONVERSATION_HEADER, keep.id);
  return response;
}
