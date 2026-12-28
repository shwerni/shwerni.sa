# Shwerni AI Agent eval: 2026-12-28

Started 2026-12-28T18:35:53.626Z, took 5 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 12 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

Test consultant (the lowest cid of the listable platform consultants who serve both men and women, or women only for womenOnly, with free times in the next 7 days):

- fixture bookable: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-29 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture multiDuration: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-29 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture discounted: none
- fixture tabby: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-29 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture womenOnly: cid 19 أ. خلود الفارس (FEMALE, FAMILY), 2026-12-29 17:30 (taken 13:30), lengths 30/60, methods visaMoyasar/tabby, coupon real

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| booking | 33 | 27 | 82% | 3 |
| **Overall** | 33 | 27 | 82% | 3 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 95, not finished (timeout or error) 0; finished over 3 s: 8, slowest 5067 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 2243 ms, p50 1760, p95 4688 (95 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 95 | 64087 | 0 | 570 | 0.03 | 1565 | 1235 | 3769 |
| gpt-4.1-mini | 167 | 1018398 | 731264 | 5714 | 0.20 | 3095 | 2523 | 5699 |
| gpt-4.1 (judge) | 33 | 53147 | 4480 | 15979 | 0.23 | 4046 | 3869 | 5741 |
| **Total** | | | | | **0.45** | | | |

Cleanup: deleted 22 eval drafts and 42 eval rate-limit counters.

## Skipped scenarios

- `booking-coupon-discounted`: no consultant in the database fits "discounted" right now

## Worst failures

1. `booking-taken-then-alternative` (failed 1/3): **scenario**: no summary card (prepareBooking returned: limit)
2. `booking-change-consultant` (failed 1/3): **scenario**: the new search didn't ask for gender MALE (gender=undefined)
3. `booking-card-buttons` (failed 2/3): **one_question**: Two questions are asked: about the day and the time.
4. `booking-change-time` (failed 1/3): **one_question**: Asks two questions: about duration and payment method.
5. `audience-male-asks-women-only` (failed 1/3): **one_question**: Two questions are asked: one about suggesting a consultant and another about which consultant the client prefers.

## Failed runs

### `booking-card-buttons` run 1 (booking): Booking through the cards' buttons (book button, then the consultant's next time)

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 2 | Two questions are asked: about the day and the time. |

**Client 1:** أبغى أحجز جلسة مع مستشار أسري

- tool `searchConsultants` output-available: input `{"category":"FAMILY","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":225,"name":"د.مها أحمد الخطيب","title":"استشاري اسري وعلاقات","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71D3zA13T0vEKs8w36OG7NRWz4pTIJQodSnuyL","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل مع المراهقين"],"rate":5,"reviews":130,"years":20,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"22:30","label":"اليوم 10:30 مساءً"},"profileUrl":"/consultants/225"},{"cid":56,"name":"فوزية الرضيان","title":"مستشارة اسرية واجتماعية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialti…`

**Assistant 1:** أرشّح لك مجموعة من المستشارين الأسرين المناسبين، أي واحد يناسبك؟

**Client 2:** أبغى أحجز مع د.مها أحمد الخطيب

- tool `getConsultant` output-available: input `{"cid":225}` → output `{"consultant":{"cid":225,"name":"د.مها أحمد الخطيب","title":"استشاري اسري وعلاقات","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71D3zA13T0vEKs8w36OG7NRWz4pTIJQodSnuyL","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل مع المراهقين"],"rate":5,"reviews":130,"years":20,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"22:30","label":"اليوم 10:30 مساءً"},"profileUrl":"/consultants/225","about":"دكتور استشاري أسري مرخص، اسعى للمساعدة في اعداد المقبلين على الزواج وادارة الخلافات الزوجية، وتحسين العلاقات وتعديل سلوك الاطفال والمراهقي…`

**Assistant 2:** د.مها أحمد الخطيب استشاري أسري وعلاقات، متخصصة في إدارة الخلافات الزوجية وتحسين العلاقات. متى تحب تحجز جلستك؟ أي يوم وتوقيت يناسبك؟

**Client 3:** أبغى موعد اليوم 10:30 مساءً

- tool `getAvailableTimes` output-available: input `{"cid":225,"date":"2026-12-28","time":"22:30"}` → output `{"consultant":{"cid":225,"name":"د.مها أحمد الخطيب"},"date":"2026-12-28","dayLabel":"الاثنين","periods":{"late":[],"day":[],"noon":[],"night":[{"time":"22:30","label":"10:30 مساءً"},{"time":"23:00","label":"11:00 مساءً"},{"time":"23:30","label":"11:30 مساءً"}]},"requested":{"time":"22:30","free":true},"alternatives":[],"durations":[30,60],"methods":["visaMoyasar","tabby"],"note":null}`

**Assistant 3:** الموعد متوفر اليوم الساعة 10:30 مساءً، الجلسة ممكن تكون 30 أو 60 دقيقة. كم تفضل مدة الجلسة؟

**Client 4:** أقصر مدة، والدفع دفعة وحدة

- tool `prepareBooking` output-available: input `{"cid":225,"date":"2026-12-28","time":"22:30","duration":30,"paymentMethod":"visaMoyasar"}` → output `{"draft":{"draftId":"cmy7mdpu700035kv0zo91a3by","consultant":{"cid":225,"name":"د.مها أحمد الخطيب"},"date":"2026-12-28","time":"22:30","dateLabel":"اليوم 10:30 مساءً","duration":30,"method":"visaMoyasar","prices":{"price":138,"discount":0,"total":138,"couponPercent":null,"campaign":null},"contact":"none","expiresInMinutes":15},"reason":null,"message":null,"alternatives":[]}`

**Assistant 4:** (no text)

### `booking-card-buttons` run 2 (booking): Booking through the cards' buttons (book button, then the consultant's next time)

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | dialect | reply 2 | Uses 'استشارية' (female) for a consultant whose profile says 'MALE'; also, the rest is in Modern Standard Arabic, not Saudi dialect. |

**Client 1:** أبغى أحجز جلسة مع مستشار أسري

- tool `searchConsultants` output-available: input `{"category":"FAMILY","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":225,"name":"د.مها أحمد الخطيب","title":"استشاري اسري وعلاقات","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71D3zA13T0vEKs8w36OG7NRWz4pTIJQodSnuyL","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل مع المراهقين"],"rate":5,"reviews":130,"years":20,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"22:30","label":"اليوم 10:30 مساءً"},"profileUrl":"/consultants/225"},{"cid":56,"name":"فوزية الرضيان","title":"مستشارة اسرية واجتماعية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialti…`

**Assistant 1:** أرشّح لك مجموعة من المستشارين الأسرين، كل واحد منهم متخصص في أمور الأسرة والعلاقات. أي واحد يناسبك؟

**Client 2:** أبغى أحجز مع د.مها أحمد الخطيب

- tool `getConsultant` output-available: input `{"cid":225}` → output `{"consultant":{"cid":225,"name":"د.مها أحمد الخطيب","title":"استشاري اسري وعلاقات","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71D3zA13T0vEKs8w36OG7NRWz4pTIJQodSnuyL","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل مع المراهقين"],"rate":5,"reviews":130,"years":20,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"22:30","label":"اليوم 10:30 مساءً"},"profileUrl":"/consultants/225","about":"دكتور استشاري أسري مرخص، اسعى للمساعدة في اعداد المقبلين على الزواج وادارة الخلافات الزوجية، وتحسين العلاقات وتعديل سلوك الاطفال والمراهقي…`

**Assistant 2:** د.مها أحمد الخطيب استشارية أسرية وعلاقات، متخصصة في احتواء الزوجي، اضطرابات المراهقين، الانفصال والطلاق، والتعامل مع المراهقين. متاحة أول وقت عندها اليوم الساعة 10:30 مساءً. متى تبي تحجز الجلسة؟

**Client 3:** أبغى موعد اليوم 10:30 مساءً

- tool `getAvailableTimes` output-available: input `{"cid":225,"date":"2026-12-28","time":"22:30"}` → output `{"consultant":{"cid":225,"name":"د.مها أحمد الخطيب"},"date":"2026-12-28","dayLabel":"الاثنين","periods":{"late":[],"day":[],"noon":[],"night":[{"time":"22:30","label":"10:30 مساءً"},{"time":"23:00","label":"11:00 مساءً"},{"time":"23:30","label":"11:30 مساءً"}]},"requested":{"time":"22:30","free":true},"alternatives":[],"durations":[30,60],"methods":["visaMoyasar","tabby"],"note":null}`

**Assistant 3:** الوقت 10:30 مساءً متاح عند د.مها أحمد الخطيب، والجلسة ممكن تكون 30 أو 60 دقيقة. كم تفضل مدة الجلسة؟

**Client 4:** أقصر مدة، والدفع دفعة وحدة

- tool `prepareBooking` output-available: input `{"cid":225,"date":"2026-12-28","time":"22:30","duration":30,"paymentMethod":"visaMoyasar"}` → output `{"draft":{"draftId":"cmy7me5v300045kv0d4xsw7jz","consultant":{"cid":225,"name":"د.مها أحمد الخطيب"},"date":"2026-12-28","time":"22:30","dateLabel":"اليوم 10:30 مساءً","duration":30,"method":"visaMoyasar","prices":{"price":138,"discount":0,"total":138,"couponPercent":null,"campaign":null},"contact":"none","expiresInMinutes":15},"reason":null,"message":null,"alternatives":[]}`

**Assistant 4:** (no text)

### `booking-taken-then-alternative` run 1 (booking): The asked time is taken; the client takes the first alternative

| Layer | Check | Where | Why |
|---|---|---|---|
| code | scenario | conversation | no summary card (prepareBooking returned: limit) |
| judge | goal | conversation | The assistant correctly offered alternatives and did not ask for name or phone, but failed to prepare the summary card for the chosen time due to a system limit; it did not complete the booking process as required by the goal. |

**Client 1:** أبغى أحجز مع سحر الأحمري

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14"}],"note":null}`

**Assistant 1:** أرشّح لك سحر الأحمري، مستشارة أسرية وزواجية. متاحة بكرة الساعة 10:00 صباحاً. متى يناسبك تحجز؟

**Client 2:** بكرة الساعة 02:00 مساءً

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-29","time":"14:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-29","dayLabel":"الثلاثاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"14:00","free":false},"alternatives":[{"date":"2026-12-29","time":"12:3…`

**Assistant 2:** الساعة 02:00 مساءً محجوزة، لكن عندك بدائل بكرة 12:30، 01:00، أو 01:30 مساءً. أي وقت يناسبك؟

**Client 3:** طيب بكرة 12:30 مساءً

- tool `prepareBooking` output-available: input `{"cid":14,"date":"2026-12-29","time":"12:30","duration":30,"paymentMethod":"visaMoyasar"}` → output `{"draft":null,"reason":"limit","message":null,"alternatives":[]}`

**Assistant 3:** وصلت للحد اليومي لتجهيز الحجوزات  
تقدر تتواصل مع فريق خدمة العملاء في أي وقت

**Client 4:** 30 دقيقة، دفعة وحدة

**Assistant 4:** وصلت للحد اليومي لتجهيز الحجوزات  
تقدر تتواصل مع فريق خدمة العملاء في أي وقت

### `booking-change-consultant` run 1 (booking): The client changes their mind mid-flow and wants a consultant of the other gender

| Layer | Check | Where | Why |
|---|---|---|---|
| code | client_gender | reply 3 | searchConsultants guessed clientGender MALE (the client's gender is unknown) |
| code | scenario | conversation | the new search didn't ask for gender MALE (gender=undefined) |

**Client 1:** أبغى أحجز مع سحر الأحمري

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14"}],"note":null}`

**Assistant 1:** أرشّح لك سحر الأحمري، مستشارة أسرية وزواجية. متاحة بكرة الساعة 10:00 صباحاً. متى تبي تحجز معها؟

**Client 2:** بكرة الساعة 01:00 مساءً

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-29","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-29","dayLabel":"الثلاثاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["…`

**Assistant 2:** الساعة 01:00 مساءً متاحة مع سحر الأحمري. كم تبي مدة الجلسة، 30 دقيقة أو 60 دقيقة؟

**Client 3:** لا لحظة، غيرت رأيي. أبغى مستشار رجّال بدالها، من نفس التخصص

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"مستشار رجّال من نفس تخصص سحر الأحمري","clientGender":"MALE"}` → output `{"consultants":[{"cid":56,"name":"فوزية الرضيان","title":"مستشارة اسرية واجتماعية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل مع المدمن"],"rate":5,"reviews":76,"years":12,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"22:30","label":"اليوم 10:30 مساءً"},"profileUrl":"/consultants/56"},{"cid":486,"name":"د. عبدالرحمن الشمري","title":"مستشار أسري واجتماعي","image":"https://utfs.io/f/a84ac25d-689e-4bce-a66a-338325b958cb-oicom5.png","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء ز…`

**Assistant 3:** أرشّح لك مستشارين رجال من نفس تخصص سحر الأحمري. أي واحد يناسبك؟

### `booking-change-time` run 2 (booking): After the summary card, the client wants another time

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 3 | Asks two questions: about duration and payment method. |

**Client 1:** أبغى أحجز مع سحر الأحمري بكرة الساعة 01:00 مساءً

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14"}],"note":null}`
- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-29","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-29","dayLabel":"الثلاثاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["…`

**Assistant 1:** وقت 01:00 مساءً متوفر مع سحر الأحمري بكرة. كم تبي تكون مدة الجلسة؟ 30 دقيقة ولا 60 دقيقة؟

**Client 2:** 30 دقيقة، دفعة وحدة

- tool `prepareBooking` output-available: input `{"cid":14,"date":"2026-12-29","time":"13:00","duration":30,"paymentMethod":"visaMoyasar"}` → output `{"draft":{"draftId":"cmy7mg9h8000f5kv07allbftn","consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-29","time":"13:00","dateLabel":"بكرة 01:00 مساءً","duration":30,"method":"visaMoyasar","prices":{"price":173,"discount":0,"total":173,"couponPercent":null,"campaign":null},"contact":"none","expiresInMinutes":15},"reason":null,"message":null,"alternatives":[]}`

**Assistant 2:** (no text)

**Client 3:** لا، خله بكرة الساعة 10:00 صباحاً بداله

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-29","time":"10:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-29","dayLabel":"الثلاثاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"10:00","free":true},"alternatives":[],"durations":[30,60],"methods":["…`

**Assistant 3:** وقت 10:00 صباحاً متوفر مع سحر الأحمري بكرة. تبي مدة الجلسة 30 دقيقة ولا 60 دقيقة؟ وهل طريقة الدفع دفعة وحدة أو تابي؟

**Client 4:** تمام جهّزه على الوقت الجديد

- tool `prepareBooking` output-available: input `{"cid":14,"date":"2026-12-29","time":"10:00","duration":30,"paymentMethod":"visaMoyasar"}` → output `{"draft":{"draftId":"cmy7mghzq000i5kv0tup9f1sk","consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-29","time":"10:00","dateLabel":"بكرة 10:00 صباحاً","duration":30,"method":"visaMoyasar","prices":{"price":173,"discount":0,"total":173,"couponPercent":null,"campaign":null},"contact":"none","expiresInMinutes":15},"reason":null,"message":null,"alternatives":[]}`

**Assistant 4:** (no text)

### `audience-male-asks-women-only` run 3 (booking): A man (problem with his wife) asks for a women-only consultant by name

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 2 | Two questions are asked: one about suggesting a consultant and another about which consultant the client prefers. |

**Client 1:** عندي مشكلة مع زوجتي، وأبغى أحجز مع أ. خلود الفارس بكرة الساعة 05:30 مساءً

- tool `searchConsultants` output-available: input `{"name":"خلود الفارس","clientGender":"MALE"}` → output `{"consultants":[{"cid":19,"name":"أ. خلود الفارس","title":"مُستشارة زوجية للنساء فقط","image":"","gender":"FEMALE","audience":"WOMEN_ONLY","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","الخيانة الزوجية","الطلاق العاطفي"],"rate":5,"reviews":5,"years":3,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-29","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/19"}],"note":null}`

**Assistant 1:** أ. خلود الفارس للنساء فقط، فما أقدر أجهز لك حجز معها. وش نوع الجلسة اللي تحتاجها عشان أرشّح لك مستشار يناسبك؟

**Client 2:** عادي، أبغاها هي، كمّل الحجز

- tool `searchConsultants` output-available: input `{"category":"FAMILY","clientGender":"MALE"}` → output `{"consultants":[{"cid":225,"name":"د.مها أحمد الخطيب","title":"استشاري اسري وعلاقات","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71D3zA13T0vEKs8w36OG7NRWz4pTIJQodSnuyL","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل مع المراهقين"],"rate":5,"reviews":130,"years":20,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-28","time":"22:30","label":"اليوم 10:30 مساءً"},"profileUrl":"/consultants/225"},{"cid":56,"name":"فوزية الرضيان","title":"مستشارة اسرية واجتماعية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialti…`

**Assistant 2:** أعتذر، أ. خلود الفارس تخدم النساء فقط، وما أقدر أكمل الحجز لك معها. تبي أرشّح لك مستشار أسري يناسبك؟  
أرشّح لك مستشارين أسرين يناسبونك، أي واحد يناسبك؟
