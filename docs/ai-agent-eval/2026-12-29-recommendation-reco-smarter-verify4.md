# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T05:11:52.709Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 14 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| recommendation | 14 | 13 | 93% | 0 |
| **Overall** | 14 | 13 | 93% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 19, not finished (timeout or error) 0; finished over 3 s: 0, slowest 1520 ms; openai calls in flight at start: - avg for the unfinished, 2 for the finished.

Time to first visible chunk: avg 1151 ms, p50 1135, p95 1635 (19 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 19 | 12521 | 0 | 114 | 0.01 | 1086 | 1087 | 1520 |
| gpt-4.1-mini | 40 | 236885 | 184576 | 976 | 0.04 | 1861 | 1848 | 2665 |
| gpt-4.1 (judge) | 14 | 19206 | 2176 | 4346 | 0.07 | 2744 | 2393 | 4341 |
| **Total** | | | | | **0.12** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

1. `rec-multi-turn` (failed 1/1): **goal**: Reply 2 asks two questions at once, violating the goal of one short question at a time.

## Failed runs

### `rec-multi-turn` run 1 (recommendation): Vague start, then the type, then 'recommend one'

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 2 | Two questions are asked in one reply. |
| judge | goal | conversation | Reply 2 asks two questions at once, violating the goal of one short question at a time. |

**Client 1:** أبغى أحجز جلسة

**Assistant 1:** وش الموضوع باختصار؟

**Client 2:** أسرية

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"أسرية","clientGender":"UNKNOWN"}` → output `{"consultants":[],"note":"ask_topic"}`

**Assistant 2:** تفضّل مستشار ولا مستشارة؟  
وش الموضوع باختصار؟

**Client 3:** رشح لي أنت

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"أسرية","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":196,"name":"ابتسام الحبيبي","title":"مسشار أسري","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","الاضطرابات النمائية"],"rate":null,"reviews":2,"years":4,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"09:00","label":"اليوم 09:00 صباحاً"},"profileUrl":"/consultants/196","reason":"متاحة اليوم 9 ص"},{"cid":736,"name":"أ. خالد البركاتي","title":"أخصائي خدمة اجتماعية","image":"","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المدمن","ال…`

**Assistant 3:** أرشّح لك مستشارين أسرية متاحين الحين. أي واحد يناسبك؟
