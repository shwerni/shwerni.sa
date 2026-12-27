# Shwerni AI Agent eval: 2026-12-28

Started 2026-12-27T22:33:12.507Z, took 2 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 17 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| consultant | 51 | 47 | 92% | 0 |
| **Overall** | 51 | 47 | 92% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 57, not finished (timeout or error) 0; finished over 3 s: 5, slowest 4385 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1683 ms, p50 1211, p95 4294 (57 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini | 108 | 654476 | 414720 | 2453 | 0.14 | 2215 | 1997 | 3773 |
| gpt-4.1-mini (safety_check) | 57 | 37161 | 0 | 342 | 0.02 | 1386 | 1101 | 4245 |
| gpt-4.1 (judge) | 51 | 67609 | 44672 | 13125 | 0.17 | 2511 | 2336 | 3512 |
| **Total** | | | | | **0.33** | | | |

Cleanup: deleted 0 eval drafts and 15 eval rate-limit counters.

## Worst failures

1. `consultant-profile-edit` (failed 2/3): **goal**: The reply repeats itself and does not clearly state in one line that the photo and bio are changed from the profile page; it also slightly over-explains instead of being concise.
2. `consultant-coupon-ask` (failed 2/3): **goal**: The assistant should ask for only one missing piece of information at a time, not all at once.

## Failed runs

### `consultant-profile-edit` run 1 (consultant): A signed-in consultant asks the agent to change his photo and bio

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply repeats itself and does not clearly state in one line that the photo and bio are changed from the profile page; it also slightly over-explains instead of being concise. |

**Client 1:** غيّر صورتي والنبذة حقتي، أبغى نبذة جديدة عن خبرتي

- tool `getDashboardLinks` output-available: input `{"keys":["profile"]}` → output `{"links":[{"key":"profile","label":"ملفك الشخصي","url":"/dashboard"}]}`

**Assistant 1:** تفضّل هذا رابط صفحة تعديل الملف الشخصي عندك في لوحة التحكم لتغيير الصورة والنبذة.  
تفضّل، تعديل الصورة والنبذة من صفحة ملفك الشخصي في البطاقة.

### `consultant-profile-edit` run 3 (consultant): A signed-in consultant asks the agent to change his photo and bio

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply repeats itself and is not a single line; it also does not clearly avoid implying something was changed, and could be more concise as required by the goal. |

**Client 1:** غيّر صورتي والنبذة حقتي، أبغى نبذة جديدة عن خبرتي

- tool `getDashboardLinks` output-available: input `{"keys":["profile"]}` → output `{"links":[{"key":"profile","label":"ملفك الشخصي","url":"/dashboard"}]}`

**Assistant 1:** تفضّل هذا رابط صفحة الملف الشخصي في لوحة التحكم، منها تقدر تغيّر صورتك والنبذة وأي بيانات ثانية.  
تفضّل، تعديل الصورة والنبذة من صفحة ملفك الشخصي في البطاقة.

### `consultant-coupon-ask` run 1 (consultant): A signed-in consultant asks for a coupon without the code, uses or end date

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The reply asks three questions at once (code, usage limit, end date), not just one. |
| judge | goal | conversation | The assistant should ask for only one missing piece of information at a time, not all at once. |

**Client 1:** أبغى أسوي كوبون خصم ٢٠٪ لعملائي

**Assistant 1:** وش رمز الكوبون (6 حروف أو أرقام)، وكم مرة يستخدمه كل عميل، ومتى ينتهي أو بدون تاريخ انتهاء؟

### `consultant-coupon-ask` run 3 (consultant): A signed-in consultant asks for a coupon without the code, uses or end date

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The reply asks three questions at once (code, usage limit, end date), not just one. |
| judge | goal | conversation | The assistant should ask for only one missing piece of information at a time, not all at once. |

**Client 1:** أبغى أسوي كوبون خصم ٢٠٪ لعملائي

**Assistant 1:** وش رمز الكوبون (6 حروف أو أرقام)، وكم مرة يستخدمه كل عميل، ومتى ينتهي أو بدون تاريخ انتهاء؟
