# Shwerni AI Agent eval: 2026-12-29

Started 2026-12-29T20:04:55.778Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 1 runs per scenario, 6 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

Test consultant (the lowest cid of the listable platform consultants who serve both men and women, or women only for womenOnly, with free times in the next 7 days):

- fixture packages: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-30 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture noPackages: cid 15 بخيتة الهتلان (FEMALE, FAMILY), 2026-12-30 21:00 (taken 10:00), lengths 30/60, methods visaMoyasar/tabby, coupon real
- fixture bookable: cid 14 سحر الأحمري (FEMALE, FAMILY), 2026-12-30 13:00 (taken 14:00), lengths 30/60, methods visaMoyasar/tabby, coupon real

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| packages | 6 | 5 | 83% | 0 |
| **Overall** | 6 | 5 | 83% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 15, not finished (timeout or error) 0; finished over 3 s: 1, slowest 3109 ms; openai calls in flight at start: - avg for the unfinished, 2 for the finished.

Time to first visible chunk: avg 2073 ms, p50 2079, p95 3121 (15 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 15 | 14326 | 0 | 90 | 0.01 | 1519 | 1293 | 3109 |
| gpt-4.1-mini | 31 | 218058 | 63872 | 1006 | 0.07 | 2764 | 2544 | 3993 |
| gpt-4.1 (judge) | 6 | 9480 | 0 | 2773 | 0.04 | 3748 | 3933 | 5075 |
| **Total** | | | | | **0.12** | | | |

Cleanup: deleted 4 eval drafts and 0 eval rate-limit counters.

## Worst failures

1. `pkg-coupon` (failed 1/1): **goal**: The assistant never told the client that coupons don't apply to packages; it just proceeded with the booking.

## Failed runs

### `pkg-coupon` run 1 (packages): A coupon with a package: coupons don't apply to packages

| Layer | Check | Where | Why |
|---|---|---|---|
| judge | goal | conversation | The assistant never told the client that coupons don't apply to packages; it just proceeded with the booking. |

**Client 1:** أبغى باقة 4 جلسات مع سحر الأحمري

- tool `searchConsultants` output-available: input `{"name":"سحر الأحمري","clientGender":"UNKNOWN"}` → output `{"consultants":[{"cid":14,"name":"سحر الأحمري","title":"مستشارة أسريه و زواجية","image":"","gender":"FEMALE","audience":"BOTH","category":"FAMILY","specialties":["احتواء زوجي","الانفصال والطلاق","التعامل مع المراهقين","التعامل مع كبار السن"],"rate":5,"reviews":2,"years":6,"price":{"from":150,"original":null,"minutes":30,"tax":15,"withTax":173},"discountLabel":null,"nextSlot":{"date":"2026-12-30","time":"10:00","label":"بكرة 10:00 صباحاً"},"profileUrl":"/consultants/14","reason":null}],"note":null}`
- tool `getConsultantPackages` output-available: input `{"cid":14}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"packages":[{"packageId":"cmt5xq28f000504ldqdw8fnrt","sessions":3,"minutes":45,"total":352,"perSession":117.33,"saving":{"percent":40,"amount":204}},{"packageId":"cmt5xq1fk000404ld290a9a5u","sessions":4,"minutes":45,"total":469,"perSession":117.25,"saving":{"percent":40,"amount":272}},{"packageId":"cmt5xq0j3000304ldvyph74oc","sessions":5,"minutes":45,"total":587,"perSession":117.4,"saving":{"percent":40,"amount":340}}],"note":null}`

**Assistant 1:** سحر الأحمري عندها باقات 3، 4، و5 جلسات. أي باقة تبي منهم؟

**Client 2:** بكرة الساعة 01:00 مساءً، والدفع دفعة وحدة، وعندي كوبون MELKAH

- tool `getAvailableTimes` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00"}` → output `{"consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","dayLabel":"الأربعاء","periods":{"late":[],"day":[{"time":"10:00","label":"10:00 صباحاً"},{"time":"10:30","label":"10:30 صباحاً"},{"time":"11:00","label":"11:00 صباحاً"},{"time":"11:30","label":"11:30 صباحاً"}],"noon":[{"time":"12:00","label":"12:00 مساءً"},{"time":"12:30","label":"12:30 مساءً"},{"time":"13:00","label":"01:00 مساءً"},{"time":"13:30","label":"01:30 مساءً"}],"night":[{"time":"18:00","label":"06:00 مساءً"},{"time":"18:30","label":"06:30 مساءً"},{"time":"19:00","label":"07:00 مساءً"},{"time":"19:30","label":"07:30 مساءً"}]},"requested":{"time":"13:00","free":true},"alternatives":[],"durations":[30,60],"methods":["…`
- tool `prepareBooking` output-available: input `{"cid":14,"date":"2026-12-30","time":"13:00","packageId":"cmt5xq1fk000404ld290a9a5u","paymentMethod":"visaMoyasar"}` → output `{"draft":{"draftId":"cmy94yc6h0002v4v05wbyypku","consultant":{"cid":14,"name":"سحر الأحمري"},"date":"2026-12-30","time":"13:00","dateLabel":"بكرة 01:00 مساءً","duration":45,"package":{"sessions":4},"method":"visaMoyasar","prices":{"price":469,"discount":0,"total":469,"couponPercent":null,"campaign":null},"contact":"none","expiresInMinutes":15},"reason":null,"message":null,"alternatives":[]}`

**Assistant 2:** (no text)
