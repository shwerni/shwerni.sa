# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T20:42:28.568Z, took 0 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 5 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| reviews | 5 | 5 | 100% | 0 |
| **Overall** | 5 | 5 | 100% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 7, not finished (timeout or error) 0; finished over 3 s: 0, slowest 2932 ms; openai calls in flight at start: - avg for the unfinished, 2 for the finished.

Time to first visible chunk: avg 1957 ms, p50 1535, p95 4002 (7 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 7 | 6601 | 0 | 42 | 0.00 | 1770 | 1409 | 2932 |
| gpt-4.1-mini | 14 | 103098 | 91776 | 274 | 0.01 | 2388 | 2263 | 4423 |
| gpt-4.1 (judge) | 5 | 6561 | 0 | 1475 | 0.02 | 2837 | 2776 | 3206 |
| **Total** | | | | | **0.04** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

None.

## Failed runs

None.