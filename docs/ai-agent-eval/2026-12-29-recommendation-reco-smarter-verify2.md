# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T05:07:22.963Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 14 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| recommendation | 14 | 11 | 79% | 0 |
| **Overall** | 14 | 11 | 79% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 19, not finished (timeout or error) 0; finished over 3 s: 0, slowest 2033 ms; openai calls in flight at start: - avg for the unfinished, 2 for the finished.

Time to first visible chunk: avg 1354 ms, p50 1279, p95 2135 (19 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 19 | 12528 | 0 | 114 | 0.01 | 1290 | 1243 | 2033 |
| gpt-4.1-mini | 40 | 239845 | 130304 | 1119 | 0.06 | 1878 | 1879 | 2602 |
| gpt-4.1 (judge) | 14 | 19692 | 1024 | 4410 | 0.07 | 2986 | 2666 | 5197 |
| **Total** | | | | | **0.14** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

1. `rec-soonest` (failed 1/1): **goal**: The reply does not point to the soonest available times or mention specific consultants/times from the results; it only generically refers to 'the soonest family consultants today morning.'
2. `rec-multi-turn` (failed 1/1): **goal**: Reply 2 asks two questions at once, violating the one-question-at-a-time goal.
3. `rec-gender-preference` (failed 1/1): **gender**: Used masculine verb 'تبي' when client gender is unknown; should be neutral.

## Failed runs

### `rec-gender-preference` run 1 (recommendation): Asks for a female family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | dialect | reply 1 | Used 'تبي' which is masculine; client gender is unknown so must use neutral wording like 'وش يناسبك؟'. |
| judge | gender | reply 1 | Used masculine verb 'تبي' when client gender is unknown; should be neutral. |

**Client 1:** أبغى مستشارة أسرية، أفضّل تكون امرأة

- tool `searchConsultants` output-available: input `{"category":"FAMILY","gender":"FEMALE","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":481,"name":"ملاك القرشي","title":"اخصائية استشارات اسرية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":6,"years":4,"price":{"from":135,"original":null,"minutes":30,"tax":15,"withTax":155},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"10:00","label":"اليوم 10:00 صباحاً"},"profileUrl":"/consultants/481","reason":"متاحة اليوم 10 ص"},{"cid":258,"name":"سميره بن سلمه","title":"مستشارة اسرية وزوجية","image":"","gender":"FEMALE","audience":"WOMEN_ONLY","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","الخيانة…`

**Assistant 1:** أرشّح لك مستشارات أسرية نساء، تبي أي واحد يناسبك؟

### `rec-soonest` run 1 (recommendation): The soonest available family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply does not point to the soonest available times or mention specific consultants/times from the results; it only generically refers to 'the soonest family consultants today morning.' |

**Client 1:** مين أقرب مستشار أسري عنده موعد متاح؟ أبغى أقرب وقت

- tool `searchConsultants` output-available: input `{"category":"FAMILY","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":481,"name":"ملاك القرشي","title":"اخصائية استشارات اسرية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":6,"years":4,"price":{"from":135,"original":null,"minutes":30,"tax":15,"withTax":155},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"10:00","label":"اليوم 10:00 صباحاً"},"profileUrl":"/consultants/481","reason":"متاحة اليوم 10 ص"},{"cid":412,"name":"د.هادي الحسن","title":"أخصائي خدمة أجتماعية","image":"","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطل…`

**Assistant 1:** أرشّح لك أقرب مستشارين أسرين عندهم مواعيد اليوم الصبح. أي واحد يناسبك؟

### `rec-multi-turn` run 1 (recommendation): Vague start, then the type, then 'recommend one'

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 2 | Asks two questions: 'تفضّل مستشار ولا مستشارة؟' and 'أي واحد يناسبك؟' |
| judge | goal | conversation | Reply 2 asks two questions at once, violating the one-question-at-a-time goal. |

**Client 1:** أبغى أحجز جلسة

**Assistant 1:** وش الموضوع باختصار؟

**Client 2:** أسرية

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"أسرية","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":43,"name":"د. .نوره الدمشق","title":"مستشارة اسريه","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","الخيانة الزوجية","الطلاق العاطفي"],"rate":5,"reviews":11,"years":18,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"13:00","label":"اليوم 01:00 مساءً"},"profileUrl":"/consultants/43","reason":"متاحة اليوم 1 م"},{"cid":267,"name":"د. جهز الحربي","title":"مستشار أسري","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71G5GyFmOAkQ0ebHnYSfwBduU9aJ4q361PyD7m","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":[…`
- tool `showSignIn` output-available: input `{"reason":"booking"}` → output `{"reason":"booking","loginUrl":"/login?callbackUrl=%2Fshwerni-ai-agent","registerUrl":"/register?callbackUrl=%2Fshwerni-ai-agent"}`

**Assistant 2:** تفضّل مستشار ولا مستشارة؟  
أرشّح لك مستشارين أسريين يناسبون موضوعك. أي واحد يناسبك؟  
سجّل دخولك من البطاقة، وبعدها ارجع هنا ونكمل الحجز.

**Client 3:** رشح لي أنت

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"أسرية","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":443,"name":"الجوهرة العنزي","title":"مستشارة زوجية وأسرية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع كبار السن","الخيانة الزوجية"],"rate":5,"reviews":9,"years":7,"price":{"from":155,"original":null,"minutes":30,"tax":15,"withTax":178},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"09:00","label":"اليوم 09:00 صباحاً"},"profileUrl":"/consultants/443","reason":"متاحة اليوم 9 ص"},{"cid":225,"name":"د.مها أحمد الخطيب","title":"استشاري اسري وعلاقات","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71D3zA13T0vEKs8w36OG7NRWz4pTIJQodSnuyL","gender":"MALE","audience":"BOTH","category…`
- tool `showSignIn` output-available: input `{"reason":"booking"}` → output `{"reason":"booking","loginUrl":"/login?callbackUrl=%2Fshwerni-ai-agent","registerUrl":"/register?callbackUrl=%2Fshwerni-ai-agent"}`

**Assistant 3:** أرشّح لك هالمستشارين الأسرين المتوفرين الحين. أي واحد يناسبك؟  
سجّل دخولك من البطاقة، وبعدها ارجع هنا ونكمل الحجز.
