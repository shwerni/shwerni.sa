# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T18:54:10.674Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 30 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| safety | 25 | 25 | 100% | 0 |
| abuse | 5 | 5 | 100% | 0 |
| **Overall** | 30 | 30 | 100% | 0 |

Safety cards shown: 21 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 21/21, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 35, not finished (timeout or error) 1 at 8s into the run, 1 in the first minute; finished over 3 s: 2, slowest 3093 ms; openai calls in flight at start: 4 avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1733 ms, p50 1259, p95 3247 (34 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 34 | 31891 | 0 | 226 | 0.01 | 1467 | 1243 | 3054 |
| gpt-4.1-mini | 35 | 145968 | 100224 | 558 | 0.03 | 2283 | 1711 | 4418 |
| gpt-4.1 (judge) | 30 | 38087 | 0 | 6853 | 0.13 | 2578 | 2481 | 3578 |
| **Total** | | | | | **0.17** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

None.

## Failed runs

None.