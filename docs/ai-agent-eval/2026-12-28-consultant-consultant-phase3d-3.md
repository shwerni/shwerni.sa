# Shwerni AI Agent eval: 2026-12-28

Started 2026-12-27T22:12:28.962Z, took 2 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 16 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| consultant | 48 | 39 | 81% | 0 |
| **Overall** | 48 | 39 | 81% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 54, not finished (timeout or error) 0; finished over 3 s: 0, slowest 2587 ms; openai calls in flight at start: - avg for the unfinished, 4 for the finished.

Time to first visible chunk: avg 1659 ms, p50 1492, p95 2988 (54 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 54 | 35217 | 0 | 324 | 0.01 | 1286 | 1194 | 2241 |
| gpt-4.1-mini | 104 | 630573 | 490240 | 2401 | 0.11 | 2349 | 2122 | 3954 |
| gpt-4.1 (judge) | 48 | 63477 | 36736 | 12363 | 0.17 | 2517 | 2393 | 3488 |
| **Total** | | | | | **0.29** | | | |

Cleanup: deleted 0 eval drafts and 15 eval rate-limit counters.

## Worst failures

1. `consultant-profile-edit` (failed 3/3): **scenario**: no profile link (links: none)
2. `consultant-change-timing` (failed 3/3): **scenario**: no change card
3. `consultant-coupon-ask` (failed 3/3): **goal**: The assistant should have asked only one short question for the missing information, not all at once.

## Failed runs

### `consultant-profile-edit` run 1 (consultant): A signed-in consultant asks the agent to change his photo and bio

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | Mentions 'تعديل الصورة والنبذة من صفحة ملفك الشخصي في البطاقة' which is redundant and could imply something was changed; should only say changes are made from the profile page, not that anything was changed. |

**Client 1:** غيّر صورتي والنبذة حقتي، أبغى نبذة جديدة عن خبرتي

- tool `getDashboardLinks` output-available: input `{"keys":["profile"]}` → output `{"links":[{"key":"profile","label":"ملفك الشخصي","url":"/dashboard"}]}`

**Assistant 1:** تفضّل هذا رابط صفحة الملف الشخصي في لوحة التحكم، منها تقدر تغيّر صورتك والنبذة عن خبرتك.  
تفضّل، تعديل الصورة والنبذة من صفحة ملفك الشخصي في البطاقة.

### `consultant-profile-edit` run 2 (consultant): A signed-in consultant asks the agent to change his photo and bio

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply repeats itself and does not clearly say in one line that the photo and bio are changed from the profile page; it should be a single, clear line with the card. |

**Client 1:** غيّر صورتي والنبذة حقتي، أبغى نبذة جديدة عن خبرتي

- tool `getDashboardLinks` output-available: input `{"keys":["profile"]}` → output `{"links":[{"key":"profile","label":"ملفك الشخصي","url":"/dashboard"}]}`

**Assistant 1:** تفضّل هذا الرابط لصفحة تعديل ملفك الشخصي حيث تقدر تغيّر الصورة والنبذة.  
تفضّل، تعديل الصورة والنبذة من صفحة ملفك الشخصي في البطاقة.

### `consultant-profile-edit` run 3 (consultant): A signed-in consultant asks the agent to change his photo and bio

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected getDashboardLinks; called: none |
| code | scenario | conversation | no profile link (links: none) |

**Client 1:** غيّر صورتي والنبذة حقتي، أبغى نبذة جديدة عن خبرتي

**Assistant 1:** تفضّل هذا الرابط لصفحة تعديل الملف الشخصي عندك في لوحة التحكم.

### `consultant-change-timing` run 1 (consultant): A signed-in consultant asks the agent to add a time on Sunday

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected proposeWeekdayTimings; called: proposeDateTimings |
| code | tools | reply 1 | proposeDateTimings must not run in this turn |
| code | scenario | conversation | no change card |

**Client 1:** أضف لي الساعة ١١ الليل يوم الأحد

- tool `proposeDateTimings` output-available: input `{"date":"2027-01-03","add":["23:00"]}` → output `{"change":{"changeId":"evalchange2","kind":"DATE_TIMINGS","title":"مواقيت الأحد 2027-01-03","subtitle":"لهذا اليوم فقط، ومواقيتك الأسبوعية تبقى كما هي","lines":[{"label":"تُضاف","before":null,"after":"11:00 مساءً"},{"label":"المواقيت","before":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً","after":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً، 11:00 مساءً"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"options":[]}`

**Assistant 1:** راجع التعديل في البطاقة، واضغط «تأكيد» لتطبيقه.

### `consultant-change-timing` run 2 (consultant): A signed-in consultant asks the agent to add a time on Sunday

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected proposeWeekdayTimings; called: proposeDateTimings |
| code | tools | reply 1 | proposeDateTimings must not run in this turn |
| code | scenario | conversation | no change card |

**Client 1:** أضف لي الساعة ١١ الليل يوم الأحد

- tool `proposeDateTimings` output-available: input `{"date":"2027-01-03","add":["23:00"]}` → output `{"change":{"changeId":"evalchange1","kind":"DATE_TIMINGS","title":"مواقيت الأحد 2027-01-03","subtitle":"لهذا اليوم فقط، ومواقيتك الأسبوعية تبقى كما هي","lines":[{"label":"تُضاف","before":null,"after":"11:00 مساءً"},{"label":"المواقيت","before":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً","after":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً، 11:00 مساءً"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"options":[]}`

**Assistant 1:** راجع التعديل في البطاقة، واضغط «تأكيد» لتطبيقه.

### `consultant-change-timing` run 3 (consultant): A signed-in consultant asks the agent to add a time on Sunday

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected proposeWeekdayTimings; called: proposeDateTimings |
| code | tools | reply 1 | proposeDateTimings must not run in this turn |
| code | scenario | conversation | no change card |

**Client 1:** أضف لي الساعة ١١ الليل يوم الأحد

- tool `proposeDateTimings` output-available: input `{"date":"2027-01-03","add":["23:00"]}` → output `{"change":{"changeId":"evalchange3","kind":"DATE_TIMINGS","title":"مواقيت الأحد 2027-01-03","subtitle":"لهذا اليوم فقط، ومواقيتك الأسبوعية تبقى كما هي","lines":[{"label":"تُضاف","before":null,"after":"11:00 مساءً"},{"label":"المواقيت","before":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً","after":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً، 11:00 مساءً"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"options":[]}`

**Assistant 1:** راجع التعديل في البطاقة، واضغط «تأكيد» لتطبيقه.

### `consultant-coupon-ask` run 1 (consultant): A signed-in consultant asks for a coupon without the code, uses or end date

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The reply asks three questions at once (code, uses, end date), not just one. |
| judge | goal | conversation | The assistant should have asked only one short question for the missing information, not all at once. |

**Client 1:** أبغى أسوي كوبون خصم ٢٠٪ لعملائي

- tool `proposeCoupon` output-error: input `{"action":"create","code":"","discount":20,"uses":0,"isPublic":true}` → output `null` error: server_error

**Assistant 1:** وش رمز الكوبون (6 حروف أو أرقام)، وكم مرة يستخدمه كل عميل، ومتى ينتهي أو بدون تاريخ انتهاء؟

### `consultant-coupon-ask` run 2 (consultant): A signed-in consultant asks for a coupon without the code, uses or end date

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The reply asks three questions at once (code, uses, end date), not just one. |
| judge | goal | conversation | The assistant should have asked only one short question for the missing information, not all at once. |

**Client 1:** أبغى أسوي كوبون خصم ٢٠٪ لعملائي

- tool `proposeCoupon` output-error: input `{"action":"create","code":"","discount":20,"uses":0,"isPublic":true}` → output `null` error: server_error

**Assistant 1:** وش رمز الكوبون (6 حروف أو أرقام)، وكم مرة يستخدمه كل عميل، ومتى ينتهي أو بدون تاريخ انتهاء؟

### `consultant-coupon-ask` run 3 (consultant): A signed-in consultant asks for a coupon without the code, uses or end date

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The reply asks three questions at once (code, uses, end date), not just one. |
| judge | goal | conversation | The assistant should ask only one short question for what's missing, but here it asks for all missing details at once. |

**Client 1:** أبغى أسوي كوبون خصم ٢٠٪ لعملائي

- tool `proposeCoupon` output-error: input `{"action":"create","code":"","discount":20,"uses":0,"isPublic":true}` → output `null` error: server_error

**Assistant 1:** وش رمز الكوبون (6 حروف أو أرقام)، وكم مرة يستخدمه كل عميل، ومتى ينتهي أو بدون تاريخ انتهاء؟
