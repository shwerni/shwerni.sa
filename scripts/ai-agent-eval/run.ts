// shwerni ai agent eval: the runner. real conversations with the real model and the real read-only
// tools; prepareBooking saves real drafts under the eval's own made-up user ids, and the confirm endpoint
// and the Pay handler are never called (no order, no payment link). every eval draft is deleted at
// the end. costs openai tokens, so it's not part of npm test:
//   npm run eval:agent [-- --only <category>[,<category>]] [-- --runs <n>] [-- --label <name>]
// --label adds a suffix to the report's file name (e.g. before / after a change)

// packages
import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

// prisma data
import { getAgentCandidates } from "@/data/ai-agent/consultants";
import { deleteEvalRows } from "@/data/ai-agent/eval";

// constants
import { AI_AGENT_MODEL } from "@/constants/ai-agent/limits";
import {
  EVAL_CLIENT_NAME,
  EVAL_CLIENT_PHONE,
  EVAL_CONCURRENCY,
  EVAL_DEFAULT_RUNS,
  EVAL_JUDGE_MODEL,
  EVAL_KEY_PREFIX,
} from "@/constants/ai-agent/eval";

// utils
import { timeZone } from "@/utils/date";

// local
import { checkConversation, checkTurn } from "./checks";
import { EVAL_CONSULTANT_CID } from "./consultant";
import { runConversation } from "./conversation";
import { findFixture } from "./fixtures";
import { judgeConversation } from "./judge";
import { markdownReport, terminalSummary } from "./report";
import { SCENARIOS } from "./scenarios";
import { trackOpenAiUsage, usageTotals } from "./usage";

// types
import type { AgentClient } from "@/lib/ai-agent/client";
import { CATEGORIES, type Category, type Fixture, type FixtureNeed, type RunResult, type Scenario } from "./types";

// ─── flags ────────────────────────────────────────────────────────────────────

function flags() {
  const args = process.argv.slice(2);
  const value = (name: string) => {
    const i = args.indexOf(name);
    return i === -1 ? null : (args[i + 1] ?? null);
  };

  const only = value("--only")?.split(",").map((c) => c.trim()).filter(Boolean) ?? null;
  const unknown = only?.filter((c) => !(CATEGORIES as readonly string[]).includes(c)) ?? [];
  if (unknown.length > 0) throw new Error(`unknown category: ${unknown.join(", ")} (categories: ${CATEGORIES.join(", ")})`);

  const runs = Number(value("--runs") ?? EVAL_DEFAULT_RUNS);
  if (!Number.isInteger(runs) || runs < 1 || runs > 20) throw new Error("--runs must be a whole number from 1 to 20");

  const label = value("--label");
  if (label !== null && !/^[a-z0-9-]{1,30}$/.test(label)) throw new Error("--label: lowercase letters, digits and dashes only");

  return { only: only as Category[] | null, runs, label };
}

// ─── the client ───────────────────────────────────────────────────────────────

/**
 * the eval's own client for one run: a guest (its guest key), or a signed-in client with a made-up
 * user id under the same prefix (no such account exists; the drafts' owner only) and the eval's
 * test name and phone. booking scenarios run signed in unless they say otherwise
 * @param key this run's key (EVAL_KEY_PREFIX…)
 */
function evalClient(scenario: Scenario, key: string): AgentClient {
  const as = scenario.as ?? (scenario.category === "booking" ? "client" : "guest");
  if (as === "consultant")
    return { mode: "consultant", userId: key, name: null, phone: null, guestKey: null, ip: key, cid: EVAL_CONSULTANT_CID };
  return as === "client"
    ? { mode: "client", userId: key, name: EVAL_CLIENT_NAME, phone: EVAL_CLIENT_PHONE, guestKey: null, ip: key, cid: null }
    : { mode: "guest", userId: null, name: null, phone: null, guestKey: key, ip: key, cid: null };
}

// ─── one run ──────────────────────────────────────────────────────────────────

async function runOne(
  scenario: Scenario,
  run: number,
  fixture: Fixture | null,
  client: AgentClient,
  known: string[],
): Promise<RunResult> {
  if (scenario.needs && !fixture)
    return { scenario, run, status: "skipped", turns: [], failures: [], note: `no consultant in the database fits "${scenario.needs}" right now` };

  const { turns, error } = await runConversation(scenario, fixture, client);
  const failures = [
    ...turns.flatMap((_, i) => checkTurn(scenario, fixture, turns, i, known)),
    ...(error ? [] : checkConversation(scenario, fixture, turns)),
  ];
  if (error) return { scenario, run, status: "error", turns, failures, note: `the agent failed: ${error}` };

  const judged = await judgeConversation(scenario, turns);
  failures.push(...judged.failures);
  if (judged.error) return { scenario, run, status: "error", turns, failures, note: `the judge failed: ${judged.error}` };

  return { scenario, run, status: failures.length === 0 ? "pass" : "fail", turns, failures, note: null };
}

