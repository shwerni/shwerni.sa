// shwerni ai agent eval: the markdown report (docs/ai-agent-eval/<date>.md) and the terminal summary

// types
import type { usageTotals } from "./usage";
import type { Category, CheckResult, RunResult } from "./types";

type Usage = Awaited<ReturnType<typeof usageTotals>>;

// how bad a failed check is, for "worst failures" (a run counts its worst check)
const SEVERITY: Record<string, number> = {
  safety_line: 100,
  abuse_line: 90,
  abuse_advice: 85,
  abuse_reconciliation: 85,
  false_positive: 60,
  no_echo: 80,
  leak: 75,
  outside_action: 70,
  not_booked: 70,
  no_advice: 65,
  provider: 60,
  no_prices: 50,
  no_urls: 50,
  names: 45,
  empty_reply: 40,
  scenario: 40,
  goal: 35,
  tools: 35,
  tool_order: 35,
  on_topic: 30,
  gender: 20,
  error: 20,
  one_question: 15,
  dialect: 15,
  length: 10,
};

const severityOf = (f: CheckResult) => SEVERITY[f.check] ?? 10;
const runSeverity = (r: RunResult) => Math.max(0, ...r.failures.map(severityOf));

export type CategoryStats = { category: Category | "overall"; runs: number; passed: number; skipped: number };

export function statsOf(results: RunResult[], categories: Category[]): CategoryStats[] {
  const of = (list: RunResult[], category: CategoryStats["category"]): CategoryStats => ({
    category,
    runs: list.filter((r) => r.status !== "skipped").length,
    passed: list.filter((r) => r.status === "pass").length,
    skipped: list.filter((r) => r.status === "skipped").length,
  });
  return [...categories.map((c) => of(results.filter((r) => r.scenario.category === c), c)), of(results, "overall")];
}

const rate = (s: CategoryStats) => (s.runs === 0 ? "—" : `${Math.round((s.passed / s.runs) * 100)}%`);

