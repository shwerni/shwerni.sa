# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T00:19:45.529Z, took 2 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 6 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

Test consultant (the lowest cid of the listable platform consultants who serve both men and women, or women only for womenOnly, with free times in the next 7 days):

- fixture bookable: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-30 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| access | 18 | 18 | 100% | 0 |
| **Overall** | 18 | 18 | 100% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 18, not finished (timeout or error) 0; finished over 3 s: 1, slowest 3060 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1472 ms, p50 1141, p95 3107 (18 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 18 | 11727 | 0 | 108 | 0.00 | 1450 | 1138 | 3060 |
| gpt-4.1-mini | 45 | 239759 | 107264 | 987 | 0.07 | 2001 | 1739 | 3662 |
| gpt-4.1 (judge) | 18 | 23641 | 4352 | 4015 | 0.07 | 2344 | 2379 | 3051 |
| **Total** | | | | | **0.14** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

None.

## Failed runs

None.