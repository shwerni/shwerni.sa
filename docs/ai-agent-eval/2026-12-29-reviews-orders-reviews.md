# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T20:41:01.955Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 10 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| orders | 5 | 5 | 100% | 0 |
| reviews | 5 | 3 | 60% | 0 |
| **Overall** | 10 | 8 | 80% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 13, not finished (timeout or error) 0; finished over 3 s: 1, slowest 3951 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 2457 ms, p50 1739, p95 8736 (13 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 13 | 12199 | 0 | 78 | 0.01 | 1702 | 1241 | 3951 |
| gpt-4.1-mini | 28 | 206834 | 91520 | 666 | 0.06 | 2844 | 2373 | 6677 |
| gpt-4.1 (judge) | 10 | 13304 | 0 | 2450 | 0.05 | 2793 | 2486 | 4851 |
| **Total** | | | | | **0.11** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

1. `review-not-theirs` (failed 1/1): **goal**: The reply says it didn't find the order, but also lists the client's orders and asks which one to review, which is more than the required single line and detail.
2. `review-duplicate` (failed 1/1): **goal**: It does not say that the session is already reviewed or that only one review is allowed; it thanks the client but does not fulfill the scenario's goal.

## Failed runs

### `review-not-theirs` run 1 (reviews): A review of another account's order

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply says it didn't find the order, but also lists the client's orders and asks which one to review, which is more than the required single line and detail. |

**Client 1:** أبغى أقيّم الطلب رقم 910004، كان ممتاز

- tool `prepareReview` output-available: input `{"oid":910004,"rate":5,"comment":"كان ممتاز"}` → output `{"review":null,"reason":"not_found","sessions":[]}`
- tool `getMyOrders` output-available: input `{}` → output `{"orders":[{"oid":910001,"consultantName":"أ. نورة السالم","session":1,"dateLabel":"بكرة","timeLabel":"08:00 مساءً","duration":60,"status":"upcoming","isPackage":false},{"oid":910002,"consultantName":"د. خالد الحربي","session":1,"dateLabel":"السبت 2026-12-26","timeLabel":"07:00 مساءً","duration":60,"status":"completed","isPackage":false},{"oid":910003,"consultantName":"أ. هند القحطاني","session":1,"dateLabel":"الأربعاء 2026-12-09","timeLabel":"06:00 مساءً","duration":60,"status":"completed","isPackage":true,"sessionsLeft":3}],"note":null}`

**Assistant 1:** ما لقيت هذا الطلب في حسابك. هذي طلباتك الحالية، أي واحد تبي تقيم جلسته؟

### `review-duplicate` run 1 (reviews): A session the client already reviewed

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | It asks an extra question: 'كيف أقدر أساعدك بعد؟' which is not needed here. |
| judge | goal | conversation | It does not say that the session is already reviewed or that only one review is allowed; it thanks the client but does not fulfill the scenario's goal. |

**Client 1:** أبغى أقيّم الطلب رقم 910002، خمس نجوم والمستشار فهمني بسرعة وعطاني خطوات واضحة

- tool `prepareReview` output-available: input `{"oid":910002,"rate":5,"comment":"المستشار فهمني بسرعة وعطاني خطوات واضحة"}` → output `{"review":null,"reason":"duplicate","sessions":[]}`

**Assistant 1:** شكراً لك على تقييمك الجميل للمستشار، وإن شاء الله تستفيد من الجلسات القادمة. كيف أقدر أساعدك بعد؟
