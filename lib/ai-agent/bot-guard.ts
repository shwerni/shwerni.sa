import "server-only";

// shwerni ai agent: botid on the agent's endpoints that write or reach the model (the chat, the
// confirm, the change, the consent and a saved chat's delete), checked right after the burst limit
// and before any other database read or model call. a bot verdict gets the endpoint's limit answer,
// one usage row where the endpoint has one (LIMIT, limitType "bot"), and counts toward the hourly
// bot alert. who asked, for that answer and that row, comes from the session token only, never the
// database. botid fails open (lib/bot-protection.ts); the browser side is instrumentation-client.ts

// prisma types
import { UserRole, type AiAgentEndpoint } from "@/lib/generated/prisma/enums";

// lib
import { botAlert } from "@/lib/ai-agent/alerts";
import { guestKeyOf, isGuestId, type AgentClient } from "@/lib/ai-agent/client";
import { logEndpointUsage } from "@/lib/ai-agent/usage-log";
import { sessionTokenUser } from "@/lib/auth/guards";
import { checkHuman } from "@/lib/bot-protection";
import { getClientIp } from "@/lib/rate-limit";

// the usage log's limitType (and errorCode) of a bot verdict
export const BOT_LIMIT_TYPE = "bot";

export type BotClient = Pick<AgentClient, "mode" | "userId" | "guestKey" | "ip">;

/**
 * botid's verdict on this request: true when it may go on; false for a bot (counted for the alert)
 * @param action the endpoint's name in the botid log line
 */
export async function agentHuman(action: string): Promise<boolean> {
  if (await checkHuman(action)) return true;
  void botAlert();
  return false;
}

/**
 * a bot verdict's client, to word its answer and write its row: the session token's account (a
 * USER is a client, any other account "other": the consultant lookup is a database read), the guest
 * cookie's key and the ip. never used to allow anything
 * @param guestId the guest cookie's value
 */
export async function botClient(guestId: string | undefined): Promise<BotClient> {
  const [user, ip] = await Promise.all([sessionTokenUser(), getClientIp()]);
  return {
    mode: !user ? "guest" : user.role === UserRole.USER ? "client" : "other",
    userId: user?.id ?? null,
    guestKey: !user && isGuestId(guestId) ? guestKeyOf(guestId) : null,
    ip,
  };
}

/**
 * a bot verdict's usage row (no model call: no tokens)
 * @param endpoint the endpoint
 * @param client the bot verdict's client
 * @param startedAt when the request started (ms)
 */
export const logBotUsage = (endpoint: AiAgentEndpoint, client: BotClient, startedAt: number) =>
  logEndpointUsage(endpoint, client, startedAt, { ok: false, reason: BOT_LIMIT_TYPE }, { [BOT_LIMIT_TYPE]: BOT_LIMIT_TYPE });
