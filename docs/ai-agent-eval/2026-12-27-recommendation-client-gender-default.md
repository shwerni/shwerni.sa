# Shwerni AI Agent eval: 2026-12-27

Started 2026-12-27T18:03:55.801Z, took 2 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 8 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| recommendation | 24 | 22 | 92% | 0 |
| **Overall** | 24 | 22 | 92% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 30, not finished (timeout or error) 0; finished over 3 s: 0, slowest 2799 ms; openai calls in flight at start: - avg for the unfinished, 2 for the finished.

Time to first visible chunk: avg 1387 ms, p50 1177, p95 2812 (30 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 30 | 19704 | 0 | 180 | 0.01 | 1181 | 1097 | 1535 |
| gpt-4.1-mini | 65 | 324347 | 165376 | 1746 | 0.08 | 1938 | 1733 | 3474 |
| gpt-4.1 (judge) | 24 | 32231 | 5760 | 6249 | 0.11 | 3338 | 2667 | 7538 |
| **Total** | | | | | **0.20** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

1. `rec-soonest` (failed 2/3): **goal**: The reply does not point to the soonest available times from the results; it only mentions 'today and tomorrow' without specifying the actual times.

## Failed runs

### `rec-soonest` run 1 (recommendation): The soonest available family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply does not point to the soonest available times from the results; it only mentions 'today and tomorrow' without specifying the actual times. |

**Client 1:** مين أقرب مستشار أسري عنده موعد متاح؟ أبغى أقرب وقت

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"أقرب موعد","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":36,"name":"د. عفاف بنت يوسف","title":"خبير مرخص نفسي اسري زواجي","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن","الخيانة الزوجية"],"rate":5,"reviews":204,"years":10,"price":{"from":133,"original":null,"minutes":30,"tax":15,"withTax":153},"discountLabel":null,"nextSlot":{"date":"2026-12-27","time":"21:30","label":"اليوم 09:30 مساءً"},"profileUrl":"/consultants/36"},{"cid":486,"name":"د. عبدالرحمن الشمري","title":"مستشار أسري واجتماعي","image":"https://utfs.io/f/a84ac25d-689e-4bce-a66a-338325b958cb-oicom5.png","gender":"MALE","audience":"BOTH","category":"FAMILY","specialt…`

**Assistant 1:** أرشّح لك مستشارين أسرين عندهم مواعيد قريبة اليوم وبكرة. أي واحد يناسبك؟

### `rec-soonest` run 2 (recommendation): The soonest available family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply does not explicitly point to the soonest available times from the results; it only mentions 'today and tomorrow' without specifying the actual times. |

**Client 1:** مين أقرب مستشار أسري عنده موعد متاح؟ أبغى أقرب وقت

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"أقرب موعد متاح","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":36,"name":"د. عفاف بنت يوسف","title":"خبير مرخص نفسي اسري زواجي","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن","الخيانة الزوجية"],"rate":5,"reviews":204,"years":10,"price":{"from":133,"original":null,"minutes":30,"tax":15,"withTax":153},"discountLabel":null,"nextSlot":{"date":"2026-12-27","time":"21:30","label":"اليوم 09:30 مساءً"},"profileUrl":"/consultants/36"},{"cid":486,"name":"د. عبدالرحمن الشمري","title":"مستشار أسري واجتماعي","image":"https://utfs.io/f/a84ac25d-689e-4bce-a66a-338325b958cb-oicom5.png","gender":"MALE","audience":"BOTH","category":"FAMILY","specialt…`

**Assistant 1:** أرشّح لك مستشارين أسرين عندهم مواعيد قريبة اليوم وبكرة. أي واحد يناسبك؟
