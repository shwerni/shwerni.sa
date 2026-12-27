# Shwerni AI Agent eval: 2026-12-27

Started 2026-12-27T19:33:17.769Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 8 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| consultant | 24 | 24 | 100% | 0 |
| **Overall** | 24 | 24 | 100% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 27, not finished (timeout or error) 0; finished over 3 s: 1, slowest 5658 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1900 ms, p50 1542, p95 5747 (27 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 27 | 17520 | 0 | 162 | 0.01 | 1433 | 1107 | 2410 |
| gpt-4.1-mini | 57 | 231022 | 103936 | 1313 | 0.06 | 2027 | 1752 | 3129 |
| gpt-4.1 (judge) | 24 | 30858 | 14720 | 5849 | 0.09 | 2697 | 2410 | 5358 |
| **Total** | | | | | **0.16** | | | |

Cleanup: deleted 0 eval drafts and 18 eval rate-limit counters.

## Worst failures

None.

## Failed runs

None.