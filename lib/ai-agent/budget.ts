import "server-only";

// shwerni ai agent: the spend caps, checked before any model call. the day's budget (the Setting
// ai_agent/daily_budget_sar, AI_AGENT_DAILY_BUDGET_SAR when missing, read again after
// AI_AGENT_BUDGET_CACHE_MS) against the whole agent's estimated spend since riyadh midnight; then
// one requester's share (AI_AGENT_USER_COST_SAR_DAY): a signed-in account per user, a guest per
// guest cookie and per ip (the ip's only when AI_AGENT_IP_HASH_SECRET is set). the spend is the usage
// log's: the agent and its safety check, nothing else. the cache is this module's, not "use cache":
// a cached data function would be one more file in the actions manifest

// prisma data
import { getSetting } from "@/data/admin/settings/settings";
import { spendSince, type SpendScope } from "@/data/ai-agent/usage";

// constants
import {
  AI_AGENT_BUDGET_CACHE_MS,
  AI_AGENT_BUDGET_SETTING,
  AI_AGENT_DAILY_BUDGET_SAR,
  AI_AGENT_USER_COST_SAR_DAY,
} from "@/constants/ai-agent/limits";

// types
import type { AgentClient } from "@/lib/ai-agent/client";

// riyadh is utc+3 all year
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;

/**
 * the start of the riyadh day a time falls in, as a utc instant
 * @param now the time (default: now)
 */
export function riyadhDayStart(now: Date = new Date()): Date {
  const local = new Date(now.getTime() + RIYADH_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - RIYADH_OFFSET_MS);
}

let cached: { value: number; at: number } | null = null;

/**
 * the day's budget in riyals: the setting when it holds a positive number, else the default
 */
export async function dailyBudgetSar(): Promise<number> {
  if (cached && Date.now() - cached.at < AI_AGENT_BUDGET_CACHE_MS) return cached.value;
  const raw = await getSetting<unknown>(AI_AGENT_BUDGET_SETTING.category, AI_AGENT_BUDGET_SETTING.subKey);
  const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  const budget = Number.isFinite(value) && value > 0 ? value : AI_AGENT_DAILY_BUDGET_SAR;
  cached = { value: budget, at: Date.now() };
  return budget;
}

/**
 * forget the cached budget (tests)
 */
export const resetBudgetCache = () => {
  cached = null;
};

/**
 * may this request call the model: "ok", "budget_cap" (the day's budget is used up) or
 * "user_cost" (this requester's share is)
 * @param client the request's client
 * @param ipHash the request's ip hmac, or null (no per-ip cap)
 */
export async function spendCheck(
  client: Pick<AgentClient, "userId" | "guestKey">,
  ipHash: string | null,
): Promise<"ok" | "budget_cap" | "user_cost"> {
  const since = riyadhDayStart();
  const scopes: SpendScope[] = client.userId
    ? [{ userId: client.userId }]
    : [...(client.guestKey ? [{ guestKey: client.guestKey }] : []), ...(ipHash ? [{ ipHash }] : [])];

  const [budget, total, ...shares] = await Promise.all([
    dailyBudgetSar(),
    spendSince(since, null),
    ...scopes.map((scope) => spendSince(since, scope)),
  ]);
  if (total >= budget) return "budget_cap";
  if (shares.some((share) => share >= AI_AGENT_USER_COST_SAR_DAY)) return "user_cost";
  return "ok";
}
