# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T05:13:03.611Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 14 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| recommendation | 14 | 13 | 93% | 0 |
| **Overall** | 14 | 13 | 93% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 20, not finished (timeout or error) 0; finished over 3 s: 0, slowest 1443 ms; openai calls in flight at start: - avg for the unfinished, 2 for the finished.

Time to first visible chunk: avg 1139 ms, p50 1095, p95 1495 (20 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 20 | 13196 | 0 | 120 | 0.01 | 1112 | 1088 | 1443 |
| gpt-4.1-mini | 41 | 243695 | 197760 | 1016 | 0.04 | 1882 | 1796 | 2609 |
| gpt-4.1 (judge) | 14 | 19400 | 2176 | 4150 | 0.07 | 2584 | 2528 | 3530 |
| **Total** | | | | | **0.11** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

1. `rec-multi-turn` (failed 1/1): **goal**: Reply 2 asks two questions at once and repeats asking about the topic after it was already specified as 'أسرية'.

## Failed runs

### `rec-multi-turn` run 1 (recommendation): Vague start, then the type, then 'recommend one'

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 2 | Two questions are asked: about consultant gender and about the exact topic. |
| judge | goal | conversation | Reply 2 asks two questions at once and repeats asking about the topic after it was already specified as 'أسرية'. |

**Client 1:** أبغى أحجز جلسة

- tool `searchConsultants` output-available: input `{"clientGender":"UNKNOWN"}` → output `{"consultants":[],"note":"ask_topic"}`

**Assistant 1:** وش الموضوع باختصار؟  
وش الموضوع باختصار؟

**Client 2:** أسرية

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"أسرية","clientGender":"UNKNOWN"}` → output `{"consultants":[],"note":"ask_topic"}`

**Assistant 2:** تفضّل مستشار ولا مستشارة؟  
وش الموضوع بالضبط في الجانب الأسري؟

**Client 3:** رشح لي أنت

- tool `searchConsultants` output-available: input `{"category":"FAMILY","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":655,"name":"طلال العياضي","title":"مستشار أسري وتربوي","image":"","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل مع المراهقين"],"rate":null,"reviews":20,"years":10,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"09:00","label":"اليوم 09:00 صباحاً"},"profileUrl":"/consultants/655","reason":"متاح اليوم 9 ص"},{"cid":157,"name":"رائد النعيم","title":"خبرة 21 عامًا","image":"","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":[],"rate":null,"reviews":1,"years":21,"price":{"from":250,"orig…`

**Assistant 3:** أرشّح لك مستشارين أسرين متاحين اليوم، أي واحد يناسبك؟
