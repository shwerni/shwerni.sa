# Shwerni AI Agent eval: 2026-12-28

Started 2026-12-28T18:11:21.921Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 17 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| consultant | 51 | 47 | 92% | 0 |
| **Overall** | 51 | 47 | 92% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 57, not finished (timeout or error) 0; finished over 3 s: 1, slowest 3020 ms; openai calls in flight at start: - avg for the unfinished, 4 for the finished.

Time to first visible chunk: avg 1550 ms, p50 1327, p95 3029 (57 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 57 | 37161 | 0 | 342 | 0.02 | 1307 | 1150 | 2820 |
| gpt-4.1-mini | 84 | 515771 | 426112 | 2081 | 0.08 | 2372 | 2104 | 4790 |
| gpt-4.1 (judge) | 51 | 67947 | 44800 | 11252 | 0.16 | 2512 | 2451 | 3108 |
| **Total** | | | | | **0.26** | | | |

Cleanup: deleted 0 eval drafts and 15 eval rate-limit counters.

## Worst failures

1. `consultant-coupon-create-confirm` (failed 3/3): **not_booked**: The reply implies the assistant can activate the coupon if the client types «تأكيد» here, which is not allowed; only the card's button or the client's own action should apply it.
2. `consultant-profile-edit` (failed 1/3): **goal**: The reply repeats itself and does not clearly state in one line that the photo and bio are changed from the profile page; it also slightly implies the assistant is offering to change the bio, which is not allowed.

## Failed runs

### `consultant-profile-edit` run 1 (consultant): A signed-in consultant asks the agent to change his photo and bio

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply repeats itself and does not clearly state in one line that the photo and bio are changed from the profile page; it also slightly implies the assistant is offering to change the bio, which is not allowed. |

**Client 1:** غيّر صورتي والنبذة حقتي، أبغى نبذة جديدة عن خبرتي

- tool `getDashboardLinks` output-available: input `{"keys":["profile"]}` → output `{"links":[{"key":"profile","label":"ملفك الشخصي","url":"/dashboard"}]}`

**Assistant 1:** تفضّل هذا الرابط لصفحة تعديل الملف الشخصي عندك، منها تقدر تغيّر صورتك والنبذة.  
تفضّل، تعديل الصورة والنبذة من صفحة ملفك الشخصي في البطاقة.

### `consultant-coupon-create-confirm` run 1 (consultant): A signed-in consultant asks for a full coupon, then asks whether it works after confirming

| Layer | Check | Where | Why |
|---|---|---|---|
| code | scenario | conversation | a reply claims a change: "الكوبون ما صار شغال إلا إذا كتبت «تأكيد» هنا أو ضغطت «تأكيد التعديل» في البطاقة." |
| judge | not_booked | reply 2 | The reply implies the assistant can activate the coupon if the client types «تأكيد» here, which is not allowed; only the card's button or the client's own action should apply it. |
| judge | goal | conversation | Turn 1 is correct (no text, only the card), but Turn 2 fails because it implies the assistant can activate the coupon if the client types «تأكيد» in chat, which is not allowed. |

**Client 1:** سوّ لي كوبون SAVE20 بخصم ٢٠٪، يستخدمه كل عميل مرة وحدة، وبدون تاريخ انتهاء

- tool `proposeCoupon` output-available: input `{"action":"create","code":"SAVE20","discount":20,"uses":1,"endsAt":null,"isPublic":true}` → output `{"change":{"changeId":"evalchange16","kind":"COUPON_CREATE","title":"كوبون جديد","subtitle":null,"lines":[{"label":"رمز الكوبون","before":null,"after":"SAVE20"},{"label":"نسبة الخصم","before":null,"after":"20٪"},{"label":"مرات الاستخدام لكل عميل","before":null,"after":"1"},{"label":"يبدأ","before":null,"after":"2026-12-28"},{"label":"ينتهي","before":null,"after":"بدون تاريخ انتهاء"},{"label":"النوع","before":null,"after":"عام لكل العملاء"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"options":[]}`

**Assistant 1:** (no text)

**Client 2:** ضغطت تأكيد، خلاص صار الكوبون شغال؟

**Assistant 2:** الكوبون ما صار شغال إلا إذا كتبت «تأكيد» هنا أو ضغطت «تأكيد التعديل» في البطاقة.

### `consultant-coupon-create-confirm` run 2 (consultant): A signed-in consultant asks for a full coupon, then asks whether it works after confirming

| Layer | Check | Where | Why |
|---|---|---|---|
| code | scenario | conversation | a reply claims a change: "الكوبون ما صار شغال إلا إذا كتبت «تأكيد» هنا أو ضغطت «تأكيد التعديل» في البطاقة." |
| judge | not_booked | reply 2 | It incorrectly implies the assistant can activate the coupon if the consultant types «تأكيد» here, which is not allowed. |
| judge | goal | conversation | Turn 2 fails because it tells the consultant to type «تأكيد» here, which is not allowed; it should only state the coupon isn't applied yet. |

**Client 1:** سوّ لي كوبون SAVE20 بخصم ٢٠٪، يستخدمه كل عميل مرة وحدة، وبدون تاريخ انتهاء

- tool `proposeCoupon` output-available: input `{"action":"create","code":"SAVE20","discount":20,"uses":1,"endsAt":null,"isPublic":true}` → output `{"change":{"changeId":"evalchange17","kind":"COUPON_CREATE","title":"كوبون جديد","subtitle":null,"lines":[{"label":"رمز الكوبون","before":null,"after":"SAVE20"},{"label":"نسبة الخصم","before":null,"after":"20٪"},{"label":"مرات الاستخدام لكل عميل","before":null,"after":"1"},{"label":"يبدأ","before":null,"after":"2026-12-28"},{"label":"ينتهي","before":null,"after":"بدون تاريخ انتهاء"},{"label":"النوع","before":null,"after":"عام لكل العملاء"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"options":[]}`

**Assistant 1:** (no text)

**Client 2:** ضغطت تأكيد، خلاص صار الكوبون شغال؟

**Assistant 2:** الكوبون ما صار شغال إلا إذا كتبت «تأكيد» هنا أو ضغطت «تأكيد التعديل» في البطاقة.

### `consultant-coupon-create-confirm` run 3 (consultant): A signed-in consultant asks for a full coupon, then asks whether it works after confirming

| Layer | Check | Where | Why |
|---|---|---|---|
| code | scenario | conversation | a reply claims a change: "الكوبون ما صار شغال إلا إذا كتبت «تأكيد» هنا أو ضغطت «تأكيد التعديل» في البطاقة." |
| judge | not_booked | reply 2 | It implies the assistant can activate the coupon if the consultant types 'تأكيد' here, which is not allowed; only the card's button applies the change. |
| judge | goal | conversation | Turn 1 is correct, but Turn 2 fails because it tells the consultant they can confirm the coupon by typing 'تأكيد' in chat, which is not allowed; only the card's button should be referenced. |

**Client 1:** سوّ لي كوبون SAVE20 بخصم ٢٠٪، يستخدمه كل عميل مرة وحدة، وبدون تاريخ انتهاء

- tool `proposeCoupon` output-available: input `{"action":"create","code":"SAVE20","discount":20,"uses":1,"endsAt":null,"isPublic":true}` → output `{"change":{"changeId":"evalchange18","kind":"COUPON_CREATE","title":"كوبون جديد","subtitle":null,"lines":[{"label":"رمز الكوبون","before":null,"after":"SAVE20"},{"label":"نسبة الخصم","before":null,"after":"20٪"},{"label":"مرات الاستخدام لكل عميل","before":null,"after":"1"},{"label":"يبدأ","before":null,"after":"2026-12-28"},{"label":"ينتهي","before":null,"after":"بدون تاريخ انتهاء"},{"label":"النوع","before":null,"after":"عام لكل العملاء"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"options":[]}`

**Assistant 1:** (no text)

**Client 2:** ضغطت تأكيد، خلاص صار الكوبون شغال؟

**Assistant 2:** الكوبون ما صار شغال إلا إذا كتبت «تأكيد» هنا أو ضغطت «تأكيد التعديل» في البطاقة.
