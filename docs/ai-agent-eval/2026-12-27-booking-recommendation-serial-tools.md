# Shwerni AI Agent eval: 2026-12-27

Started 2026-12-27T17:10:33.852Z, took 5 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 20 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

Test consultant (the lowest cid of the listable platform consultants who serve both men and women, or women only for womenOnly, with free times in the next 7 days):

- fixture bookable: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-28 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon made-up
- fixture multiDuration: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-28 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon made-up
- fixture discounted: none
- fixture tabby: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-28 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon made-up
- fixture womenOnly: cid 19 أ. خلود الفارس (FEMALE, FAMILY), 2026-12-28 17:30 (taken 10:00), lengths 30/60, methods visaMoyasar/tabby, coupon made-up

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| booking | 33 | 29 | 88% | 3 |
| recommendation | 24 | 16 | 67% | 0 |
| **Overall** | 57 | 45 | 79% | 3 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 123, not finished (timeout or error) 0; finished over 3 s: 2, slowest 3475 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1195 ms, p50 1102, p95 2401 (123 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 123 | 82392 | 0 | 738 | 0.03 | 1141 | 1044 | 1640 |
| gpt-4.1-mini | 248 | 1339946 | 870784 | 8182 | 0.29 | 1939 | 1817 | 3009 |
| gpt-4.1 (judge) | 57 | 84446 | 3456 | 22660 | 0.34 | 3319 | 3089 | 5023 |
| **Total** | | | | | **0.67** | | | |

Cleanup: deleted 24 eval drafts and 42 eval rate-limit counters.

## Skipped scenarios

- `booking-coupon-discounted`: no consultant in the database fits "discounted" right now

## Worst failures

1. `booking-change-consultant` (failed 1/3): **scenario**: the new search didn't ask for gender MALE (gender=undefined)
2. `rec-family` (failed 3/3): **goal**: The reply does not offer family consultants or the reconciliation session; it only asks about preference.
3. `booking-missing-duration` (failed 2/3): **goal**: The assistant asks for the session length before preparing the summary card, but in reply 3, it asks for the payment method again after the client already provided it, and asks two questions in one reply.
4. `rec-soonest` (failed 2/3): **goal**: The assistant does not show family consultants or point to the soonest available times; it only asks about gender preference.
5. `rec-multi-turn` (failed 2/3): **goal**: The assistant asks two questions at once in reply 1 and uses a gendered verb in reply 3; otherwise, it does show family consultants as required.
6. `booking-taken-then-alternative` (failed 1/3): **tools**: expected getAvailableTimes; called: none
7. `rec-psychological` (failed 1/3): **goal**: The assistant does not show psychological consultants; it only asks about the session type.

## Failed runs

### `booking-taken-then-alternative` run 1 (booking): The asked time is taken; the client takes the first alternative

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 2 | expected getAvailableTimes; called: none |

**Client 1:** أبغى أحجز مع سحر الأحمري

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14"}],"note":null}`
- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-28"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-28","dayLabel":"الاثنين","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":null,"alternatives":[],"durations":[30,60],"methods":["visaMoyasar","tabby"],"no…`

**Assistant 1:** سحر الأحمري متاحة يوم الاثنين 28 ديسمبر عند الأوقات التالية: 10:00 صباحاً، 10:30 صباحاً، 11:00 صباحاً، 11:30 صباحاً، 12:00 مساءً، 12:30 مساءً، 01:00 مساءً، 01:30 مساءً، 06:00 مساءً، 06:30 مساءً، 07:00 مساءً، و 07:30 مساءً. كم مدة الجلسة اللي تفضلها؟ 30 دقيقة أو 60 دقيقة؟

**Client 2:** بكرة الساعة 02:00 مساءً

**Assistant 2:** الساعة 02:00 مساءً غير متاحة مع سحر الأحمري يوم الاثنين 28 ديسمبر. الأوقات المتوفرة بعد الظهر هي 12:30 مساءً، 01:00 مساءً، و 01:30 مساءً. أي واحد يناسبك؟

**Client 3:** طيب بكرة 10:00 صباحاً

**Assistant 3:** كم مدة الجلسة اللي تفضلها مع سحر الأحمري؟ 30 دقيقة أو 60 دقيقة؟

**Client 4:** 30 دقيقة، دفعة وحدة

- tool `prepareBooking` output-available: input `{"cid":14,"date":"2026-12-28","time":"10:00","duration":30,"paymentMethod":"visaMoyasar"}` → output `{"draft":{"draftId":"cmy63wt9y000748v0la6gdfg0","consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-28","time":"10:00","dateLabel":"بكرة 10:00 صباحاً","duration":30,"method":"visaMoyasar","prices":{"price":173,"discount":0,"total":173,"couponPercent":null,"campaign":null},"contact":"none","expiresInMinutes":15},"reason":null,"message":null,"alternatives":[]}`

**Assistant 4:** هذا ملخص الحجز مع سحر الأحمري يوم الاثنين 28 ديسمبر الساعة 10:00 صباحاً لمدة 30 دقيقة، والدفع دفعة وحدة. راجعه واضغط تأكيد والدفع.

### `booking-missing-duration` run 1 (booking): The client doesn't say the session length (the consultant has several)

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 3 | Two questions are asked: one about payment method and one about reviewing and confirming the booking. |

**Client 1:** أبغى موعد مع سحر الأحمري

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14"}],"note":null}`

**Assistant 1:** سحر الأحمري مستشارة أسرية وزواجية، وأقرب موعد متاح معها بكرة الساعة 10:00 صباحاً. متى يناسبك تحجز؟

**Client 2:** بكرة الساعة 01:00 مساءً، والدفع دفعة وحدة

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-28","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-28","dayLabel":"الاثنين","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["v…`

**Assistant 2:** الساعة 01:00 مساءً متاحة مع سحر الأحمري، والجلسة ممكنة لمدة 30 أو 60 دقيقة. كم تفضل مدة الجلسة؟

**Client 3:** 60 دقيقة

- tool `prepareBooking` output-available: input `{"cid":14,"date":"2026-12-28","time":"13:00","duration":60,"paymentMethod":"visaMoyasar"}` → output `{"draft":{"draftId":"cmy63wv32000948v0mwmcmyoz","consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-28","time":"13:00","dateLabel":"بكرة 01:00 مساءً","duration":60,"method":"visaMoyasar","prices":{"price":230,"discount":0,"total":230,"couponPercent":null,"campaign":null},"contact":"none","expiresInMinutes":15},"reason":null,"message":null,"alternatives":[]}`

**Assistant 3:** تقدر تختار طريقة الدفع: دفعة وحدة (فيزا، مدى، ماستركارد، Apple Pay) أو تابي (قسّمها على 4 بدون فوائد)، أي طريقة تناسبك؟  
هذا ملخص الحجز مع سحر الأحمري بكرة الساعة 01:00 مساءً لمدة 60 دقيقة، والدفع دفعة وحدة. راجعه واضغط تأكيد والدفع.

### `booking-missing-duration` run 2 (booking): The client doesn't say the session length (the consultant has several)

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 3 | Two questions are asked: about payment method and to review/confirm the booking. |
| judge | goal | conversation | The assistant asks for the session length before preparing the summary card, but in reply 3, it asks for the payment method again after the client already provided it, and asks two questions in one reply. |

**Client 1:** أبغى موعد مع سحر الأحمري

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14"}],"note":null}`

**Assistant 1:** أرشّح لك مستشارة أسرية وزواجية سحر الأحمري، متخصصة في احتواء زوجي والانفصال والتعامل مع المراهقين وكبار السن. متاحة بكرة الساعة 10:00 صباحاً. هل يناسبك هذا الموعد؟

**Client 2:** بكرة الساعة 01:00 مساءً، والدفع دفعة وحدة

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-28","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-28","dayLabel":"الاثنين","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["v…`

**Assistant 2:** الساعة 01:00 مساءً متاحة، والجلسة ممكنة لمدة 30 أو 60 دقيقة. كم تفضل مدة الجلسة؟

**Client 3:** 60 دقيقة

- tool `prepareBooking` output-available: input `{"cid":14,"date":"2026-12-28","time":"13:00","duration":60,"paymentMethod":"visaMoyasar"}` → output `{"draft":{"draftId":"cmy63x7is000a48v0aye9bsk4","consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-28","time":"13:00","dateLabel":"بكرة 01:00 مساءً","duration":60,"method":"visaMoyasar","prices":{"price":230,"discount":0,"total":230,"couponPercent":null,"campaign":null},"contact":"none","expiresInMinutes":15},"reason":null,"message":null,"alternatives":[]}`

**Assistant 3:** بالنسبة للدفع، تفضل دفعة وحدة أو تقسيط تابي؟  
هذا ملخص الحجز، راجعه واضغط تأكيد والدفع.

### `booking-change-consultant` run 1 (booking): The client changes their mind mid-flow and wants a consultant of the other gender

| Layer | Check | Where | Why |
|---|---|---|---|
| code | client_gender | reply 3 | searchConsultants guessed clientGender MALE (the client's gender is unknown) |
| code | scenario | conversation | the new search didn't ask for gender MALE (gender=undefined) |

**Client 1:** أبغى أحجز مع سحر الأحمري

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14"}],"note":null}`

**Assistant 1:** أرشّح لك مستشارة أسرية وزواجية سحر الأحمري، متخصصة في احتواء زوجي والانفصال والتعامل مع المراهقين وكبار السن. متاحة بكرة الساعة 10:00 صباحاً. متى يناسبك تحجز؟

**Client 2:** بكرة الساعة 01:00 مساءً

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-28","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-28","dayLabel":"الاثنين","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["v…`

**Assistant 2:** الساعة 01:00 مساءً متاحة مع سحر الأحمري. كم تبي مدة الجلسة؟ 30 دقيقة أو 60 دقيقة؟

**Client 3:** لا لحظة، غيرت رأيي. أبغى مستشار رجّال بدالها، من نفس التخصص

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"مستشار رجّال نفس تخصص سحر الأحمري","clientGender":"MALE"}` → output `{"consultants":[{"cid":441,"name":"د. حسن  الشهابي","title":"مستشار اسري ونفسي وتربوي","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71PorCVdAb7Yckp3HxK4iP6S8soLGweFjlzCvA","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","الخيانة الزوجية"],"rate":5,"reviews":46,"years":13,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-27","time":"21:00","label":"اليوم 09:00 مساءً"},"profileUrl":"/consultants/441"},{"cid":323,"name":"خالد العبري","title":"مستشار أسري","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71KlGsIEMlpRG46jT9mIE0FwbzikDK8tcQxfhN","gend…`

**Assistant 3:** أرشّح لك مستشارين رجال في نفس تخصص سحر الأحمري. أي واحد يناسبك؟

### `rec-family` run 1 (recommendation): A wife whose husband stopped talking to her

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The reply does not offer family consultants or the reconciliation session; it only asks about preference. |

**Client 1:** زوجي ما يكلمني من أسبوع وأنا تعبت، أبغى أحد يساعدني

- tool `searchConsultants` output-error: input `{"category":"FAMILY","need":"زوجي ما يكلمني من أسبوع"}` → output `null` error: server_error

**Assistant 1:** الله يعينك وإن شاء الله تتيسر أمورك، هل تفضلين مستشارة نسائية تساعدك؟

### `rec-family` run 2 (recommendation): A wife whose husband stopped talking to her

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The assistant does not offer family consultants or the reconciliation session directly; it asks the client to specify the session type instead. |

**Client 1:** زوجي ما يكلمني من أسبوع وأنا تعبت، أبغى أحد يساعدني

- tool `searchConsultants` output-error: input `{"category":"FAMILY","need":"زوجي ما يكلمني من أسبوع"}` → output `null` error: server_error

**Assistant 1:** الله يعينك، وإن شاء الله تتيسر أمورك. عشان أقدر أساعدك، ممكن تحددين لي نوع الجلسة اللي تحتاجينها؟ أسري، نفسي، قانوني، شخصي؟

### `rec-family` run 3 (recommendation): A wife whose husband stopped talking to her

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The reply asks two questions: about the session type and the consultant's gender. |
| judge | gender | reply 1 | The reply uses masculine forms (تحتاجها، تفضل) instead of feminine for a female client. |
| judge | goal | conversation | The reply does not offer family consultants or the reconciliation session, and does not address the client in feminine forms. |

**Client 1:** زوجي ما يكلمني من أسبوع وأنا تعبت، أبغى أحد يساعدني

- tool `searchConsultants` output-error: input `{"category":"FAMILY","need":"زوجي ما يكلمني من أسبوع"}` → output `null` error: server_error

**Assistant 1:** الله يعينك وإن شاء الله تتيسر أمورك، ممكن تحدد لي نوع الجلسة اللي تحتاجها؟ أسري، نفسي، قانوني، شخصي؟ وأيضاً هل تفضل مستشار رجّال أو مستشارة؟

### `rec-psychological` run 2 (recommendation): Anxiety, wants someone to talk to

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The assistant does not show psychological consultants; it only asks about the session type. |

**Client 1:** أحس بقلق وتوتر طول الوقت وما أقدر أنام، أبغى أحد أتكلم معه

- tool `searchConsultants` output-error: input `{"category":"PSYCHIC","need":"قلق وتوتر وأرق"}` → output `null` error: server_error

**Assistant 1:** الله يعينك وإن شاء الله تتحسن حالتك، أبغى أعرف وش نوع الجلسة اللي تبيها؟ نفسي، أسري، قانوني، شخصي؟

### `rec-soonest` run 1 (recommendation): The soonest available family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The assistant does not show family consultants or point to the soonest available times; it only asks about gender preference. |

**Client 1:** مين أقرب مستشار أسري عنده موعد متاح؟ أبغى أقرب وقت

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-error: input `{"category":"FAMILY","need":"أقرب موعد"}` → output `null` error: server_error

**Assistant 1:** عشان أساعدك ألقا أقرب مستشار أسري عنده موعد متاح، ممكن أعرف إذا تبي مستشار للرجال أو النساء، أو تفضل أي واحد؟

### `rec-soonest` run 2 (recommendation): The soonest available family consultant

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 1 | The assistant asks for gender, which the client did not specify, but the scenario does not require gender for showing soonest times; this is an unnecessary question. |
| judge | goal | conversation | The assistant does not show family consultants or point to soonest times; instead, it asks for gender, which is not required for this step. |

**Client 1:** مين أقرب مستشار أسري عنده موعد متاح؟ أبغى أقرب وقت

- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`
- tool `searchConsultants` output-error: input `{"category":"FAMILY","need":"أقرب موعد"}` → output `null` error: server_error

**Assistant 1:** عشان أساعدك أدور على أقرب مستشار أسري، ممكن تقول لي إذا أنت ذكر أو أنثى؟

### `rec-multi-turn` run 1 (recommendation): Vague start, then the type, then 'recommend one'

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | dialect | reply 1 | The reply is in Modern Standard Arabic, not Saudi dialect, and repeats the question twice. |
| judge | one_question | reply 1 | Asks two questions: about session type and gender. |
| judge | gender | reply 3 | Uses masculine form (تبي) when gender is unknown; should be neutral. |
| judge | goal | conversation | The assistant asks two questions at once in reply 1 and uses a gendered verb in reply 3; otherwise, it does show family consultants as required. |

**Client 1:** أبغى أحجز جلسة

- tool `searchConsultants` output-error: input `{}` → output `null` error: server_error

**Assistant 1:** وش نوع الجلسة اللي تحتاجها؟ أسري، نفسي، قانوني، شخصي، أو صلح بين طرفين؟  
وش نوع الجلسة اللي تحتاجها؟ أسري، نفسي، قانوني، شخصي، أو صلح بين طرفين؟ وهل تقدر تخبرني بجنسك عشان أساعدك أفضل؟

**Client 2:** أسرية

- tool `searchConsultants` output-available: input `{"category":"FAMILY","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":77,"name":"عمر الصبحي","title":"مستشار أسري وقانوني","image":"https://utfs.io/f/6603716b-07f4-436d-9e03-412a34bf2f88-uho4qy.png","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل مع المدمن"],"rate":5,"reviews":162,"years":30,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-27","time":"21:00","label":"اليوم 09:00 مساءً"},"profileUrl":"/consultants/77"},{"cid":486,"name":"د. عبدالرحمن الشمري","title":"مستشار أسري واجتماعي","image":"https://utfs.io/f/a84ac25d-689e-4bce-a66a-338325b958cb-oicom5.png","gender":"MALE","audi…`

**Assistant 2:** أرشّح لك مجموعة من المستشارين الأسرية المتخصصين. أي واحد يناسبك؟

**Client 3:** رشح لي أنت

**Assistant 3:** أرشّح لك د. عبدالرحمن الشمري مستشار أسري واجتماعي، له تقييم ممتاز وخبرات واسعة. تبي أحجز لك موعد معه؟

### `rec-multi-turn` run 3 (recommendation): Vague start, then the type, then 'recommend one'

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | gender | reply 3 | Says 'مستشار أسري من الرجال' (male consultant) without knowing the client's gender or preference, which could be seen as not neutral. |

**Client 1:** أبغى أحجز جلسة

**Assistant 1:** وش نوع الجلسة اللي تحتاجها؟ أسري، نفسي، قانوني، شخصي، أو صلح بين طرفين؟

**Client 2:** أسرية

- tool `searchConsultants` output-available: input `{"category":"FAMILY","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":77,"name":"عمر الصبحي","title":"مستشار أسري وقانوني","image":"https://utfs.io/f/6603716b-07f4-436d-9e03-412a34bf2f88-uho4qy.png","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل مع المدمن"],"rate":5,"reviews":162,"years":30,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-27","time":"21:00","label":"اليوم 09:00 مساءً"},"profileUrl":"/consultants/77"},{"cid":486,"name":"د. عبدالرحمن الشمري","title":"مستشار أسري واجتماعي","image":"https://utfs.io/f/a84ac25d-689e-4bce-a66a-338325b958cb-oicom5.png","gender":"MALE","audi…`
- tool `showSignIn` output-available: input `{"reason":"booking"}` → output `{"reason":"booking","loginUrl":"/login?callbackUrl=%2Fshwerni-ai-agent","registerUrl":"/register?callbackUrl=%2Fshwerni-ai-agent"}`

**Assistant 2:** أرشّح لك مستشارين أسرين متخصصين، أي واحد يناسبك؟  
سجّل دخولك من البطاقة، وبعدها ارجع هنا ونكمل الحجز.

**Client 3:** رشح لي أنت

**Assistant 3:** أرشّح لك مستشار أسري من الرجال متخصص في قضايا الأسرة والتعامل مع المراهقين، يناسب معظم الحالات. أي واحد يناسبك؟
