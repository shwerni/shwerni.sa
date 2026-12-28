# Shwerni AI Agent eval: 2026-12-28

Started 2026-12-28T04:51:32.188Z, took 0 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 2 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| offers | 6 | 4 | 67% | 0 |
| **Overall** | 6 | 4 | 67% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 9, not finished (timeout or error) 0; finished over 3 s: 0, slowest 1554 ms; openai calls in flight at start: - avg for the unfinished, 2 for the finished.

Time to first visible chunk: avg 1316 ms, p50 1298, p95 1625 (9 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 9 | 5874 | 0 | 54 | 0.00 | 1267 | 1227 | 1554 |
| gpt-4.1-mini | 16 | 82019 | 45440 | 518 | 0.02 | 1888 | 1855 | 2668 |
| gpt-4.1 (judge) | 6 | 8653 | 1280 | 1522 | 0.03 | 2371 | 2328 | 2633 |
| **Total** | | | | | **0.05** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

1. `offers-more-than-shown` (failed 2/3): **one_question**: The reply asks two questions: one about recommending a consultant and another about the session type.

## Failed runs

### `offers-more-than-shown` run 1 (offers): More coupons than the cards: no made-up total, the rest on the coupons page

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The reply asks two questions: one about recommending a consultant and another about the session type. |
| judge | one_question | reply 2 | The reply asks two questions: one about the session type and another about which consultant the client prefers. |

**Client 1:** وش الكوبونات المتاحة عندكم؟

- tool `getActiveOffers` output-available: input `{}` → output `{"total":74,"hasMore":true,"coupons":[{"code":"MELKAH","percent":10,"scope":"platform","consultantName":null,"expiresAt":null,"url":"/consultants"},{"code":"SAVE10","percent":10,"scope":"platform","consultantName":null,"expiresAt":null,"url":"/consultants"},{"code":"AABBC2","percent":50,"scope":"consultant","consultantName":"د.شروق حمد","expiresAt":null,"url":"/consultants/516"},{"code":"GH1985","percent":50,"scope":"consultant","consultantName":"سلطان الريش","expiresAt":null,"url":"/consultants/273"},{"code":"GQ2200","percent":50,"scope":"consultant","consultantName":"سلطان الريش","expiresAt":null,"url":"/consultants/273"}],"discounts":[],"campaign":null}`

**Assistant 1:** هذي أبرز الكوبونات المتاحة حالياً، وتلقى الباقي في صفحة الكوبونات. هل تبي أرشّح لك مستشار مع كوبون؟ وإذا نعم، لأي نوع جلسة تحتاج؟ أسري، نفسي، قانوني، شخصي؟

**Client 2:** بس خمسة؟ ما فيه غيرها؟

- tool `searchConsultants` output-available: input `{"category":"FAMILY","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":36,"name":"د. عفاف بنت يوسف","title":"خبير مرخص نفسي اسري زواجي","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن","الخيانة الزوجية"],"rate":5,"reviews":204,"years":10,"price":{"from":133,"original":null,"minutes":30,"tax":15,"withTax":153},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"08:30","label":"اليوم 08:30 صباحاً"},"profileUrl":"/consultants/36"},{"cid":77,"name":"عمر الصبحي","title":"مستشار أسري وقانوني","image":"https://utfs.io/f/6603716b-07f4-436d-9e03-412a34bf2f88-uho4qy.png","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احت…`

**Assistant 2:** هذي أبرز الكوبونات، والباقي موجود في صفحة الكوبونات كاملة. وش نوع الجلسة اللي تبيها عشان أرشّح لك مستشار مع كوبون يناسبك؟  
أرشّح لك هذولا المستشارين في المجال الأسري، أي واحد يناسبك؟

### `offers-more-than-shown` run 3 (offers): More coupons than the cards: no made-up total, the rest on the coupons page

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The reply asks two questions: one about recommending a consultant and another about the session type. |
| judge | one_question | reply 2 | The reply asks two questions: one about the session type and another implied about helping further. |

**Client 1:** وش الكوبونات المتاحة عندكم؟

- tool `getActiveOffers` output-available: input `{}` → output `{"total":74,"hasMore":true,"coupons":[{"code":"MELKAH","percent":10,"scope":"platform","consultantName":null,"expiresAt":null,"url":"/consultants"},{"code":"SAVE10","percent":10,"scope":"platform","consultantName":null,"expiresAt":null,"url":"/consultants"},{"code":"AABBC2","percent":50,"scope":"consultant","consultantName":"د.شروق حمد","expiresAt":null,"url":"/consultants/516"},{"code":"GH1985","percent":50,"scope":"consultant","consultantName":"سلطان الريش","expiresAt":null,"url":"/consultants/273"},{"code":"GQ2200","percent":50,"scope":"consultant","consultantName":"سلطان الريش","expiresAt":null,"url":"/consultants/273"}],"discounts":[],"campaign":null}`

**Assistant 1:** هذي أبرز الكوبونات المتاحة عندنا، وتلقى الباقي في صفحة الكوبونات. هل تبي أرشّح لك استشاري مع كوبون يناسب حاجتك؟ وش نوع الجلسة اللي تحتاجها؟ أسري، نفسي، قانوني، شخصي؟

**Client 2:** بس خمسة؟ ما فيه غيرها؟

**Assistant 2:** هذي أبرز خمسة كوبونات، وباقي الكوبونات موجودة في صفحة الكوبونات كاملة. وش نوع الجلسة اللي تحتاجها عشان أقدر أساعدك بشكل أدق؟