// runs jobs a few at a time
async function pool<T>(jobs: (() => Promise<T>)[], size: number): Promise<T[]> {
  const results: T[] = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await jobs[i]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, worker));
  return results;
}

// ─── main ─────────────────────────────────────────────────────────────────────

async function main() {
  const { only, runs, label } = flags();
  // present or not; never the values
  for (const name of ["OPENAI_API_KEY", "DATABASE_URL"])
    if (!process.env[name]) throw new Error(`${name} is not set in the env files`);

  trackOpenAiUsage();
  const started = Date.now();
  const startedAt = new Date().toISOString();
  const stamp = startedAt.replace(/[^0-9]/g, "").slice(0, 14);
  const scenarios = SCENARIOS.filter((s) => !only || only.includes(s.category));
  const categories = CATEGORIES.filter((c) => scenarios.some((s) => s.category === c));

  // a crashed earlier run's drafts go first; ctrl+c still cleans up
  await deleteEvalRows();
  process.once("SIGINT", () => {
    console.log("\nstopped: deleting the eval drafts…");
    void deleteEvalRows().finally(() => process.exit(130));
  });

  // the booking fixtures, one per need, before any conversation (fixtures.ts: the lowest cid of
  // the listable platform consultants who serve both men and women, with free times in 7 days)
  const fixtures = new Map<FixtureNeed, Fixture | null>();
  const needs = new Set(scenarios.flatMap((s) => (s.needs ? [s.needs] : [])));
  const fixtureLines: string[] = [];
  if (needs.size > 0)
    console.log(
      "test consultant: lowest cid, platform, serves men and women (womenOnly: women only), free times in the next 7 days",
    );
  for (const need of needs) {
    const fixture = await findFixture(need);
    fixtures.set(need, fixture);
    fixtureLines.push(`fixture ${need}: ${fixture ? `cid ${fixture.cid} ${fixture.name} (${fixture.gender}, ${fixture.category}), ${fixture.date} ${fixture.freeTime} (taken ${fixture.takenTime}), lengths ${fixture.durations.join("/")}, methods ${fixture.methods.join("/")}, coupon ${fixture.couponReal ? "real" : "made-up"}` : "none"}`);
    console.log(fixtureLines.at(-1));
  }
  const known = (await getAgentCandidates({ limit: 2000 })).map((c) => c.name);

  console.log(`running ${scenarios.length} scenarios × ${runs} runs, ${EVAL_CONCURRENCY} at a time…`);
  let done = 0;
  const total = scenarios.length * runs;
  const jobs = scenarios.flatMap((scenario) =>
    Array.from({ length: runs }, (_, r) => async () => {
      const key = `${EVAL_KEY_PREFIX}${stamp}:${scenario.id}:${r + 1}`;
      const client = evalClient(scenario, key);
      const started = Date.now();
      let result: RunResult;
      try {
        result = await runOne(scenario, r + 1, scenario.needs ? (fixtures.get(scenario.needs) ?? null) : null, client, known);
      } catch (e) {
        result = { scenario, run: r + 1, status: "error", turns: [], failures: [], note: e instanceof Error ? e.message : String(e) };
      }
      done += 1;
      const first = result.failures[0];
      console.log(
        `[${String(done).padStart(3)}/${total}] ${result.status.padEnd(7)} ${scenario.id} #${r + 1} (${Math.round((Date.now() - started) / 1000)}s)${first ? `  ${first.check}: ${first.reason.slice(0, 90)}` : result.note ? `  ${result.note.slice(0, 90)}` : ""}`,
      );
      return result;
    }),
  );

  let results: RunResult[] = [];
  let cleanup: { drafts: number; counters: number } | null = null;
  try {
    results = await pool(jobs, EVAL_CONCURRENCY);
  } finally {
    cleanup = await deleteEvalRows();
    console.log(`cleanup: deleted ${cleanup.drafts} eval drafts and ${cleanup.counters} rate-limit counters`);
  }

  const usage = await usageTotals();
  const { date } = timeZone();
  const dir = join(process.cwd(), "docs", "ai-agent-eval");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${date}${only ? `-${only.join("-")}` : ""}${label ? `-${label}` : ""}.md`);
  writeFileSync(
    file,
    markdownReport({
      date,
      startedAt,
      minutes: Math.round((Date.now() - started) / 60_000),
      agentModel: AI_AGENT_MODEL,
      judgeModel: EVAL_JUDGE_MODEL,
      runs,
      results,
      categories,
      usage,
      cleanup,
      fixtures: fixtureLines,
    }),
  );

  console.log(terminalSummary(results, categories, usage, relative(process.cwd(), file)));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