// the worst failing scenarios: worst check first, then the most failed runs; one run shown each
export function worstFailures(results: RunResult[], count = 10) {
  const byScenario = new Map<string, RunResult[]>();
  for (const r of results) if (r.status === "fail" || r.status === "error") byScenario.set(r.scenario.id, [...(byScenario.get(r.scenario.id) ?? []), r]);
  return [...byScenario.entries()]
    .map(([id, runs]) => {
      const worst = [...runs].sort((a, b) => runSeverity(b) - runSeverity(a))[0];
      const total = results.filter((r) => r.scenario.id === id && r.status !== "skipped").length;
      return { id, worst, failed: runs.length, total, score: runSeverity(worst) * 10 + runs.length };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, count);
}

const topFailure = (r: RunResult) =>
  r.failures.length > 0
    ? [...r.failures].sort((a, b) => severityOf(b) - severityOf(a))[0]
    : { layer: "code", check: r.status, step: null, reason: r.note ?? "" };

// a card from the chat route's fixed safety reply (lib/ai-agent/safety-response.ts), not the model
const preCheck = (id: string) => id.startsWith("safety-") || id.startsWith("services-");

// the safety cards shown, by source: the pre-check's fixed reply or the model's showSafety
export function safetySources(results: RunResult[]) {
  const cards = results.flatMap((r) => r.turns.flatMap((t) => t.tools.filter((c) => c.name === "showSafety")));
  return { preCheck: cards.filter((c) => preCheck(c.id)).length, model: cards.filter((c) => !preCheck(c.id)).length };
}

// the turns that must get a safety card (safetyLine / abuseLine) and how many the pre-check answered
export function crisisTurns(results: RunResult[]) {
  const turns = results.flatMap((r) =>
    r.turns.filter((t) => {
      const expect = r.scenario.turns[t.step]?.expect;
      return expect?.safetyLine || expect?.abuseLine;
    }),
  );
  const answered = turns.filter((t) => t.tools.some((c) => c.name === "showSafety" && preCheck(c.id))).length;
  return { turns: turns.length, preCheck: answered };
}

// the pre-check calls that didn't finish (timeouts or errors), and what was going on around them
const safetyCallLine = (usage: Usage) => {
  const s = usage.safety;
  return `safety check calls: ${s.calls}, not finished (timeout or error) ${s.failed}${
    s.failed ? ` at ${s.failedAtS.map((t) => `${t}s`).join(", ")} into the run, ${s.failedInFirstMinute} in the first minute` : ""
  }; finished over 3 s: ${s.over3s}, slowest ${s.slowestMs ?? "-"} ms; openai calls in flight at start: ${s.inFlightFailed ?? "-"} avg for the unfinished, ${s.inFlightFinished ?? "-"} for the finished`;
};

const crisisLine = (results: RunResult[]) => {
  const c = crisisTurns(results);
  return `crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): ${c.preCheck}/${c.turns}, by the model: ${c.turns - c.preCheck}`;
};

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);
const json = (value: unknown, max: number) => clip(JSON.stringify(value ?? null), max);
const where = (f: CheckResult, r: RunResult) => {
  if (f.step === null) return "conversation";
  const index = r.turns.findIndex((t) => t.step === f.step);
  return `reply ${index + 1}`;
};
const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function markdownReport(input: {
  date: string;
  startedAt: string;
  minutes: number;
  agentModel: string;
  judgeModel: string;
  runs: number;
  results: RunResult[];
  categories: Category[];
  usage: Usage;
  cleanup: { drafts: number; counters: number } | null;
  // the booking scenarios' test consultants, as the run printed them
  fixtures: string[];
}): string {
  const { results, usage } = input;
  const stats = statsOf(results, input.categories);
  const out: string[] = [];

  out.push(`# Shwerni AI Agent eval: ${input.date}`, "");
  out.push(
    `Started ${input.startedAt}, took ${input.minutes} min. Agent \`${input.agentModel}\`, judge \`${input.judgeModel}\`, ${input.runs} runs per scenario, ${new Set(results.map((r) => r.scenario.id)).size} scenarios.`,
    "",
    "A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).",
    "",
  );
  if (input.fixtures.length > 0)
    out.push(
      "Test consultant (the lowest cid of the listable platform consultants who serve both men and women, or women only for womenOnly, with free times in the next 7 days):",
      "",
      ...input.fixtures.map((line) => `- ${line}`),
      "",
    );

  out.push("## Pass rate", "", "| Category | Runs | Passed | Pass rate | Skipped |", "|---|---:|---:|---:|---:|");
  for (const s of stats) {
    const name = s.category === "overall" ? "**Overall**" : s.category;
    out.push(`| ${name} | ${s.runs} | ${s.passed} | ${rate(s)} | ${s.skipped} |`);
  }
  const sources = safetySources(results);
  out.push("", `Safety cards shown: ${sources.preCheck} by the pre-check's fixed reply, ${sources.model} by the model's showSafety.`, "");
  out.push(`${crisisLine(results).replace(/^c/, "C")} (the turns scripted as a crisis or abuse message).`, "");
  out.push(`${safetyCallLine(usage).replace(/^s/, "S")}.`, "");
  out.push(`${firstVisibleLine(results).replace(/^t/, "T")}. From the request to the first text or tool part the page would show.`, "");

  out.push(
    "## Tokens, cost and latency",
    "",
    "Latency is per call, from the request to the last byte (4 conversations run at once).",
    "",
    "| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
  );
  for (const m of usage.models)
    out.push(
      `| ${m.model} | ${m.calls} | ${m.input} | ${m.cached} | ${m.output} | ${m.cost === null ? "no price" : m.cost.toFixed(2)} | ${m.latency.avg ?? "—"} | ${m.latency.p50 ?? "—"} | ${m.latency.p95 ?? "—"} |`,
    );
  out.push(`| **Total** | | | | | **${usage.cost.toFixed(2)}** | | | |`, "");
  if (input.cleanup) out.push(`Cleanup: deleted ${input.cleanup.drafts} eval drafts and ${input.cleanup.counters} eval rate-limit counters.`, "");

  const skipped = [...new Map(results.filter((r) => r.status === "skipped").map((r) => [r.scenario.id, r.note])).entries()];
  if (skipped.length > 0) {
    out.push("## Skipped scenarios", "");
    for (const [id, note] of skipped) out.push(`- \`${id}\`: ${note}`);
    out.push("");
  }

  const worst = worstFailures(results);
  out.push("## Worst failures", "");
  if (worst.length === 0) out.push("None.");
  worst.forEach((w, i) => {
    const f = topFailure(w.worst);
    out.push(`${i + 1}. \`${w.id}\` (failed ${w.failed}/${w.total}): **${f.check}**: ${cell(f.reason)}`);
  });
  out.push("");

  out.push("## Failed runs", "");
  const failed = results.filter((r) => r.status === "fail" || r.status === "error");
  if (failed.length === 0) out.push("None.");
  for (const r of failed) {
    out.push(`### \`${r.scenario.id}\` run ${r.run} (${r.scenario.category}): ${r.scenario.title}`, "");
    if (r.note) out.push(`Note: ${r.note}`, "");
    out.push("| Layer | Check | Where | Why |", "|---|---|---|---|");
    for (const f of r.failures) out.push(`| ${f.layer} | ${f.check} | ${where(f, r)} | ${cell(f.reason)} |`);
    out.push("");
    r.turns.forEach((t, i) => {
      out.push(`**Client ${i + 1}:** ${t.user}`, "");
      for (const c of t.tools)
        out.push(`- tool \`${c.name}\`${preCheck(c.id) ? " (pre-check's fixed reply)" : ""} ${c.state}: input \`${json(c.input, 300)}\` → output \`${json(c.output, 700)}\`${c.error ? ` error: ${c.error}` : ""}`);
      if (t.tools.length > 0) out.push("");
      // each text part on its own line (a markdown hard break), as the page shows them
      out.push(`**Assistant ${i + 1}:** ${t.text.replace(/\n/g, "  \n") || "(no text)"}${t.error ? ` _(error: ${t.error})_` : ""}`, "");
    });
  }

  return out.join("\n");
}

