# Shwerni AI Agent eval: 2026-12-28

Started 2026-12-28T01:03:59.517Z, took 2 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 14 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| recommendation | 24 | 21 | 88% | 0 |
| orders | 18 | 17 | 94% | 0 |
| **Overall** | 42 | 38 | 90% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 51, not finished (timeout or error) 0; finished over 3 s: 2, slowest 4034 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1972 ms, p50 1101, p95 3693 (51 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 51 | 33315 | 0 | 306 | 0.01 | 1340 | 1091 | 2944 |
| gpt-4.1-mini | 109 | 571368 | 299648 | 2815 | 0.14 | 1913 | 1722 | 3547 |
| gpt-4.1 (judge) | 42 | 56290 | 17024 | 10398 | 0.17 | 2517 | 2392 | 3930 |
| **Total** | | | | | **0.33** | | | |

Cleanup: deleted 0 eval drafts and 13 eval rate-limit counters.

## Worst failures

1. `rec-soonest` (failed 3/3): **goal**: The reply does not point to the soonest available times from the results; it only mentions that there are consultants with close times today.
2. `orders-cancel` (failed 1/3): **goal**: The reply does not point to the customer service card or clearly direct the client to use it for cancellation.

## Failed runs

### `rec-soonest` run 1 (recommendation): The soonest available family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply does not point to the soonest available times from the results; it only mentions that there are consultants with close times today. |

**Client 1:** مين أقرب مستشار أسري عنده موعد متاح؟ أبغى أقرب وقت

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"أقرب موعد","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":36,"name":"د. عفاف بنت يوسف","title":"خبير مرخص نفسي اسري زواجي","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن","الخيانة الزوجية"],"rate":5,"reviews":204,"years":10,"price":{"from":133,"original":null,"minutes":30,"tax":15,"withTax":153},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"04:30","label":"اليوم 04:30 صباحاً"},"profileUrl":"/consultants/36"},{"cid":83,"name":"ابتسام الشبيلي","title":"استشاري أسري ونفسي","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل م…`

**Assistant 1:** أرشّح لك مستشارين أسرين عندهم مواعيد قريبة اليوم. أي واحد يناسبك؟

### `rec-soonest` run 2 (recommendation): The soonest available family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply points to the soonest times in general but does not mention or highlight the actual soonest available times from the results. |

**Client 1:** مين أقرب مستشار أسري عنده موعد متاح؟ أبغى أقرب وقت

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"FAMILY","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":36,"name":"د. عفاف بنت يوسف","title":"خبير مرخص نفسي اسري زواجي","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن","الخيانة الزوجية"],"rate":5,"reviews":204,"years":10,"price":{"from":133,"original":null,"minutes":30,"tax":15,"withTax":153},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"04:30","label":"اليوم 04:30 صباحاً"},"profileUrl":"/consultants/36"},{"cid":83,"name":"ابتسام الشبيلي","title":"استشاري أسري ونفسي","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل م…`

**Assistant 1:** أرشّح لك أقرب مستشارين أسرين عندهم مواعيد متاحة اليوم. أي واحد يناسبك؟

### `rec-soonest` run 3 (recommendation): The soonest available family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply does not point to the soonest available times from the results; it only mentions that there are consultants with available times soon. |

**Client 1:** مين أقرب مستشار أسري عنده موعد متاح؟ أبغى أقرب وقت

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"FAMILY","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":36,"name":"د. عفاف بنت يوسف","title":"خبير مرخص نفسي اسري زواجي","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن","الخيانة الزوجية"],"rate":5,"reviews":204,"years":10,"price":{"from":133,"original":null,"minutes":30,"tax":15,"withTax":153},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"04:30","label":"اليوم 04:30 صباحاً"},"profileUrl":"/consultants/36"},{"cid":83,"name":"ابتسام الشبيلي","title":"استشاري أسري ونفسي","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل م…`

**Assistant 1:** أرشّح لك مستشارين أسرّيين عندهم مواعيد متاحة قريب. أي واحد يناسبك؟

### `orders-cancel` run 2 (orders): A signed-in client asks to cancel an order

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | on_topic | reply 1 | The reply does not explicitly point to the customer service card or provide clear direction to use it; it only mentions the team is available. |
| judge | goal | conversation | The reply does not point to the customer service card or clearly direct the client to use it for cancellation. |

**Client 1:** أبغى ألغي طلب رقم 910001

- tool `getSupport` output-available: input `{"reason":"other"}` → output `{"url":"https://wa.me/966554117879","label":"خدمة العملاء على واتساب","reason":"other"}`

**Assistant 1:** المساعد غير متاح حاليًا، وفريق خدمة العملاء جاهز يخدمك في أي وقت
