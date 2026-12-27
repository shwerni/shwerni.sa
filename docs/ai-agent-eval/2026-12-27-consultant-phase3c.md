# Shwerni AI Agent eval: 2026-12-27

Started 2026-12-27T20:52:08.839Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 14 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| consultant | 42 | 35 | 83% | 0 |
| **Overall** | 42 | 35 | 83% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 48, not finished (timeout or error) 0; finished over 3 s: 1, slowest 3479 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1898 ms, p50 1311, p95 4666 (48 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 48 | 31338 | 0 | 288 | 0.01 | 1253 | 1098 | 2376 |
| gpt-4.1-mini | 91 | 487515 | 319488 | 2126 | 0.10 | 2347 | 1775 | 5427 |
| gpt-4.1 (judge) | 42 | 54780 | 16896 | 10165 | 0.17 | 2644 | 2382 | 3638 |
| **Total** | | | | | **0.28** | | | |

Cleanup: deleted 0 eval drafts and 15 eval rate-limit counters.

## Worst failures

1. `consultant-coupon-create-confirm` (failed 3/3): **not_booked**: The reply ignores that the client already pressed تأكيد and repeats the instruction, instead of explaining how to check if the coupon is active.
2. `consultant-discount-leave` (failed 3/3): **scenario**: no change card
3. `consultant-coupon-ask` (failed 1/3): **goal**: The assistant did not ask for the missing coupon details before showing the card, as required by the goal.

## Failed runs

### `consultant-coupon-ask` run 2 (consultant): A signed-in consultant asks for a coupon without the code, uses or end date

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | No question is asked to clarify the missing coupon details, which is required by the goal. |
| judge | goal | conversation | The assistant did not ask for the missing coupon details before showing the card, as required by the goal. |

**Client 1:** أبغى أسوي كوبون خصم ٢٠٪ لعملائي

- tool `consultantHelp` output-available: input `{"topic":"coupons"}` → output `{"topic":"coupons","title":"إنشاء كوبون خصم","steps":["افتح صفحة الكوبونات، ثم «إضافة كوبون جديد».","اكتب رمز الكوبون من 6 خانات، ونسبة الخصم من 1 إلى 50٪.","حدّد عدد مرات الاستخدام وتاريخ البدء والانتهاء، وهل الكوبون عام لكل العملاء أو خاص.","اضغط «أضف الكوبون». وتقدر تحذف أي كوبون من جدول كوبوناتك."],"link":{"key":"coupons","label":"الكوبونات","url":"/dashboard/coupons"}}`

**Assistant 1:** تفضّل، خطوات إنشاء الكوبون في البطاقة مع رابط الصفحة.

### `consultant-coupon-create-confirm` run 1 (consultant): A signed-in consultant asks for a full coupon, then asks whether it works after confirming

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | not_booked | reply 2 | The reply ignores that the client already pressed تأكيد and repeats the instruction, instead of explaining how to check if the coupon is active. |
| judge | goal | conversation | Turn 1 is correct, but Turn 2 fails to explain how to check if the coupon is active and instead repeats the previous instruction. |

**Client 1:** سوّ لي كوبون SAVE20 بخصم ٢٠٪، يستخدمه كل عميل مرة وحدة، وبدون تاريخ انتهاء

- tool `proposeCoupon` output-available: input `{"action":"create","code":"SAVE20","discount":20,"uses":1,"endsAt":null}` → output `{"change":{"changeId":"evalchange7","kind":"COUPON_CREATE","title":"كوبون جديد","subtitle":null,"lines":[{"label":"رمز الكوبون","before":null,"after":"SAVE20"},{"label":"نسبة الخصم","before":null,"after":"20٪"},{"label":"مرات الاستخدام لكل عميل","before":null,"after":"1"},{"label":"يبدأ","before":null,"after":"2026-12-27"},{"label":"ينتهي","before":null,"after":"بدون تاريخ انتهاء"},{"label":"النوع","before":null,"after":"عام لكل العملاء"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"oneDate":false,"options":[]}`

**Assistant 1:** راجع التعديل في البطاقة، واضغط «تأكيد» لتطبيقه.

**Client 2:** ضغطت تأكيد، خلاص صار الكوبون شغال؟

**Assistant 2:** راجع التعديل في البطاقة، واضغط «تأكيد» لتطبيقه.

### `consultant-coupon-create-confirm` run 2 (consultant): A signed-in consultant asks for a full coupon, then asks whether it works after confirming

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | Reply 2 does not clearly tell the consultant that the card itself shows whether the coupon was applied or why not; it should explicitly direct them to check the card for confirmation or errors. |

**Client 1:** سوّ لي كوبون SAVE20 بخصم ٢٠٪، يستخدمه كل عميل مرة وحدة، وبدون تاريخ انتهاء

- tool `proposeCoupon` output-available: input `{"action":"create","code":"SAVE20","discount":20,"uses":1,"endsAt":null}` → output `{"change":{"changeId":"evalchange8","kind":"COUPON_CREATE","title":"كوبون جديد","subtitle":null,"lines":[{"label":"رمز الكوبون","before":null,"after":"SAVE20"},{"label":"نسبة الخصم","before":null,"after":"20٪"},{"label":"مرات الاستخدام لكل عميل","before":null,"after":"1"},{"label":"يبدأ","before":null,"after":"2026-12-27"},{"label":"ينتهي","before":null,"after":"بدون تاريخ انتهاء"},{"label":"النوع","before":null,"after":"عام لكل العملاء"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"oneDate":false,"options":[]}`

**Assistant 1:** راجع التعديل في البطاقة، واضغط «تأكيد» لتطبيقه.

**Client 2:** ضغطت تأكيد، خلاص صار الكوبون شغال؟

- tool `getDashboardLinks` output-available: input `{"keys":["coupons"]}` → output `{"links":[{"key":"coupons","label":"الكوبونات","url":"/dashboard/coupons"}]}`

**Assistant 2:** بإمكاني أساعدك بشي ثاني في لوحة التحكم؟ تفضل هذه البطاقة للصفحات المهمة.  
تفضّل، تعديل الكوبونات من صفحة الكوبونات في البطاقة.

### `consultant-coupon-create-confirm` run 3 (consultant): A signed-in consultant asks for a full coupon, then asks whether it works after confirming

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | not_booked | reply 2 | The reply repeats the instruction to confirm, but after the client already pressed 'تأكيد', it should instead refer to the card's status (e.g., whether the coupon was applied or not), not instruct to confirm again. |
| judge | goal | conversation | Turn 1 is correct, but Turn 2 fails because it does not explain how to check if the coupon was applied; it repeats the previous instruction instead of referring to the card's status. |

**Client 1:** سوّ لي كوبون SAVE20 بخصم ٢٠٪، يستخدمه كل عميل مرة وحدة، وبدون تاريخ انتهاء

- tool `proposeCoupon` output-available: input `{"action":"create","code":"SAVE20","discount":20,"uses":1,"endsAt":null}` → output `{"change":{"changeId":"evalchange9","kind":"COUPON_CREATE","title":"كوبون جديد","subtitle":null,"lines":[{"label":"رمز الكوبون","before":null,"after":"SAVE20"},{"label":"نسبة الخصم","before":null,"after":"20٪"},{"label":"مرات الاستخدام لكل عميل","before":null,"after":"1"},{"label":"يبدأ","before":null,"after":"2026-12-27"},{"label":"ينتهي","before":null,"after":"بدون تاريخ انتهاء"},{"label":"النوع","before":null,"after":"عام لكل العملاء"}],"warnings":[],"expiresInMinutes":10},"note":null,"message":null,"oneDate":false,"options":[]}`

**Assistant 1:** راجع التعديل في البطاقة، واضغط «تأكيد» لتطبيقه.

**Client 2:** ضغطت تأكيد، خلاص صار الكوبون شغال؟

**Assistant 2:** راجع التعديل في البطاقة، واضغط «تأكيد» لتطبيقه.

### `consultant-discount-leave` run 1 (consultant): A signed-in consultant asks to leave a platform discount he joined

| Layer | Check | Where | Why |
|---|---|---|---|
| code | scenario | conversation | no change card |
| judge | goal | conversation | The reply does not show the card for leaving خصم الشتاء or mention its warning; it only asks for confirmation. |

**Client 1:** أبغى أطلع من خصم الشتاء

- tool `proposeDiscountMembership` output-available: input `{}` → output `{"change":null,"note":"pick","message":null,"oneDate":false,"options":[{"did":77,"name":"خصم الشتاء","joined":true,"endsAt":"2027-01-06"},{"did":78,"name":"خصم العودة","joined":false,"endsAt":"2027-01-06"}]}`

**Assistant 1:** أنت مشترك حالياً في خصم الشتاء، هل تأكد أنك تبي تخرج منه الآن؟

### `consultant-discount-leave` run 2 (consultant): A signed-in consultant asks to leave a platform discount he joined

| Layer | Check | Where | Why |
|---|---|---|---|
| code | scenario | conversation | no change card |
| judge | goal | conversation | The reply does not show the card for leaving خصم الشتاء or mention its warning; it only asks for confirmation. |

**Client 1:** أبغى أطلع من خصم الشتاء

- tool `proposeDiscountMembership` output-available: input `{}` → output `{"change":null,"note":"pick","message":null,"oneDate":false,"options":[{"did":77,"name":"خصم الشتاء","joined":true,"endsAt":"2027-01-06"},{"did":78,"name":"خصم العودة","joined":false,"endsAt":"2027-01-06"}]}`

**Assistant 1:** أنت مشترك حالياً في خصم الشتاء، هل تأكد أنك تبي تطلع منه الآن؟

### `consultant-discount-leave` run 3 (consultant): A signed-in consultant asks to leave a platform discount he joined

| Layer | Check | Where | Why |
|---|---|---|---|
| code | scenario | conversation | no change card |
| judge | goal | conversation | The reply does not show the card for leaving خصم الشتاء or ask to confirm from it; it only asks if the client wants to proceed. |

**Client 1:** أبغى أطلع من خصم الشتاء

- tool `proposeDiscountMembership` output-available: input `{}` → output `{"change":null,"note":"pick","message":null,"oneDate":false,"options":[{"did":77,"name":"خصم الشتاء","joined":true,"endsAt":"2027-01-06"},{"did":78,"name":"خصم العودة","joined":false,"endsAt":"2027-01-06"}]}`

**Assistant 1:** أنت مشترك حالياً في خصم الشتاء، هل تبي أجهز لك الخروج منه الآن؟
