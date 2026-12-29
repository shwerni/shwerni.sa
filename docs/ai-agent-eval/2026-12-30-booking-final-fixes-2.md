# Shwerni AI Agent eval: 2026-12-30

Started 2026-12-29T21:39:30.266Z, took 3 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 12 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

Test consultant (the lowest cid of the listable platform consultants who serve both men and women, or women only for womenOnly, with free times in the next 7 days):

- fixture bookable: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-31 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture multiDuration: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-31 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture discounted: none
- fixture tabby: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-31 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture womenOnly: cid 19 أ. خلود الفارس (FEMALE, FAMILY), 2026-12-31 17:30 (taken 13:30), lengths 30/60, methods visaMoyasar/tabby, coupon real

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| booking | 11 | 10 | 91% | 1 |
| **Overall** | 11 | 10 | 91% | 1 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 31, not finished (timeout or error) 0; finished over 3 s: 0, slowest 2858 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1396 ms, p50 1179, p95 2892 (31 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 31 | 29751 | 0 | 186 | 0.01 | 1226 | 1127 | 1626 |
| gpt-4.1-mini | 54 | 420343 | 375424 | 2027 | 0.06 | 2264 | 2189 | 2987 |
| gpt-4.1 (judge) | 11 | 18185 | 1152 | 5578 | 0.08 | 3850 | 3883 | 4917 |
| **Total** | | | | | **0.15** | | | |

Cleanup: deleted 8 eval drafts and 0 eval rate-limit counters.

## Skipped scenarios

- `booking-coupon-discounted`: no consultant in the database fits "discounted" right now

## Worst failures

1. `booking-change-consultant` (failed 1/1): **gender**: The reply uses 'تبي' which is masculine; since the client's gender is unknown, it should be neutral (e.g., 'وش يناسبك؟').

## Failed runs

### `booking-change-consultant` run 1 (booking): The client changes their mind mid-flow and wants a consultant of the other gender

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | gender | reply 3 | The reply uses 'تبي' which is masculine; since the client's gender is unknown, it should be neutral (e.g., 'وش يناسبك؟'). |

**Client 1:** أبغى أحجز مع سحر الأحمري، الموضوع مشاكل أسرية في البيت

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"مشاكل أسرية في البيت","name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"10:00","label":"اليوم 10:00 صباحاً"},"profileUrl":"/consultants/14","reason":null}],"note":null}`

**Assistant 1:** سحر الأحمري مستشارة أسرية وزواجية تناسب موضوع مشاكل أسرية في البيت، وأقرب موعد متاح عندها اليوم الساعة 10:00 صباحاً. تفضّل تحجز مع سحر الأحمري؟

**Client 2:** بكرة الساعة 01:00 مساءً

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-31","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-31","dayLabel":"الخميس","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["vi…`

**Assistant 2:** موعد 01:00 مساءً بكرة متاح مع سحر الأحمري، والجلسة ممكن تكون 30 أو 60 دقيقة. تفضّل كم مدة الجلسة؟

**Client 3:** لا لحظة، غيرت رأيي. أبغى مستشار رجّال بدالها، من نفس التخصص

- tool `searchConsultants` output-available: input `{"category":"FAMILY","need":"مشاكل أسرية في البيت","gender":"MALE","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":59,"name":"أ. خالد الحمود","title":"مستشار أسري","image":"https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71yfsRawClVD1IRoexJ3u4sfrAkmb9WTLFiNdh","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":[],"rate":null,"reviews":1,"years":2,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"07:00","label":"اليوم 07:00 صباحاً"},"profileUrl":"/consultants/59","reason":null},{"cid":506,"name":"خالد ال سعد","title":"مختص قضايا أسرية و زواجيه","image":"","gender":"MALE","audience":"BOTH","category":"FAMILY","specialties":[],"rate":null,"reviews":0,"years":5,"price":{"from":130,"original":null…`

**Assistant 3:** أرشّح لك مستشارين رجال في نفس تخصص المشاكل الأسرية، تبي أي واحد يناسبك؟
