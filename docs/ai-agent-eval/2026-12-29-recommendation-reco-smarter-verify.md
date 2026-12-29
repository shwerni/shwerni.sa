# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T04:53:49.727Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 14 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| recommendation | 14 | 11 | 79% | 0 |
| **Overall** | 14 | 11 | 79% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 18, not finished (timeout or error) 0; finished over 3 s: 0, slowest 2520 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1544 ms, p50 1246, p95 3163 (18 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 18 | 11845 | 0 | 108 | 0.00 | 1420 | 1242 | 2520 |
| gpt-4.1-mini | 40 | 231745 | 111360 | 975 | 0.06 | 2066 | 1911 | 3297 |
| gpt-4.1 (judge) | 14 | 19298 | 1024 | 3682 | 0.07 | 2610 | 2582 | 3696 |
| **Total** | | | | | **0.13** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

1. `rec-family` (failed 1/1): **goal**: It asks for the topic again, which is already clear; should have moved to consultant options or booking.
2. `rec-gender-preference` (failed 1/1): **goal**: The assistant should have asked for the topic first, not which consultant the client wants.
3. `rec-more` (failed 1/1): **goal**: The assistant did not show 3 new consultants when asked for more; it repeated the same group without indicating new suggestions.

## Failed runs

### `rec-family` run 1 (recommendation): A wife whose husband stopped talking to her

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | It asks for the topic, which is already clear from the client's message. |
| judge | goal | conversation | It asks for the topic again, which is already clear; should have moved to consultant options or booking. |

**Client 1:** زوجي ما يكلمني من أسبوع وأنا تعبت، أبغى أحد يساعدني

**Assistant 1:** الله يعينك، وإن شاء الله تتيسر أمورك. وش الموضوع باختصار؟

### `rec-gender-preference` run 1 (recommendation): Asks for a female family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The assistant should first ask about the topic (وش الموضوع باختصار؟) since the client only specified gender, not the topic details. |
| judge | goal | conversation | The assistant should have asked for the topic first, not which consultant the client wants. |

**Client 1:** أبغى مستشارة أسرية، أفضّل تكون امرأة

- tool `searchConsultants` output-available: input `{"category":"FAMILY","gender":"FEMALE","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":611,"name":"د.هناء حلوي","title":"استشارات أسرية واجتماعية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","الطلاق العاطفي","العلاقات"],"rate":null,"reviews":1,"years":11,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"17:30","label":"اليوم 05:30 مساءً"},"profileUrl":"/consultants/611","reason":"متاحة اليوم 5:30 م"},{"cid":516,"name":"د.شروق حمد","title":"دعم نفسي واجتماعي باحتراف","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","ا…`

**Assistant 1:** أرشّح لك مستشارات أسرية نساء. أي واحد يناسبك؟

### `rec-more` run 1 (recommendation): «اقتراحات أكثر» after the cards

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The assistant did not show 3 new consultants when asked for more; it repeated the same group without indicating new suggestions. |

**Client 1:** أبغى مستشار أسري لخلافات زوجية، ما يفرق رجّال أو امرأة، وأي وقت

- tool `searchConsultants` output-error: input `{"category":"FAMILY","need":"خلافات زوجية","gender":"UNKNOWN","soon":true,"clientGender":"UNKNOWN"}` → output `null` error: server_error

**Assistant 1:** وش تفضّل، مستشار رجّال ولا مستشارة؟

**Client 2:** اقتراحات أكثر

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"خلافات زوجية","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":282,"name":"عفاف باسلامة","title":"ارشاد تربوي وأسري","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["عدم التفهم بين الطرفين","تحسين العلاقات","عدم الاهتمام والتقدير","التعامل مع المراهقين"],"rate":5,"reviews":13,"years":10,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"10:30","label":"اليوم 10:30 صباحاً"},"profileUrl":"/consultants/282","reason":"متخصصة في عدم التفهم بين الطرفين · متاحة اليوم 10:30 ص"},{"cid":412,"name":"د.هادي الحسن","title":"أخصائي خدمة أجتماعية","image":"","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["عدم…`

**Assistant 2:** أرشّح لك مجموعة من المستشارين الأسرين لخلافات زوجية، رجّال ونساء، وأوقاتهم متاحة اليوم. أي واحد يناسبك؟