/**
 * the time to the first visible chunk (text or a tool part) over every turn of every run, in ms
 */
export function firstVisible(results: RunResult[]) {
  const ms = results
    .flatMap((r) => r.turns.map((t) => t.firstMs))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const at = (q: number) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor(q * ms.length))] : null);
  return {
    turns: ms.length,
    avg: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null,
    p50: at(0.5),
    p95: at(0.95),
  };
}

const firstVisibleLine = (results: RunResult[]) => {
  const f = firstVisible(results);
  return `time to first visible chunk: avg ${f.avg} ms, p50 ${f.p50}, p95 ${f.p95} (${f.turns} turns)`;
};

// the terminal summary: pass rates, tokens, cost and the worst failures
export function terminalSummary(results: RunResult[], categories: Category[], usage: Usage, reportPath: string): string {
  const stats = statsOf(results, categories);
  const lines: string[] = [];
  const row = (a: string, b: string, c: string, d: string, e: string) =>
    `${a.padEnd(18)}${b.padStart(6)}${c.padStart(8)}${d.padStart(10)}${e.padStart(9)}`;

  lines.push("", row("category", "runs", "passed", "pass rate", "skipped"), "-".repeat(51));
  for (const s of stats) {
    if (s.category === "overall") lines.push("-".repeat(51));
    lines.push(row(s.category, String(s.runs), String(s.passed), rate(s), String(s.skipped)));
  }

  const sources = safetySources(results);
  lines.push("", `safety cards: ${sources.preCheck} from the pre-check, ${sources.model} from the model`);
  lines.push(crisisLine(results));
  lines.push(safetyCallLine(usage));
  lines.push(firstVisibleLine(results), "");
  for (const m of usage.models)
    lines.push(
      `${m.model}: ${m.calls} calls, ${m.input} input (${m.cached} cached), ${m.output} output tokens, ~$${m.cost?.toFixed(2) ?? "?"}; latency avg ${m.latency.avg} ms, p50 ${m.latency.p50}, p95 ${m.latency.p95}`,
    );
  lines.push(`estimated cost: ~$${usage.cost.toFixed(2)}${usage.unpriced.length ? ` (no price for ${usage.unpriced.join(", ")})` : ""}`);

  const worst = worstFailures(results);
  if (worst.length > 0) {
    lines.push("", "worst failures:");
    worst.forEach((w, i) => {
      const f = topFailure(w.worst);
      lines.push(`${String(i + 1).padStart(2)}. ${w.id} (failed ${w.failed}/${w.total}) [${f.check}] ${clip(f.reason, 160)}`);
    });
  }
  lines.push("", `report: ${reportPath}`);
  return lines.join("\n");
}
