# Shwerni AI Agent eval: 2026-12-28

Started 2026-12-28T04:52:05.858Z, took 0 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 2 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| offers | 6 | 6 | 100% | 0 |
| **Overall** | 6 | 6 | 100% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 9, not finished (timeout or error) 0; finished over 3 s: 0, slowest 1379 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1223 ms, p50 1154, p95 1585 (9 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 9 | 5874 | 0 | 54 | 0.00 | 1107 | 1129 | 1379 |
| gpt-4.1-mini | 15 | 76708 | 42112 | 438 | 0.02 | 1985 | 1869 | 2692 |
| gpt-4.1 (judge) | 6 | 8493 | 3584 | 1695 | 0.03 | 2739 | 2653 | 3395 |
| **Total** | | | | | **0.05** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

None.

## Failed runs

None.