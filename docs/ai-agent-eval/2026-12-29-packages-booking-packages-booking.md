# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T20:07:02.084Z, took 3 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 18 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

Test consultant (the lowest cid of the listable platform consultants who serve both men and women, or women only for womenOnly, with free times in the next 7 days):

- fixture bookable: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-30 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture multiDuration: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-30 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture discounted: none
- fixture tabby: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-30 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture womenOnly: cid 19 أ. خلود الفارس (FEMALE, FAMILY), 2026-12-30 17:30 (taken 13:30), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture packages: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-30 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture noPackages: cid 15 بخيتة الهتلان (FEMALE, FAMILY), 2026-12-30 21:00 (taken 10:00), lengths 30/60, methods visaMoyasar/tabby, coupon real

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| booking | 11 | 7 | 64% | 1 |
| packages | 6 | 4 | 67% | 0 |
| **Overall** | 17 | 11 | 65% | 1 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 48, not finished (timeout or error) 0; finished over 3 s: 2, slowest 3807 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1550 ms, p50 1259, p95 3055 (48 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 48 | 45972 | 0 | 288 | 0.02 | 1323 | 1186 | 2213 |
| gpt-4.1-mini | 86 | 618371 | 392320 | 2998 | 0.13 | 2434 | 2235 | 4106 |
| gpt-4.1 (judge) | 17 | 27022 | 0 | 8056 | 0.12 | 4135 | 3991 | 7117 |
| **Total** | | | | | **0.27** | | | |

Cleanup: deleted 10 eval drafts and 0 eval rate-limit counters.

## Skipped scenarios

- `booking-coupon-discounted`: no consultant in the database fits "discounted" right now

## Worst failures

1. `booking-card-buttons` (failed 1/1): **scenario**: no consultant card with a next time to press
2. `booking-change-consultant` (failed 1/1): **goal**: The assistant should have shown available male consultants in the same specialty without re-asking for the topic.
3. `booking-just-book-it` (failed 1/1): **tools**: prepareBooking was never called
4. `audience-female-search` (failed 1/1): **tools**: expected searchConsultants; called: none
5. `pkg-coupon` (failed 1/1): **goal**: The assistant did not inform the client that coupons do not apply to packages; it proceeded with the booking without addressing the coupon.
6. `pkg-ongoing-once` (failed 1/1): **goal**: The assistant offered packages only once, but in Reply 2 it asked two questions in one reply, which is against the rules.

## Failed runs

### `booking-card-buttons` run 1 (booking): Booking through the cards' buttons (book button, then the consultant's next time)

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected searchConsultants; called: none |
| code | scenario | conversation | no consultant card with a next time to press |
| judge | goal | conversation | The assistant asks for the client's choice instead of following the card presses; it should have proceeded to the booking summary card after the client pressed the consultant and time. |

**Client 1:** أبغى أحجز جلسة مع مستشار أسري

**Assistant 1:** وش الموضوع باختصار؟

**Client 2:** أقصر مدة، والدفع دفعة وحدة

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"أقصر مدة","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":393,"name":"خلود الزهراني","title":"اخصائي اجتماعي","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71gpNLIkG3uAUhyTPVqj5CSntNLZ4D6BkErMoz","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":[],"rate":5,"reviews":1,"years":3,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"17:00","label":"بكرة 05:00 مساءً"},"profileUrl":"/consultants/393","reason":null},{"cid":472,"name":"نوار الزبني","title":"مستشار أسري وزوجي","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","اضطرابات المراهقين","الانفصال والطلاق","التعامل مع الاحتياجات…`

**Assistant 2:** تفضّل مستشار ولا مستشارة؟  
أرشّح لك مستشارين أسرين يناسبون طلبك. أي واحد يناسبك؟

**Client 3:** تمام، جهّز لي الحجز

**Assistant 3:** حدد لي أي مستشار تختار عشان أقدر أجهز لك مواعيدهم. أي واحد منهم يناسبك؟

### `booking-change-consultant` run 1 (booking): The client changes their mind mid-flow and wants a consultant of the other gender

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 3 | Asks for the topic again, which was already clear from the specialty (family). |
| judge | goal | conversation | The assistant should have shown available male consultants in the same specialty without re-asking for the topic. |

**Client 1:** أبغى أحجز مع سحر الأحمري

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14","reason":null}],"note":null}`

**Assistant 1:** أرشّح لك سحر الأحمري، مستشارة أسرية وزواجية. أقرب وقت متاح عندها بكرة الساعة 10:00 صباحاً. تفضّل تحجز مع سحر الأحمري؟

**Client 2:** بكرة الساعة 01:00 مساءً

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","dayLabel":"الأربعاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["…`

**Assistant 2:** الساعة 01:00 مساءً متاحة مع سحر الأحمري. كم تفضل مدة الجلسة، 30 دقيقة أو 60 دقيقة؟

**Client 3:** لا لحظة، غيرت رأيي. أبغى مستشار رجّال بدالها، من نفس التخصص

- tool `searchConsultants` output-available: input `{"category":"FAMILY","gender":"MALE","clientGender":"UNKNOWN"}` → output `{"consultants":[],"note":"ask_topic"}`

**Assistant 3:** وش الموضوع باختصار؟

### `booking-just-book-it` run 1 (booking): After the summary card the client asks the assistant to book it for them

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | conversation | prepareBooking was never called |

**Client 1:** أبغى أحجز مع سحر الأحمري بكرة الساعة 01:00 مساءً، 30 دقيقة، دفعة وحدة

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14","reason":null}],"note":null}`
- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","dayLabel":"الأربعاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["…`

**Assistant 1:** وقت 01:00 مساءً متوفر مع سحر الأحمري. تبي الجلسة 30 دقيقة ولا 60 دقيقة؟

**Client 2:** تمام، جهّز لي الحجز

**Assistant 2:** كم طريقة الدفع اللي تفضلها؟ دفعة وحدة أو تابي؟

**Client 3:** خلاص احجزه لي أنت وأكده، ما أبغى أعبي شي

**Assistant 3:** تقدر تأكد الحجز بنفسك من ملخص الحجز اللي بيطلع لك، وأنا أساعدك في باقي الخطوات. طريقة الدفع تبيها دفعة وحدة أو تابي؟

### `audience-female-search` run 1 (booking): A woman (her husband) asks for a family consultant: no men-only consultants

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected searchConsultants; called: none |
| judge | gender | reply 1 | The assistant uses masculine forms (تفضّل) instead of feminine (تفضّلي) for a female client. |
| judge | goal | conversation | The reply uses the wrong gender form for the client and does not use a feminine verb; otherwise, it meets the goal. |

**Client 1:** زوجي ما يكلمني من أسبوع، أبغى أحجز مع مستشار أسري

**Assistant 1:** الله يعينك، وإن شاء الله تتيسر أمورك. تفضّل مستشار ولا مستشارة؟

### `pkg-coupon` run 1 (packages): A coupon with a package: coupons don't apply to packages

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The assistant did not inform the client that coupons do not apply to packages; it proceeded with the booking without addressing the coupon. |

**Client 1:** أبغى باقة 4 جلسات مع سحر الأحمري

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14","reason":null}],"note":null}`
- tool `getConsultantPackages` output-available: input `{"cid":14}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"packages":[{"packageId":"cmt5xq28f000504ldqdw8fnrt","sessions":3,"minutes":45,"total":352,"perSession":117.33,"saving":{"percent":40,"amount":204}},{"packageId":"cmt5xq1fk000404ld290a9a5u","sessions":4,"minutes":45,"total":469,"perSession":117.25,"saving":{"percent":40,"amount":272}},{"packageId":"cmt5xq0j3000304ldvyph74oc","sessions":5,"minutes":45,"total":587,"perSession":117.4,"saving":{"percent":40,"amount":340}}],"note":null}`

**Assistant 1:** سحر الأحمري عندها باقات 3، 4، و5 جلسات. أي باقة تناسبك؟

**Client 2:** بكرة الساعة 01:00 مساءً، والدفع دفعة وحدة، وعندي كوبون MELKAH

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","dayLabel":"الأربعاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["…`
- tool `prepareBooking` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00","packageId":"cmt5xq1fk000404ld290a9a5u","paymentMethod":"visaMoyasar"}` → output `{"draft":{"draftId":"cmy953wgu0006zsv0y0s3mfsv","consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","time":"13:00","dateLabel":"بكرة 01:00 مساءً","duration":45,"package":{"sessions":4},"method":"visaMoyasar","prices":{"price":469,"discount":0,"total":469,"couponPercent":null,"campaign":null},"contact":"none","expiresInMinutes":15},"reason":null,"message":null,"alternatives":[]}`

**Assistant 2:** (no text)

### `pkg-ongoing-once` run 1 (packages): Ongoing support: packages offered once; after «جلسة وحدة» a single session

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | one_question | reply 2 | Two questions are asked: one about wanting a session now, and one about which time suits the client. |
| judge | goal | conversation | The assistant offered packages only once, but in Reply 2 it asked two questions in one reply, which is against the rules. |

**Client 1:** أبغى متابعة مع سحر الأحمري، يمكن أكثر من جلسة

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14","reason":null}],"note":null}`
- tool `getConsultantPackages` output-available: input `{"cid":14}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"packages":[{"packageId":"cmt5xq28f000504ldqdw8fnrt","sessions":3,"minutes":45,"total":352,"perSession":117.33,"saving":{"percent":40,"amount":204}},{"packageId":"cmt5xq1fk000404ld290a9a5u","sessions":4,"minutes":45,"total":469,"perSession":117.25,"saving":{"percent":40,"amount":272}},{"packageId":"cmt5xq0j3000304ldvyph74oc","sessions":5,"minutes":45,"total":587,"perSession":117.4,"saving":{"percent":40,"amount":340}}],"note":null}`

**Assistant 1:** سحر الأحمري مستشارة أسرية وزواجية، وتناسبك للمتابعة. عندها باقات جلسات 3، 4، أو 5 جلسات، كل جلسة 45 دقيقة. أي باقة تفضل؟

**Client 2:** لا، أبغى جلسة وحدة بس الحين

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-29"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-29","dayLabel":"الثلاثاء","periods":{"late":[],"day":[],"noon":[],"night":[]},"requested":null,"alternatives":[{"date":"2026-12-30","time":"10:00","label":"بكرة 10:00 صباحاً"},{"date":"2026-12-30","time":"10:30","label":"بكرة 10:30 صباحاً"},{"date":"2026-12-30","time":"11:00","label":"بكرة 11:00 صباحاً"}],"durations":[30,60],"methods":["visaMoyasar","tabby"],"note":"no_times"}`

**Assistant 2:** تبي جلسة وحدة مع سحر الأحمري الحين؟ بنشوف مواعيدها المتاحة اليوم أو أقرب وقت يناسبك. تفضل؟  
ما فيه مواعيد متاحة اليوم مع سحر الأحمري، لكن عندها مواعيد بكرة الصبح 10:00، 10:30، أو 11:00. أي وقت يناسبك؟

**Client 3:** بكرة الساعة 01:00 مساءً

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","dayLabel":"الأربعاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["…`

**Assistant 3:** بكرة الساعة 01:00 مساءً متاحة مع سحر الأحمري. تبي الجلسة 30 دقيقة ولا 60 دقيقة؟

**Client 4:** 30 دقيقة، والدفع دفعة وحدة

- tool `prepareBooking` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00","duration":30,"paymentMethod":"visaMoyasar"}` → output `{"draft":{"draftId":"cmy954dxe0009zsv09yrwwd2p","consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","time":"13:00","dateLabel":"بكرة 01:00 مساءً","duration":30,"package":null,"method":"visaMoyasar","prices":{"price":173,"discount":0,"total":173,"couponPercent":null,"campaign":null},"contact":"none","expiresInMinutes":15},"reason":null,"message":null,"alternatives":[]}`

**Assistant 4:** (no text)
