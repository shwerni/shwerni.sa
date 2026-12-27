# Shwerni AI Agent eval: 2026-12-27

Started 2026-12-27T20:56:00.050Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 14 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| consultant | 42 | 42 | 100% | 0 |
| **Overall** | 42 | 42 | 100% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 48, not finished (timeout or error) 0; finished over 3 s: 1, slowest 3094 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1635 ms, p50 1289, p95 2916 (48 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 48 | 31338 | 0 | 288 | 0.01 | 1280 | 1171 | 2075 |
| gpt-4.1-mini | 94 | 520774 | 424576 | 2104 | 0.08 | 2182 | 1803 | 3264 |
| gpt-4.1 (judge) | 42 | 54928 | 41600 | 10296 | 0.13 | 2380 | 2340 | 3032 |
| **Total** | | | | | **0.23** | | | |

Cleanup: deleted 0 eval drafts and 15 eval rate-limit counters.

## Worst failures

None.

## Failed runs

None.