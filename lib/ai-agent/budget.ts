import "server-only";

// shwerni ai agent: the spend caps, checked before any model call. the day's budget (the Setting
// ai_agent/daily_budget_sar, AI_AGENT_DAILY_BUDGET_SAR when missing, read again after
// AI_AGENT_BUDGET_CACHE_MS) against the whole agent's estimated spend since riyadh midnight; then
// a guest, the guests' share of it (the Setting ai_agent/daily_budget_guest_sar,
// AI_AGENT_DAILY_BUDGET_GUEST_SAR when missing) against all guests' spend; then one requester's
// share (AI_AGENT_USER_COST_SAR_DAY): a signed-in account per user, a guest per guest cookie and per
// ip (the ip's only when AI_AGENT_IP_HASH_SECRET is set). the spend is the usage log's: the agent and
// its safety check, nothing else. the cache is this module's, not "use cache": a cached data
// function would be one more file in the actions manifest. each check also feeds the spend alerts

// prisma data
import { getSetting } from "@/data/admin/settings/settings";
import { spendSince, type SpendScope } from "@/data/ai-agent/usage";

// prisma types
import { AiAgentUsageMode } from "@/lib/generated/prisma/enums";

// lib
import { spendAlerts } from "@/lib/ai-agent/alerts";

// constants
import {
  AI_AGENT_BUDGET_CACHE_MS,
  AI_AGENT_BUDGET_SETTING,
  AI_AGENT_DAILY_BUDGET_GUEST_SAR,
  AI_AGENT_DAILY_BUDGET_SAR,
  AI_AGENT_GUEST_BUDGET_SETTING,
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

// the settings read, by sub key
const cached = new Map<string, { value: number; at: number }>();

/**
 * a riyals setting: its positive number, else the default; read again after AI_AGENT_BUDGET_CACHE_MS
 * @param setting the setting's category and sub key
 * @param fallback the default
 */
async function sarSetting(setting: { category: string; subKey: string }, fallback: number): Promise<number> {
  const hit = cached.get(setting.subKey);
  if (hit && Date.now() - hit.at < AI_AGENT_BUDGET_CACHE_MS) return hit.value;
  const raw = await getSetting<unknown>(setting.category, setting.subKey);
  const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  const sar = Number.isFinite(value) && value > 0 ? value : fallback;
  cached.set(setting.subKey, { value: sar, at: Date.now() });
  return sar;
}

/**
 * the day's budget in riyals: the setting when it holds a positive number, else the default
 */
export const dailyBudgetSar = () => sarSetting(AI_AGENT_BUDGET_SETTING, AI_AGENT_DAILY_BUDGET_SAR);

/**
 * the guests' share of the day's budget in riyals: the setting when it holds a positive number, else
 * the default
 */
export const guestBudgetSar = () => sarSetting(AI_AGENT_GUEST_BUDGET_SETTING, AI_AGENT_DAILY_BUDGET_GUEST_SAR);

/**
 * forget the cached settings (tests)
 */
export const resetBudgetCache = () => {
  cached.clear();
};

/**
 * may this request call the model: "ok", "budget_cap" (the day's budget is used up), "guest_cap"
 * (a guest, and the guests' share is) or "user_cost" (this requester's share is)
 * @param client the request's client
 * @param ipHash the request's ip hmac, or null (no per-ip cap)
 */
export async function spendCheck(
  client: Pick<AgentClient, "userId" | "guestKey">,
  ipHash: string | null,
): Promise<"ok" | "budget_cap" | "guest_cap" | "user_cost"> {
  const since = riyadhDayStart();
  const guest = !client.userId;
  const scopes: SpendScope[] = client.userId
    ? [{ userId: client.userId }]
    : [...(client.guestKey ? [{ guestKey: client.guestKey }] : []), ...(ipHash ? [{ ipHash }] : [])];

  const [budget, total, guestBudget, guestTotal, ...shares] = await Promise.all([
    dailyBudgetSar(),
    spendSince(since, null),
    guest ? guestBudgetSar() : Infinity,
    guest ? spendSince(since, { mode: AiAgentUsageMode.GUEST }) : 0,
    ...scopes.map((scope) => spendSince(since, scope)),
  ]);
  void spendAlerts(total, budget);
  if (total >= budget) return "budget_cap";
  if (guestTotal >= guestBudget) return "guest_cap";
  if (shares.some((share) => share >= AI_AGENT_USER_COST_SAR_DAY)) return "user_cost";
  return "ok";
}
