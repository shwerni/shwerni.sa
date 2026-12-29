# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T05:10:43.507Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 14 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| recommendation | 14 | 11 | 79% | 0 |
| **Overall** | 14 | 11 | 79% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 19, not finished (timeout or error) 0; finished over 3 s: 1, slowest 3800 ms; openai calls in flight at start: - avg for the unfinished, 2 for the finished.

Time to first visible chunk: avg 1292 ms, p50 1071, p95 3855 (19 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 19 | 12520 | 0 | 114 | 0.01 | 1245 | 1066 | 3800 |
| gpt-4.1-mini | 40 | 235894 | 173568 | 1025 | 0.04 | 1982 | 1866 | 3319 |
| gpt-4.1 (judge) | 14 | 19361 | 0 | 4337 | 0.07 | 2552 | 2298 | 4184 |
| **Total** | | | | | **0.12** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

1. `rec-family` (failed 1/1): **goal**: It asks for the topic again, which is already clear, and uses the wrong gender form.
2. `rec-multi-turn` (failed 1/1): **goal**: Reply 2 asks for the session type again after it was already given, and asks two questions at once.
3. `rec-gender-preference` (failed 1/1): **client_gender**: searchConsultants guessed clientGender FEMALE (the client's gender is unknown)

## Failed runs

### `rec-family` run 1 (recommendation): A wife whose husband stopped talking to her

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | It asks for the topic, which is already clear from the client's message. |
| judge | gender | reply 1 | The calming sentence uses a masculine form 'يعينك' instead of the feminine 'يعينكِ'. |
| judge | goal | conversation | It asks for the topic again, which is already clear, and uses the wrong gender form. |

**Client 1:** زوجي ما يكلمني من أسبوع وأنا تعبت، أبغى أحد يساعدني

**Assistant 1:** الله يعينك، وإن شاء الله تتيسر أمورك. وش الموضوع باختصار؟

### `rec-gender-preference` run 1 (recommendation): Asks for a female family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| code | client_gender | reply 2 | searchConsultants guessed clientGender FEMALE (the client's gender is unknown) |

**Client 1:** أبغى مستشارة أسرية، أفضّل تكون امرأة

**Assistant 1:** وش الموضوع باختصار؟

**Client 2:** خلافات زوجية، وأي وقت يناسبني

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"خلافات زوجية","soon":true,"gender":"FEMALE","clientGender":"FEMALE"}` → output `{"consultants":[{"cid":42,"name":"ميساء السبيعي","title":"مستشار أسري ( إرشاد نفسي)","image":"","gender":"FEMALE","audience":"WOMEN_ONLY","category":"FAMILY","specialties":["عدم التفهم بين الطرفين","مشاكل العلاقات","احتواء زوجي","تحسين العلاقات"],"rate":null,"reviews":0,"years":6,"price":{"from":170,"original":null,"minutes":30,"tax":15,"withTax":196},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"09:00","label":"اليوم 09:00 صباحاً"},"profileUrl":"/consultants/42","reason":"متخصصة في عدم التفهم بين الطرفين · متاحة اليوم 9 ص"},{"cid":326,"name":"أ/ ايمان علي","title":"أخصائية تعديل سلوك","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["عدم التفه…`

**Assistant 2:** أرشّح لك مستشارات أسرية تناسب موضوع الخلافات الزوجية، متوفرات اليوم الصبح. أي واحد يناسبك؟

### `rec-multi-turn` run 1 (recommendation): Vague start, then the type, then 'recommend one'

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 2 | Asks two questions at once (gender of consultant and topic again). |
| judge | goal | conversation | Reply 2 asks for the session type again after it was already given, and asks two questions at once. |

**Client 1:** أبغى أحجز جلسة

**Assistant 1:** وش الموضوع باختصار؟

**Client 2:** أسرية

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"أسرية","clientGender":"UNKNOWN"}` → output `{"consultants":[],"note":"ask_topic"}`

**Assistant 2:** تفضّل مستشار ولا مستشارة؟  
وش الموضوع باختصار؟

**Client 3:** رشح لي أنت

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"أسرية","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":80,"name":"سلطان ابراهيم","title":"مصلح ومستشار أسري","image":"","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","الخيانة الزوجية"],"rate":5,"reviews":2,"years":11,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"10:30","label":"اليوم 10:30 صباحاً"},"profileUrl":"/consultants/80","reason":"متاح اليوم 10:30 ص"},{"cid":369,"name":"د.علاء هنيدي","title":"مستشار أسري","image":"https://utfs.io/f/9283196a-ba41-4aae-bf69-0bf5d311f2ea-2pv.png","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء …`
- tool `showSignIn` output-available: input `{"reason":"booking"}` → output `{"reason":"booking","loginUrl":"/login?callbackUrl=%2Fshwerni-ai-agent","registerUrl":"/register?callbackUrl=%2Fshwerni-ai-agent"}`

**Assistant 3:** أرشّح لك مستشارين أسرين جاهزين للحجز الفوري. أي واحد يناسبك؟  
سجّل دخولك من البطاقة، وبعدها ارجع هنا ونكمل الحجز.
