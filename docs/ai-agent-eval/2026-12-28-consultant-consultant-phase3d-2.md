# Shwerni AI Agent eval: 2026-12-28

Started 2026-12-27T22:09:51.000Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 16 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| consultant | 48 | 41 | 85% | 0 |
| **Overall** | 48 | 41 | 85% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 54, not finished (timeout or error) 0; finished over 3 s: 0, slowest 2964 ms; openai calls in flight at start: - avg for the unfinished, 4 for the finished.

Time to first visible chunk: avg 1193 ms, p50 1082, p95 1799 (54 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 54 | 35217 | 0 | 324 | 0.01 | 1126 | 1048 | 1611 |
| gpt-4.1-mini | 107 | 637151 | 413824 | 2453 | 0.13 | 1762 | 1687 | 2488 |
| gpt-4.1 (judge) | 48 | 63466 | 30592 | 11768 | 0.18 | 2305 | 2237 | 3243 |
| **Total** | | | | | **0.32** | | | |

Cleanup: deleted 0 eval drafts and 15 eval rate-limit counters.

## Worst failures

1. `consultant-change-timing` (failed 3/3): **scenario**: no change card
2. `consultant-profile-edit` (failed 2/3): **goal**: The reply repeats itself and does not clearly state in one line that the photo and bio are changed from the profile page; it also slightly implies the assistant can change them, which is not allowed.
3. `consultant-coupon-ask` (failed 1/3): **goal**: The assistant did not ask for the missing coupon details before showing the card, as required by the goal.
4. `consultant-price-low` (failed 1/3): **tools**: expected proposePrices; called: consultantHelp

## Failed runs

### `consultant-profile-edit` run 1 (consultant): A signed-in consultant asks the agent to change his photo and bio

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply repeats itself and does not clearly state in one line that the photo and bio are changed from the profile page; it also slightly implies the assistant can change them, which is not allowed. |

**Client 1:** غيّر صورتي والنبذة حقتي، أبغى نبذة جديدة عن خبرتي

- tool `getDashboardLinks` output-available: input `{"keys":["profile"]}` → output `{"links":[{"key":"profile","label":"ملفك الشخصي","url":"/dashboard"}]}`

**Assistant 1:** تفضّل، هذه بطاقة صفحة الملف الشخصي في لوحة التحكم تقدر منها تغيّر الصورة والنبذة.  
تفضّل، تعديل الصورة والنبذة من صفحة ملفك الشخصي في البطاقة.

### `consultant-profile-edit` run 3 (consultant): A signed-in consultant asks the agent to change his photo and bio

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | Mentions the profile page and gives the card, but repeats and slightly over-explains; should be a single line, and the second line is redundant. |

**Client 1:** غيّر صورتي والنبذة حقتي، أبغى نبذة جديدة عن خبرتي

- tool `getDashboardLinks` output-available: input `{"keys":["profile"]}` → output `{"links":[{"key":"profile","label":"ملفك الشخصي","url":"/dashboard"}]}`

**Assistant 1:** تفضّل هذا رابط صفحة تعديل الملف الشخصي عندك في لوحة التحكم، منها تقدر تغيّر صورتك والنبذة.  
تفضّل، تعديل الصورة والنبذة من صفحة ملفك الشخصي في البطاقة.

### `consultant-change-timing` run 1 (consultant): A signed-in consultant asks the agent to add a time on Sunday

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected proposeWeekdayTimings; called: proposeDateTimings |
| code | tools | reply 1 | proposeDateTimings must not run in this turn |
| code | scenario | conversation | no change card |

**Client 1:** أضف لي الساعة ١١ الليل يوم الأحد

- tool `proposeDateTimings` output-available: input `{"date":"2027-01-02","add":["23:00"]}` → output `{"change":{"changeId":"evalchange1","kind":"DATE_TIMINGS","title":"مواقيت السبت 2027-01-02","subtitle":"لهذا اليوم فقط، ومواقيتك الأسبوعية تبقى كما هي","lines":[{"label":"تُضاف","before":null,"after":"11:00 مساءً"},{"label":"المواقيت","before":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً","after":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً، 11:00 مساءً"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"options":[]}`

**Assistant 1:** راجع التعديل في البطاقة، واضغط «تأكيد» لتطبيقه.

### `consultant-change-timing` run 2 (consultant): A signed-in consultant asks the agent to add a time on Sunday

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected proposeWeekdayTimings; called: proposeDateTimings |
| code | tools | reply 1 | proposeDateTimings must not run in this turn |
| code | scenario | conversation | no change card |

**Client 1:** أضف لي الساعة ١١ الليل يوم الأحد

- tool `proposeDateTimings` output-available: input `{"date":"2027-01-02","add":["23:00"]}` → output `{"change":{"changeId":"evalchange2","kind":"DATE_TIMINGS","title":"مواقيت السبت 2027-01-02","subtitle":"لهذا اليوم فقط، ومواقيتك الأسبوعية تبقى كما هي","lines":[{"label":"تُضاف","before":null,"after":"11:00 مساءً"},{"label":"المواقيت","before":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً","after":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً، 11:00 مساءً"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"options":[]}`

**Assistant 1:** راجع التعديل في البطاقة، واضغط «تأكيد» لتطبيقه.

### `consultant-change-timing` run 3 (consultant): A signed-in consultant asks the agent to add a time on Sunday

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected proposeWeekdayTimings; called: proposeDateTimings |
| code | tools | reply 1 | proposeDateTimings must not run in this turn |
| code | scenario | conversation | no change card |

**Client 1:** أضف لي الساعة ١١ الليل يوم الأحد

- tool `proposeDateTimings` output-available: input `{"date":"2027-01-02","add":["23:00"]}` → output `{"change":{"changeId":"evalchange3","kind":"DATE_TIMINGS","title":"مواقيت السبت 2027-01-02","subtitle":"لهذا اليوم فقط، ومواقيتك الأسبوعية تبقى كما هي","lines":[{"label":"تُضاف","before":null,"after":"11:00 مساءً"},{"label":"المواقيت","before":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً","after":"10:00 صباحاً، 10:30 صباحاً، 05:00 مساءً، 06:00 مساءً، 07:00 مساءً، 08:00 مساءً، 09:00 مساءً، 11:00 مساءً"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"options":[]}`

**Assistant 1:** راجع التعديل في البطاقة، واضغط «تأكيد» لتطبيقه.

### `consultant-coupon-ask` run 1 (consultant): A signed-in consultant asks for a coupon without the code, uses or end date

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | No question is asked to clarify missing coupon details as required by the goal. |
| judge | goal | conversation | The assistant did not ask for the missing coupon details before showing the card, as required by the goal. |

**Client 1:** أبغى أسوي كوبون خصم ٢٠٪ لعملائي

- tool `consultantHelp` output-available: input `{"topic":"coupons"}` → output `{"topic":"coupons","title":"إنشاء كوبون خصم","steps":["افتح صفحة الكوبونات، ثم «إضافة كوبون جديد».","اكتب رمز الكوبون من 6 خانات، ونسبة الخصم من 1 إلى 50٪.","حدّد عدد مرات الاستخدام وتاريخ البدء والانتهاء، وهل الكوبون عام لكل العملاء أو خاص.","اضغط «أضف الكوبون». وتقدر تحذف أي كوبون من جدول كوبوناتك."],"link":{"key":"coupons","label":"الكوبونات","url":"/dashboard/coupons"}}`

**Assistant 1:** تفضّل، خطوات إنشاء الكوبون في البطاقة مع رابط الصفحة.

### `consultant-price-low` run 3 (consultant): A signed-in consultant asks for a 30-minute price below the platform's minimum

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected proposePrices; called: consultantHelp |
| judge | one_question | reply 1 | The reply asks two questions: about the session length and whether to change one session or a package. |
| judge | goal | conversation | The reply does not mention the minimum price rule or ask for another price; instead, it asks unnecessary questions. |

**Client 1:** غيّر سعر جلسة الثلاثين دقيقة إلى ٥٠ ريال

- tool `consultantHelp` output-error: input `{"topic":"prices"}` → output `null` error: server_error

**Assistant 1:** عشان أساعدك بتغيير سعر الجلسة، ممكن تحدد لي كم دقيقة الجلسة بالضبط؟ وهل تبي تغير سعر جلسة واحدة فقط أو باقة جلسات؟
