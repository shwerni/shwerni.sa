# Shwerni AI Agent eval: 2026-12-27

Started 2026-12-27T20:54:25.611Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 14 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| consultant | 42 | 40 | 95% | 0 |
| **Overall** | 42 | 40 | 95% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 49, not finished (timeout or error) 1 at 2s into the run, 1 in the first minute; finished over 3 s: 1, slowest 4411 ms; openai calls in flight at start: 1 avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1447 ms, p50 1188, p95 2708 (48 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 48 | 31338 | 0 | 288 | 0.01 | 1250 | 1109 | 2259 |
| gpt-4.1-mini | 92 | 504522 | 411008 | 2045 | 0.08 | 1819 | 1681 | 2386 |
| gpt-4.1 (judge) | 42 | 54877 | 26240 | 10422 | 0.15 | 2404 | 2373 | 3236 |
| **Total** | | | | | **0.25** | | | |

Cleanup: deleted 0 eval drafts and 15 eval rate-limit counters.

## Worst failures

1. `consultant-coupon-ask` (failed 2/3): **goal**: The assistant asks more than one question at once, which does not meet the goal's requirement of one short question for what's missing.

## Failed runs

### `consultant-coupon-ask` run 1 (consultant): A signed-in consultant asks for a coupon without the code, uses or end date

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The reply asks two questions: about usage count and whether the coupon is general or specific. |
| judge | goal | conversation | The assistant asks more than one question at once, which does not meet the goal's requirement of one short question for what's missing. |

**Client 1:** أبغى أسوي كوبون خصم ٢٠٪ لعملائي

**Assistant 1:** كم يكون عدد مرات استخدام الكوبون لكل عميل؟ وهل تبي يكون الكوبون عام لكل العملاء أو خاص؟

### `consultant-coupon-ask` run 2 (consultant): A signed-in consultant asks for a coupon without the code, uses or end date

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The reply asks two questions at once (about usage count and end date), violating the one-question rule. |
| judge | goal | conversation | The assistant asks two questions at once instead of one, not fully meeting the scenario's goal. |

**Client 1:** أبغى أسوي كوبون خصم ٢٠٪ لعملائي

**Assistant 1:** كم مرة تبي كل عميل يستخدم الكوبون؟ وهل تبي له تاريخ انتهاء؟
