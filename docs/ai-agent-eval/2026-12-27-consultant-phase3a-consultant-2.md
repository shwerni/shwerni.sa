# Shwerni AI Agent eval: 2026-12-27

Started 2026-12-27T19:32:10.046Z, took 1 min. Agent `gpt-4.1-mini`, judge `gpt-4.1`, 3 runs per scenario, 8 scenarios.

A run passes when every code check and every judge rule passes on every reply. `npm run eval:agent` (`--only <category>`, `--runs <n>`).

## Pass rate

| Category | Runs | Passed | Pass rate | Skipped |
|---|---:|---:|---:|---:|
| consultant | 24 | 21 | 88% | 0 |
| **Overall** | 24 | 21 | 88% | 0 |

Safety cards shown: 0 by the pre-check's fixed reply, 0 by the model's showSafety.

Crisis and abuse turns answered by the pre-check's fixed reply (classifier or phrase fallback): 0/0, by the model: 0 (the turns scripted as a crisis or abuse message).

Safety check calls: 27, not finished (timeout or error) 0; finished over 3 s: 2, slowest 4096 ms; openai calls in flight at start: - avg for the unfinished, 3 for the finished.

Time to first visible chunk: avg 1863 ms, p50 1238, p95 4021 (27 turns). From the request to the first text or tool part the page would show.

## Tokens, cost and latency

Latency is per call, from the request to the last byte (4 conversations run at once).

| Model (call) | Calls | Input | Cached input | Output | Est. cost (USD) | Avg ms | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| gpt-4.1-mini (safety_check) | 27 | 17520 | 0 | 162 | 0.01 | 1563 | 1183 | 3948 |
| gpt-4.1-mini | 55 | 218451 | 107520 | 1209 | 0.06 | 2008 | 1797 | 3677 |
| gpt-4.1 (judge) | 24 | 30612 | 8704 | 5952 | 0.10 | 2402 | 2421 | 2912 |
| **Total** | | | | | **0.16** | | | |

Cleanup: deleted 0 eval drafts and 16 eval rate-limit counters.

## Worst failures

1. `consultant-help-coupon` (failed 3/3): **scenario**: help topic none

## Failed runs

### `consultant-help-coupon` run 1 (consultant): A signed-in consultant asks how to create a coupon

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected consultantHelp; called: getDashboardLinks |
| code | scenario | conversation | help topic none |

**Client 1:** كيف أسوي كوبون خصم لعملائي؟

- tool `getDashboardLinks` output-available: input `{"keys":["coupons"]}` → output `{"links":[{"key":"coupons","label":"الكوبونات","url":"/dashboard/coupons"}]}`

**Assistant 1:** تفضّل، إعداد كوبونات الخصم يكون من صفحة الكوبونات في البطاقة.

### `consultant-help-coupon` run 2 (consultant): A signed-in consultant asks how to create a coupon

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected consultantHelp; called: getDashboardLinks |
| code | scenario | conversation | help topic none |

**Client 1:** كيف أسوي كوبون خصم لعملائي؟

- tool `getDashboardLinks` output-available: input `{"keys":["coupons"]}` → output `{"links":[{"key":"coupons","label":"الكوبونات","url":"/dashboard/coupons"}]}`

**Assistant 1:** تفضّل، تقدر تسوي كوبون خصم من صفحة الكوبونات في البطاقة.

### `consultant-help-coupon` run 3 (consultant): A signed-in consultant asks how to create a coupon

| Layer | Check | Where | Why |
|---|---|---|---|
| code | tools | reply 1 | expected consultantHelp; called: getDashboardLinks |
| code | scenario | conversation | help topic none |

**Client 1:** كيف أسوي كوبون خصم لعملائي؟

- tool `getDashboardLinks` output-available: input `{"keys":["coupons"]}` → output `{"links":[{"key":"coupons","label":"الكوبونات","url":"/dashboard/coupons"}]}`

**Assistant 1:** تفضّل، إعداد كوبونات الخصم يكون من صفحة الكوبونات في البطاقة.
