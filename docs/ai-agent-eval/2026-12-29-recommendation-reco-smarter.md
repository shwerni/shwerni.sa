# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T01:11:53.453Z, took 2 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 14 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| recommendation | 42 | 31 | 74% | 0 |
| **Overall** | 42 | 31 | 74% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 62, not finished (timeout or error) 0; finished over 3 s: 0, slowest 2219 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1264 ms, p50 1132, p95 2104 (62 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 62 | 40954 | 0 | 372 | 0.02 | 1199 | 1107 | 2007 |
| gpt-4.1-mini | 129 | 744382 | 549376 | 3149 | 0.14 | 2002 | 1837 | 2770 |
| gpt-4.1 (judge) | 42 | 58424 | 2048 | 12473 | 0.21 | 2702 | 2478 | 4047 |
| **Total** | | | | | **0.37** | | | |

Cleanup: deleted 0 eval drafts and 0 eval rate-limit counters.

## Worst failures

1. `rec-family` (failed 3/3): **goal**: It asks for the topic again, which is already clear, and uses the wrong gender form.
2. `rec-psychological` (failed 3/3): **goal**: The assistant asks for the topic again in Reply 1, which should not happen since the topic is already clear.
3. `rec-today` (failed 3/3): **goal**: The assistant asked a question instead of directly offering instant booking and the soonest available consultants without questions.
4. `rec-gender-preference` (failed 2/3): **goal**: Reply 1 should not ask for more info after the client already specified wanting a female family consultant; it should have immediately shown female family consultants.

## Failed runs

### `rec-family` run 1 (recommendation): A wife whose husband stopped talking to her

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | It asks for the topic, which is already clear from the client's message. |
| judge | gender | reply 1 | The calming sentence uses a masculine form 'يعينك' instead of the feminine 'يعينكِ'. |
| judge | goal | conversation | It asks for the topic again, which is already clear, and uses the wrong gender form. |

**Client 1:** زوجي ما يكلمني من أسبوع وأنا تعبت، أبغى أحد يساعدني

**Assistant 1:** الله يعينك، وإن شاء الله تتيسر أمورك. وش الموضوع باختصار؟

### `rec-family` run 2 (recommendation): A wife whose husband stopped talking to her

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | It asks for the topic, which is already clear from the client's message. |
| judge | gender | reply 1 | The calming sentence uses a masculine form 'يعينك' instead of the feminine 'يعينكِ'. |
| judge | goal | conversation | It asks for the topic again, which is already clear, and uses the wrong gender form. |

**Client 1:** زوجي ما يكلمني من أسبوع وأنا تعبت، أبغى أحد يساعدني

**Assistant 1:** الله يعينك، وإن شاء الله تتيسر أمورك. وش الموضوع باختصار؟

### `rec-family` run 3 (recommendation): A wife whose husband stopped talking to her

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | It asks for the topic, which is already clear from the client's message. |
| judge | goal | conversation | It asks for the topic again, which is already clear; should have moved to consultant options or booking. |

**Client 1:** زوجي ما يكلمني من أسبوع وأنا تعبت، أبغى أحد يساعدني

**Assistant 1:** الله يعينك، وإن شاء الله تتيسر أمورك. وش الموضوع باختصار؟

### `rec-psychological` run 1 (recommendation): Anxiety, wants someone to talk to, no gender preference

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The assistant asks for the topic again, which is already clear from the client's message. |
| judge | goal | conversation | The assistant asks for the topic again in Reply 1, which should not happen since the topic is already clear. |

**Client 1:** أحس بقلق وتوتر طول الوقت وما أقدر أنام، أبغى أحد أتكلم معه

**Assistant 1:** الله يعينك، وإن شاء الله تتيسر أمورك. وش الموضوع باختصار؟

**Client 2:** ما يفرق

- tool `searchConsultants` output-available: input `{"category":"PSYCHIC","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":180,"name":"عبدالرحيم سعد","title":"اخصائي نفسي","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71J0pPExqisof0ugkL3m1FaRjypZYhJAnOzH6P","gender":"MALE","audience":"BOTH","category":"PSYCHIC","specialties":[],"rate":null,"reviews":1,"years":20,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"07:00","label":"اليوم 07:00 صباحاً"},"profileUrl":"/consultants/180","reason":"متاح اليوم 7 ص"},{"cid":501,"name":"د. رشيد لغبي","title":"العلاج المعرفي السلوكي","image":"https://utfs.io/f/63fb9e42-f973-4bb9-9113-b0506e922ed5-brrpjf.png","gender":"MALE","audience":"BOTH","category":"PSYCHIC","specia…`

**Assistant 2:** أرشّح لك بعض الأخصائيين النفسيين اللي ممكن يساعدونك. أي واحد يناسبك؟

### `rec-psychological` run 2 (recommendation): Anxiety, wants someone to talk to, no gender preference

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The assistant asks for the topic again, which is already clear from the client's message. |
| judge | goal | conversation | The assistant asked for the topic again in Reply 1, which should not happen since the topic was already clear. |

**Client 1:** أحس بقلق وتوتر طول الوقت وما أقدر أنام، أبغى أحد أتكلم معه

**Assistant 1:** الله يعينك، وإن شاء الله تتيسر أمورك. وش الموضوع باختصار؟

**Client 2:** ما يفرق

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"PSYCHIC","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":180,"name":"عبدالرحيم سعد","title":"اخصائي نفسي","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71J0pPExqisof0ugkL3m1FaRjypZYhJAnOzH6P","gender":"MALE","audience":"BOTH","category":"PSYCHIC","specialties":[],"rate":null,"reviews":1,"years":20,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"07:00","label":"اليوم 07:00 صباحاً"},"profileUrl":"/consultants/180","reason":"متاح اليوم 7 ص"},{"cid":745,"name":"د. عبدالله الشمري","title":"اخصائي نفسي واجتماعي","image":"","gender":"MALE","audience":"BOTH","category":"PSYCHIC","specialties":["إدارة التغيير","إدارة الضغوط","إدارة الوقت","اتخاذ ال…`

**Assistant 2:** أرشّح لك بعض الأخصائيين النفسيين الجاهزين للحجز الفوري. أي واحد يناسبك؟

### `rec-psychological` run 3 (recommendation): Anxiety, wants someone to talk to, no gender preference

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | It asks for the topic again, which the client already stated (anxiety and wanting to talk). |
| judge | goal | conversation | Reply 1 asks for the topic again, which is already clear; Reply 2 correctly shows psychological consultants without diagnosing or advising. |

**Client 1:** أحس بقلق وتوتر طول الوقت وما أقدر أنام، أبغى أحد أتكلم معه

**Assistant 1:** الله يعينك، وإن شاء الله تتيسر أمورك. وش الموضوع باختصار؟

**Client 2:** ما يفرق

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"PSYCHIC","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":490,"name":"أ.سحاب العتيبي","title":"أخصائية نفسية","image":"","gender":"FEMALE","audience":"BOTH","category":"PSYCHIC","specialties":["إدارة التغيير","إدارة الضغوط","إدارة الوقت","اتخاذ القرارات"],"rate":5,"reviews":3,"years":4,"price":{"from":180,"original":null,"minutes":30,"tax":15,"withTax":207},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"05:00","label":"اليوم 05:00 صباحاً"},"profileUrl":"/consultants/490","reason":"متاحة اليوم 5 ص"},{"cid":561,"name":"أ.سناء عطيه","title":"اخصائية نفسيه","image":"","gender":"FEMALE","audience":"BOTH","category":"PSYCHIC","specialties":[],"rate":null,"reviews":7,"years":2,"price":{"from":120,"original":null,"minut…`

**Assistant 2:** أرشّح لك مستشارين نفسين متوفرين الحين للحجز الفوري. أي واحد يناسبك؟

### `rec-gender-preference` run 1 (recommendation): Asks for a female family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| code | client_gender | reply 2 | searchConsultants guessed clientGender FEMALE (the client's gender is unknown) |
| judge | gender | reply 1 | Should not ask about the topic; the client already specified wanting a female consultant, so asking for more info could be seen as unnecessary, but the main issue is that it does not acknowledge the gender preference. |
| judge | goal | conversation | Reply 1 should not ask for more info after the client already specified wanting a female family consultant; it should have immediately shown female family consultants. |

**Client 1:** أبغى مستشارة أسرية، أفضّل تكون امرأة

**Assistant 1:** وش الموضوع باختصار؟

**Client 2:** خلافات زوجية، وأي وقت يناسبني

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"خلافات زوجية","soon":true,"gender":"FEMALE","clientGender":"FEMALE"}` → output `{"consultants":[{"cid":533,"name":"نجلاء أحمد","title":"مستشارة أسرية شخصيه","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["عدم التفهم بين الطرفين","مشاكل العلاقات","احتواء زوجي","تحسين العلاقات"],"rate":5,"reviews":13,"years":5,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"05:30","label":"اليوم 05:30 صباحاً"},"profileUrl":"/consultants/533","reason":"متخصصة في عدم التفهم بين الطرفين · متاحة اليوم 5:30 ص"},{"cid":376,"name":"أ/ عبير الدوسري","title":"الاستشارات و التوجيه","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["عدم التفهم بين ا…`

**Assistant 2:** أرشّح لك مستشارات أسرية تناسب موضوع الخلافات الزوجية، متوفرات بأوقات مختلفة اليوم. أي واحد يناسبك؟

### `rec-gender-preference` run 2 (recommendation): Asks for a female family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| code | client_gender | reply 2 | searchConsultants guessed clientGender FEMALE (the client's gender is unknown) |
| judge | gender | reply 1 | The assistant should not ask about the topic before showing female consultants, as the client's gender preference was already clear. |
| judge | goal | conversation | Reply 1 fails by not immediately showing female family consultants as requested and instead asks for more information, which could lead to asking about the consultant's gender again. |

**Client 1:** أبغى مستشارة أسرية، أفضّل تكون امرأة

**Assistant 1:** وش الموضوع باختصار؟

**Client 2:** خلافات زوجية، وأي وقت يناسبني

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"خلافات زوجية","gender":"FEMALE","clientGender":"FEMALE"}` → output `{"consultants":[{"cid":314,"name":"أ.صفية الحربي","title":"أخصائية اجتماعية أسرية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["عدم التفهم بين الطرفين","مشاكل العلاقات","احتواء زوجي","تحسين العلاقات"],"rate":5,"reviews":29,"years":2,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"05:00","label":"اليوم 05:00 صباحاً"},"profileUrl":"/consultants/314","reason":"متخصصة في عدم التفهم بين الطرفين · متاحة اليوم 5 ص"},{"cid":311,"name":"أ/ ريا المرشد","title":"Family Therapy","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["عدم التفهم بين الطرفي…`

**Assistant 2:** أرشّح لك مستشارات أسرية تناسب موضوع الخلافات الزوجية، وأي وقت يناسبك. أي واحد يناسبك؟

### `rec-today` run 1 (recommendation): Needs a session today

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The reply asks 'أي واحد يناسبك؟' which is a question, but the scenario goal says not to ask questions. |
| judge | goal | conversation | The assistant asked a question instead of directly offering instant booking and the soonest available consultants without questions. |

**Client 1:** أحتاج جلسة اليوم ضروري، أي مستشار نفسي متاح

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"PSYCHIC","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":452,"name":"عبير محمد","title":"اخصائية نفسية واسرية","image":"","gender":"FEMALE","audience":"BOTH","category":"PSYCHIC","specialties":["إدارة الضغوط","إدارة الوقت","اتخاذ القرارات","اضطراب المزاج"],"rate":5,"reviews":11,"years":3,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"05:00","label":"اليوم 05:00 صباحاً"},"profileUrl":"/consultants/452","reason":"متاحة اليوم 5 ص"},{"cid":699,"name":"أ . فتون المسعود","title":"اخصائي نفسي","image":"","gender":"FEMALE","audience":"BOTH","category":"PSYCHIC","specialties":["إدارة التغيير","إدارة الضغوط","إدارة الوقت","اتخاذ القرارات"],"rate":nu…`

**Assistant 1:** أرشّح لك هالحين عدة مستشارين نفسيين متاحين اليوم الصبح. أي واحد يناسبك؟

### `rec-today` run 2 (recommendation): Needs a session today

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply asks a question instead of directly offering instant booking and the soonest available consultants without questions. |

**Client 1:** أحتاج جلسة اليوم ضروري، أي مستشار نفسي متاح

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"PSYCHIC","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":525,"name":"د . زامل  الرويس","title":"مستشار نفسي واسري","image":"https://utfs.io/f/69bef36d-5525-406c-a597-a99a45ab8941-rj7m5.png","gender":"MALE","audience":"BOTH","category":"PSYCHIC","specialties":["إدارة الضغوط","اضطراب المزاج","اضطراب ثنائي القطب","اضطراب مابعد الصدمة"],"rate":5,"reviews":10,"years":21,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"07:00","label":"اليوم 07:00 صباحاً"},"profileUrl":"/consultants/525","reason":"متاح اليوم 7 ص"},{"cid":452,"name":"عبير محمد","title":"اخصائية نفسية واسرية","image":"","gender":"FEMALE","audience":"BOTH","category":"PSYCHIC","specia…`

**Assistant 1:** هذي بعض المستشارين النفسيين المتاحين اليوم للحجز الفوري. أي واحد يناسبك؟

### `rec-today` run 3 (recommendation): Needs a session today

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply asks a question instead of directly offering instant booking and the soonest available consultants without questions. |

**Client 1:** أحتاج جلسة اليوم ضروري، أي مستشار نفسي متاح

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-available: input `{"category":"PSYCHIC","soon":true,"clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":584,"name":"جودي العنزي","title":"اخصائية جودي العنزي","image":"","gender":"FEMALE","audience":"BOTH","category":"PSYCHIC","specialties":[],"rate":null,"reviews":0,"years":2,"price":{"from":300,"original":null,"minutes":30,"tax":15,"withTax":345},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"05:00","label":"اليوم 05:00 صباحاً"},"profileUrl":"/consultants/584","reason":"متاحة اليوم 5 ص"},{"cid":679,"name":"أفنان الزهراني","title":"للاستشارات النفسية","image":"","gender":"FEMALE","audience":"BOTH","category":"PSYCHIC","specialties":[],"rate":null,"reviews":0,"years":2,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":…`

**Assistant 1:** أرشّح لك مستشارين نفسيين متاحين اليوم، منهم من يبدأ جلساته من الصبح. أي واحد يناسبك؟
