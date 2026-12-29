# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T20:49:49.998Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 19 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| consultant | 19 | 19 | 100% | 0 |
| **Overall** | 19 | 19 | 100% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 21, not finished (timeout or error) 0; finished over 3 s: 1, slowest 4467 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 2004 ms, p50 1498, p95 4548 (21 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 21 | 19636 | 0 | 126 | 0.01 | 1613 | 1370 | 2817 |
| gpt-4.1-mini | 33 | 210454 | 84992 | 758 | 0.06 | 2301 | 2064 | 3340 |
| gpt-4.1 (judge) | 19 | 25183 | 0 | 4185 | 0.08 | 2911 | 2588 | 5942 |
| **Total** | | | | | **0.15** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

None.

## Failed runs

None.