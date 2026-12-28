import "server-only";

// shwerni ai agent: the admin's telegram alerts (the existing sender), each at most once per riyadh
// day: the day's spend past AI_AGENT_SPEND_ALERT_SHARE of the budget before
// AI_AGENT_SPEND_ALERT_BEFORE_HOUR, the budget reached, and more than AI_AGENT_BOT_ALERT bot
// verdicts in an hour. numbers only: never a user, a guest, an ip or a message. the once-a-day marks
// and the bot count are rate limit counters (the marks fail closed: a counter that can't count
// sends nothing); an instance remembers a mark it already read, so a later request doesn't count
// again. runs after the response; a failure is logged and never reaches the request

// React & Next
import { after } from "next/server";

// lib
import { telegramAdmin } from "@/lib/api/telegram/telegram";
import { errorLineOf } from "@/lib/ai-agent/usage";
import { rateLimit } from "@/lib/rate-limit";

// constants
import {
  AI_AGENT_BOT_ALERT,
  AI_AGENT_SPEND_ALERT_BEFORE_HOUR,
  AI_AGENT_SPEND_ALERT_SHARE,
} from "@/constants/ai-agent/limits";

// riyadh is utc+3 all year
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;

const ONCE_A_DAY = { limit: 1, window: "1 d" } as const;

// the marks this instance already read (sent here or by another instance)
const marked = new Set<string>();

/**
 * the riyadh date ("yyyy-MM-dd") and hour of a time
 * @param now the time
 */
export function riyadhClock(now: Date): { day: string; hour: number } {
  const local = new Date(now.getTime() + RIYADH_OFFSET_MS);
  return { day: local.toISOString().slice(0, 10), hour: local.getUTCHours() };
}

/**
 * true only the first time an alert is asked for on a riyadh day (the whole site, not one instance)
 * @param alert the alert's name
 * @param day the riyadh date
 */
async function firstToday(alert: string, day: string): Promise<boolean> {
  const key = `ai-agent:alert:${alert}:${day}`;
  if (marked.has(key)) return false;
  const first = await rateLimit(key, ONCE_A_DAY, { failClosed: true });
  marked.add(key);
  return first;
}

/**
 * run an alert after the response (inside a request), its failure logged
 * @param task the alert
 */
function later(task: () => Promise<void>): Promise<void> {
  const run = task().catch((error) => console.error(`[ai-agent] alert: ${errorLineOf(error)}`));
  try {
    after(run);
  } catch {
    // not in a request scope
  }
  return run;
}

const sar = (value: number) => value.toFixed(2);

/**
 * the spend alerts for the day's spend so far: the budget reached, or past the alert's share of it
 * before the alert's hour
 * @param total the whole agent's spend since riyadh midnight, in riyals
 * @param budget the day's budget, in riyals
 * @param now the time (default: now)
 */
export function spendAlerts(total: number, budget: number, now: Date = new Date()): Promise<void> {
  return later(async () => {
    const { day, hour } = riyadhClock(now);
    if (total >= budget) {
      if (await firstToday("budget-cap", day))
        await telegramAdmin(
          `shwerni ai agent: the daily budget is used up (${sar(total)} of ${sar(budget)} SAR). the model is off until riyadh midnight`,
        );
      return;
    }
    if (total <= budget * AI_AGENT_SPEND_ALERT_SHARE || hour >= AI_AGENT_SPEND_ALERT_BEFORE_HOUR) return;
    if (await firstToday("budget-half", day))
      await telegramAdmin(
        `shwerni ai agent: today's spend passed ${AI_AGENT_SPEND_ALERT_SHARE * 100}% of the daily budget before ${AI_AGENT_SPEND_ALERT_BEFORE_HOUR}:00 riyadh (${sar(total)} of ${sar(budget)} SAR)`,
      );
  });
}

/**
 * one bot verdict on an agent endpoint: counted, and the alert when the hour's count passes
 * AI_AGENT_BOT_ALERT (a counter that can't count stays quiet)
 * @param now the time (default: now)
 */
export function botAlert(now: Date = new Date()): Promise<void> {
  return later(async () => {
    if (await rateLimit("ai-agent:alert:bot-count", AI_AGENT_BOT_ALERT)) return;
    if (await firstToday("bots", riyadhClock(now).day))
      await telegramAdmin(
        `shwerni ai agent: more than ${AI_AGENT_BOT_ALERT.limit} requests were refused as bots (botid) within an hour`,
      );
  });
}
