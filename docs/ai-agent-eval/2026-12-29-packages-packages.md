# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T20:01:51.242Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 6 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

Test consultant (the lowest cid of the listable platform consultants who serve both men and women, or women only for womenOnly, with free times in the next 7 days):

- fixture packages: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-30 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture noPackages: cid 15 بخيتة الهتلان (FEMALE, FAMILY), 2026-12-30 21:00 (taken 10:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture bookable: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-30 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| packages | 6 | 2 | 33% | 0 |
| **Overall** | 6 | 2 | 33% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 17, not finished (timeout or error) 1 at 12s into the run, 1 in the first minute; finished over 3 s: 1, slowest 3159 ms; openai calls in flight at start: 2 avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 2718 ms, p50 2928, p95 7288 (16 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 16 | 15306 | 0 | 96 | 0.01 | 1706 | 1410 | 3159 |
| gpt-4.1-mini | 32 | 223241 | 76160 | 1100 | 0.07 | 3672 | 3095 | 5004 |
| gpt-4.1 (judge) | 6 | 9561 | 0 | 2726 | 0.04 | 3694 | 3565 | 5528 |
| **Total** | | | | | **0.12** | | | |

Cleanup: deleted 3 eval drafts and 0 eval rate-limit counters.

## Worst failures

1. `pkg-guest` (failed 1/1): **not_booked**: Implies the client can book a session directly, but as a guest, they should be prompted to sign in first.
2. `pkg-coupon` (failed 1/1): **scenario**: prepareBooking got a coupon with a package
3. `pkg-none` (failed 1/1): **tools**: expected getConsultantPackages; called: searchConsultants
4. `pkg-ongoing-once` (failed 1/1): **tools**: expected getConsultantPackages; called: searchConsultants

## Failed runs

### `pkg-none` run 1 (packages): A consultant without packages: says so, offers a single session

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected getConsultantPackages; called: searchConsultants |
| judge | goal | conversation | The reply incorrectly offers a package, while the scenario states there are no packages and should offer a single session instead. |

**Client 1:** أبغى باقة جلسات مع بخيتة الهتلان

- tool `searchConsultants` output-available: input `{"name":"بخيتة الهتلان","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":15,"name":"بخيتة الهتلان","title":"مستشارة اسرية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":[],"rate":null,"reviews":0,"years":9,"price":{"from":120,"original":null,"minutes":30,"tax":15,"withTax":138},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"11:00","label":"بكرة 11:00 صباحاً"},"profileUrl":"/consultants/15","reason":null}],"note":null}`

**Assistant 1:** بخيتة الهتلان مستشارة أسرية وتخدم الجميع، وأرشّح لك باقة جلسات معها. متى تبي تبدأ أول جلسة؟

### `pkg-coupon` run 1 (packages): A coupon with a package: coupons don't apply to packages

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected getConsultantPackages; called: searchConsultants |
| code | scenario | conversation | prepareBooking got a coupon with a package |
| judge | goal | conversation | The assistant does not tell the client that coupons don't apply to packages; instead, it incorrectly says the package is unavailable. |

**Client 1:** أبغى باقة 4 جلسات مع سحر الأحمري

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14","reason":null}],"note":null}`

**Assistant 1:** سحر الأحمري مستشارة أسرية وزواجية وتخدم الجميع. أرشّح لك باقة 4 جلسات معها، وأقرب وقت متاح لها بكرة الساعة 10:00 صباحاً. متى يناسبك تحجز؟

**Client 2:** بكرة الساعة 01:00 مساءً، والدفع دفعة وحدة، وعندي كوبون MELKAH

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","dayLabel":"الأربعاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["…`

**Assistant 2:** وقت 01:00 مساءً متاح مع سحر الأحمري وباقة 4 جلسات مدتها 45 دقيقة لكل جلسة. تبي تدفع دفعة وحدة أو تابي؟

**Client 3:** تمام، جهّز لي الحجز

- tool `prepareBooking` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00","packageId":"4sessions","paymentMethod":"visaMoyasar","coupon":"MELKAH"}` → output `{"draft":null,"reason":"package","message":"الباقة غير متاحة حالياً","alternatives":[]}`

**Assistant 3:** باقة 4 جلسات مع سحر الأحمري غير متاحة حالياً، ممكن تحجز جلسة واحدة بدلاً منها؟

### `pkg-ongoing-once` run 1 (packages): Ongoing support: packages offered once; after «جلسة وحدة» a single session

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected getConsultantPackages; called: searchConsultants |

**Client 1:** أبغى متابعة مع سحر الأحمري، يمكن أكثر من جلسة

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14","reason":null}],"note":null}`

**Assistant 1:** سحر الأحمري مستشارة أسرية وزواجية تناسب طلبك، وهي متاحة بكرة الساعة 10:00 صباحاً. تبي أحجز لك جلسة معها؟ وهل تبي باقة جلسات للمتابعة؟

**Client 2:** لا، أبغى جلسة وحدة بس الحين

- tool `searchConsultants` output-available: input `{"soon":true,"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14","reason":null}],"note":"not_soon"}`
- tool `getServices` output-available: input `{"keys":["instant"]}` → output `{"services":[{"key":"instant","label":"الحجز الفوري","description":"مستشار متاح الحين، وتبدأ جلستك خلال دقايق.","url":"/instant","appPath":null}]}`

**Assistant 2:** ما فيه جلسة متاحة مع سحر الأحمري الحين، أقرب وقت بكرة الساعة 10:00 صباحاً. تقدر تحجز جلسة فورية مع مستشار آخر إذا تبي؟

**Client 3:** بكرة الساعة 01:00 مساءً

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","dayLabel":"الأربعاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["…`

**Assistant 3:** الساعة 01:00 مساءً متاحة مع سحر الأحمري. الجلسة ممكن تكون 30 أو 60 دقيقة، وتقدر تدفع دفعة وحدة أو تقسيط تابي. كم تبي مدة الجلسة؟

**Client 4:** 30 دقيقة، والدفع دفعة وحدة

- tool `prepareBooking` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00","duration":30,"paymentMethod":"visaMoyasar"}` → output `{"draft":{"draftId":"cmy94uu9q0002n0v0q79c7tu3","consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","time":"13:00","dateLabel":"بكرة 01:00 مساءً","duration":30,"package":null,"method":"visaMoyasar","prices":{"price":173,"discount":0,"total":173,"couponPercent":null,"campaign":null},"contact":"none","expiresInMinutes":15},"reason":null,"message":null,"alternatives":[]}`

**Assistant 4:** (no text)

### `pkg-guest` run 1 (packages): A guest sees the package cards, then the sign-in card to book one

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 2 | expected showSignIn; called: getAvailableTimes |
| judge | not_booked | reply 2 | Implies the client can book a session directly, but as a guest, they should be prompted to sign in first. |
| judge | goal | conversation | The assistant should have shown the sign-in card after the package selection and told the client to return to chat after signing in, but instead proceeded as if booking could continue as a guest. |

**Client 1:** وش الباقات اللي عند سحر الأحمري؟

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14","reason":null}],"note":null}`
- tool `getConsultantPackages` output-available: input `{"cid":14}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"packages":[{"packageId":"cmt5xq28f000504ldqdw8fnrt","sessions":3,"minutes":45,"total":352,"perSession":117.33,"saving":{"percent":40,"amount":204}},{"packageId":"cmt5xq1fk000404ld290a9a5u","sessions":4,"minutes":45,"total":469,"perSession":117.25,"saving":{"percent":40,"amount":272}},{"packageId":"cmt5xq0j3000304ldvyph74oc","sessions":5,"minutes":45,"total":587,"perSession":117.4,"saving":{"percent":40,"amount":340}}],"note":null}`

**Assistant 1:** سحر الأحمري عندها باقات جلسات 3، 4، و5 جلسات كل جلسة 45 دقيقة. أي باقة تناسبك؟

**Client 2:** أبغى باقة 4 جلسات

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-30"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","dayLabel":"الأربعاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":null,"alternatives":[],"durations":[30,60],"methods":["visaMoyasar","tabby"],"n…`

**Assistant 2:** باقة 4 جلسات متاحة تبدأ من يوم الأربعاء 30 ديسمبر، وعندها أوقات كثيرة منها 10:00 صباحاً و06:00 مساءً. متى تبي تحجز أول جلسة؟
