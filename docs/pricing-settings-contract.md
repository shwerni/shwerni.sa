# Pricing contract: session lengths, prices, packages, Daftra products

- **Owner:** the main site (this repo) owns the schema and these rules. The admin dashboard and the mobile app follow this file. **For the dashboard session, this is the source of truth.**
- **Status:** final, matching the shipped code (pricing steps 1–7 and the package rules, 2026-11-27). Everything here is live once `Consultant.packagesDisabled` is pushed (`db push`, Ziad).
- **Code references:**
  - rules: `utils/pricing.ts`;
  - constants: `constants/pricing.ts`, `constants/packages.ts`;
  - getter: `data/admin/settings/pricing.ts`;
  - saves: `handlers/conusltant/owner/profile.ts`, `data/packages.ts`;
  - Daftra: `lib/daftra/products.ts`;
  - purge: `app/api/revalidate/route.ts`.

## 1. Pricing settings (table `settings`, category `pricing`)

`Setting { category, subKey, value Json }`, unique on `(category, subKey)`. **The main site never writes these rows; the dashboard does.** A missing row (or a `null` value) means the default.

| subKey | value (Json) | default (missing or invalid) |
|---|---|---|
| `durationCatalog` | array of catalog entries | `[{"minutes":30,"min":120},{"minutes":45,"min":155},{"minutes":60,"min":175}]` |
| `defaultDurations` | array of ints | `[30, 60]` |
| `maxPackageDiscountPercent` | int | `40` |
| `daftraDefaultProductId` | int | none (`null`) |

### Catalog entry
```json
{ "minutes": 30, "min": 120, "max": 500, "daftraProductId": 1101 }
```
| field | rule |
|---|---|
| `minutes` | int, 5–240, unique in the catalog. **Entries over 60 are dropped** (the guard, until real-overlap booking ships) |
| `min` | number > 0, finite: the lowest price (SAR, before VAT) for a new or changed price |
| `max` | optional number > `min`: the highest price |
| `daftraProductId` | optional int > 0: the Daftra product invoiced for this length |

### Validation (`parsePricingSettings`; the dashboard must apply the same rules before saving)
- **Each key is parsed on its own.** An invalid key falls back to its default alone, logged as `[pricing-settings] <key>: <reason>`. The others still apply.
- **Unknown fields** of a catalog entry are dropped, never an error.
- **`durationCatalog`:**
  - at least one entry; `minutes` unique;
  - it **must contain 30** (instant) **and 45** (package sessions);
  - it's sorted by minutes after parsing;
  - an entry over 60 minutes is dropped alone, with its reason.
- **`defaultDurations`:**
  - a non-empty set of unique positive ints, **all in the catalog in use**;
  - otherwise the default `[30, 60]` is used, limited to the catalog (and if nothing is left, every catalog length).
- **`maxPackageDiscountPercent`:** int, 0–100.
- **`daftraDefaultProductId`:** int > 0.

### Read by the main site
- `getPricingSettings()`: `"use cache"`, `cacheTag("pricing-settings")`, `cacheLife("days")`.
- A database error is never cached: the defaults are answered and the next call queries again.

## 2. Consultant columns

| column | meaning |
|---|---|
| `cost30`, `cost45`, `cost60` (Float, not null) | legacy prices for 30 / 45 / 60 minutes. **Still the source for those lengths** (they win over `costs`) |
| `costs` (Json, default `{}`) | prices by length: `{ "30": 150, "60": 250, "90": 400 }`. Keys are minutes as strings; values are SAR before VAT |
| `durations` (Int[], default `[]`) | the consultant's **override** of single-session lengths. **Empty = the platform's `defaultDurations`** |
| `packagesDisabled` (Boolean, default `false`) | his "disable all packages" switch (section 4.4) |

### Reading prices: `readCosts(row)`
- `costs` values are used when the key is a positive int and the value a positive number. Anything else is ignored.
- **Then** `cost30`, `cost45`, `cost60` override the keys `"30"`, `"45"`, `"60"`.

### Writing prices: the dual-write (every writer, main site and dashboard)
- Write `costs` = the stored map with the new prices merged in, **and** each of `cost30/45/60` whose key is in the saved prices.
- A length not in the save keeps its column and its JSON key.
- **A new consultant:** the columns are not null, so a length he doesn't sell gets **its catalog minimum** (for example `cost45` = 155). `costs` holds only the prices he set.
- **Never write `durations` from a consultant-facing path.** Only the dashboard's admin screens set the override.

### Effective lengths: `effectiveDurations(settings, durations)`
- His override, kept to the catalog's lengths, deduplicated and sorted.
- If nothing is left (no override, or no override length in the catalog): `defaultDurations`.

## 3. Constants

| name | value | meaning |
|---|---|---|
| `INSTANT_DURATION` | 30 | instant sessions (a fixed product) |
| `PACKAGE_SESSION_MINUTES` | 45 | every package session (first and every next one) |
| `PLEADING_DURATION`, `RECONCILIATION_DURATION` | "60" | fixed products at their own prices |
| `PACKAGE_SESSION_COUNTS` | 3, 4, 5, 6, 8, 10 | the allowed package sizes |
| max active packages | 3 | activating a 4th switches off the one updated longest ago |

## 4. Rules

### 4.1 Which lengths a consultant sells
- **Single sessions:** only his effective lengths. The booking forms offer only those.
- **Default selection:** 30 when he sells it, else his first length.
- **At booking:** another length is refused (step `duration`, "مدة الجلسة غير متاحة لهذا المستشار").
- **Fixed products, never checked:**
  - instant (30, priced even when 30 isn't in his override);
  - packages (45, at the package's price);
  - pleading and reconciliation (60, own prices);
  - programs (their own length and price).
- **Existing orders** are never affected: each keeps its `Meeting.duration` and `Payment.total`.

### 4.2 Minimum price (every save of a consultant's prices)
`checkPrices(settings, fields, submitted, current)`:
- **`fields`:**
  - the profile (website or app): his effective lengths;
  - the packages page: his effective lengths, plus 45 while he has at least one active package (`basePriceFields`).
- **Every field needs a price** ("السعر مطلوب").
- **A new or changed price** (≠ the stored one) must be ≥ the catalog `min` ("يجب أن تكون التكلفة {min} على الأقل") and ≤ `max` when set ("يجب ألا تزيد التكلفة عن {max}").
- **An unchanged stored price below the minimum is kept and doesn't block the save.** The form shows "سعرك الحالي أقل من الحد الأدنى (١٢٠ ر.س)، برجاء تحديثه".
- **Lengths outside `fields`** are ignored (not written).
- **Server message:** "<length label>: <message>", for example "٣٠ دقيقة: يجب أن تكون التكلفة 120 على الأقل".
- **Labels** use Arabic-Indic digits from a fixed map:
  - `durationLabel(30)` = "٣٠ دقيقة";
  - `minimumLabel(120)` = "الحد الأدنى ١٢٠ ر.س".

### 4.3 Package floor (the maximum package discount)
- **Floor** = `ceil(price45 × sessions × (100 − maxPackageDiscountPercent) / 100)`, computed in exact decimals and rounded **up** to a whole riyal (package prices are ints).
  - `price45` = his current 45 price (`readCosts(row)["45"]`).
  - Example: 155 × 3 at 40% = **279**; 168 × 6 = 604.8 → 605.
- **Checked when a package is saved:** a **new** package, a **changed price**, or an **activation** must be ≥ the floor, else it's refused with "أقل سعر مسموح لهذه الباقة {floor} ر.س" (Arabic-Indic digits).
- **Always allowed:** deactivating, or saving an existing package unchanged.
- **Never checked at checkout:** a package already below the floor keeps selling. The packages page warns "سعر هذه الباقة أقل من الحد المسموح ({floor} ر.س)، برجاء تحديثه" until he edits it.
- **A later change** to his 45 price or to the percent invalidates nothing. It applies on the next package edit.
- **Package price:** an int ≥ 1, ≤ 2,147,483,647, for an allowed session count.

### 4.4 The packages switch (`packagesDisabled`)
- **On:**
  - his packages are hidden from clients: his page, `/packages`, `GET /api/mobile/consultants/consultant/packages`;
  - a **new** package booking is refused (step `packages_disabled`, "الباقات غير متاحة لدى هذا المستشار حالياً");
  - **packages already sold keep working:** their clients still pick next sessions (45 minutes).
- **Off:** the same packages come back unchanged. The switch never touches `packages` rows.
- He still sees and edits his packages on his own page while it's on.

## 5. What the dashboard must write and validate

Write with the same rules as the main site, then send the purges in section 6.

| change | write | validate |
|---|---|---|
| a pricing setting | the full `value` of that key (no partial merge) | section 1 (the catalog keeps 30 and 45, no entry over 60, `defaultDurations` inside the catalog, percent 0–100, product ids > 0) |
| a consultant's prices | the dual-write (section 2): `costs` merged + `cost30/45/60` for the saved keys | section 4.2 for his fields: new or changed prices ≥ min (≤ max); unchanged low prices kept |
| a consultant's lengths (`durations`) | the int array; `[]` = the platform default | only catalog lengths (others are ignored by the main site); a non-empty override replaces the default entirely. **Give a consultant a price for every length in his new set** (an override length with no price can't be priced) |
| the packages switch | `packagesDisabled` | boolean |
| a package | `packages` row `{ consultantId, count, cost, isActive }` (unique `(consultantId, count)`) | section 3 sizes, int cost, the floor rule (section 4.3), max 3 active |
| a new consultant | the prices plus the not-null columns (section 2) | section 4.2 against his effective lengths |
| the raise-to-minimum tool (raises prices below the catalog minimum) | per consultant, the dual-write (section 2) for the raised lengths only, then the purges for his prices (section 6). One `finance_logs` row: `entity` `CONSULTANT_PRICES`, `entityId` his `cid` (as a string), `action` `UPDATE`, `changes` `[{ field, from, to }]` (one per raised length, e.g. `{ "field": "cost45", "from": 100, "to": 155 }`) | each `to` = that length's `min`; only prices below the min change |

## 6. Purge requests

```http
POST {MAIN_SITE_URL}/api/revalidate
x-dashboard-secret: <DASHBOARD_SECRET>
content-type: application/json

{ "tag": "<tag>" }
```
- **Answers:** `200 { "ok": true, "tag": "<tag>" }`; `401` (missing or wrong secret); `400` (`tag` not a string).
- **One tag per request.** The dashboard helper is `shopPost("api/revalidate", { tag })`.
- The main site calls `revalidateTag(tag, "max")`: the first request after a purge may still get the old value while it refreshes.

| after | send these tags |
|---|---|
| any pricing setting (catalog, default lengths, package discount, Daftra products) | `pricing-settings` |
| a consultant's prices | `consultant:{cid}`, `consultants`, and `center-consultants:{ceid}` when he belongs to a center |
| a consultant's lengths (`durations`) | `consultant:{cid}`, `consultants`, `center-consultants:{ceid}` (center only) |
| the packages switch | `consultant:{cid}`, `consultants`, `center-consultants:{ceid}` (center only) |
| a package | none (package lists and booking aren't cached) |
| the consultant of the month (section 10) | `consultant-of-month` |
| hiding, unpublishing or unapproving a consultant | `consultant:{cid}` and `consultants` (this also clears his consultant-of-the-month label; the others keep theirs) |

**Where each tag is attached:**
- `pricing-settings`: `getPricingSettings`;
- `consultant:{cid}`: the consultant page's `getCachedConsultant`;
- `consultants`: the home consultant cards;
- `center-consultants:{ceid}`: the center pages' consultant lists;
- `consultant-of-month`: `getConsultantOfMonthCids` (which also attaches `consultant:{cid}` for each chosen consultant).

The main site's own saves send these themselves.

## 7. Daftra products

- **Lookup per invoice** (`daftraProductFor(minutes)`, by the order's first meeting length):
  1. the catalog entry's `daftraProductId`;
  2. `daftraDefaultProductId`;
  3. **transition:** `DAFTRA_PRODUCT_ID_<minutes>`;
  4. then `DAFTRA_PRODUCT_ID_60`.
- **No failure for a length:** an invoice never fails because one length has no product. It fails (nothing sent, logged) only when no product exists anywhere.
- **Initial rows** (Ziad):
  - each catalog entry's `daftraProductId` = today's `DAFTRA_PRODUCT_ID_30 / _45 / _60`;
  - `daftraDefaultProductId` = the 60 product, or a dedicated generic product ("جلسة استشارية").
- **Step 9:** once the rows are written and invoices verified, the transition fallback is removed, then the three env vars (Vercel Production and Preview, local `.env`).
- The product ids are never sent to the app.

## 8. App endpoints

All require `x-app-secret` (otherwise **401** "Unauthorized: Invalid App Secret"). The routes marked "user" or "owner" also require the session (**401** without it).

| endpoint | returns | errors |
|---|---|---|
| `GET /api/mobile/pricing[?cid=]` (user) | `catalog [{ minutes, min, max?, label }]`, `defaultDurations`, `maxPackageDiscountPercent`, `packageMinutes` (45), `consultant { cid, durations (effective), costs (readCosts, every priced length), packagesDisabled } \| null` (with `cid`: that consultant; without: the owner's own, else null) | 400 bad `cid`; 404 "الاستشاري غير موجود" |
| `GET /api/mobile/consultants/{cid}/reservation-info` | `cost` (prices of his effective lengths), `durations` | `{ error }` when missing |
| `POST /api/mobile/reservations/quote` (user), `duration` = positive int | the quote | 400 `duration` ("مدة الجلسة غير متاحة لهذا المستشار"), 400 `packages_disabled`, 404 package / pricing / program, 400 bad input |
| `POST /api/mobile/reservations` (user) | the booking | the same 400s, 409 `coupon` (its message), 409 slot taken, 403 blocked, 429 rate limited |
| `POST /api/mobile/reservations/instant` (user), optional `couponCode` | the booking (30 minutes) | 409 `coupon`, 409 consultant unavailable/busy, 403, 429 |
| `GET /api/mobile/owner/profile` (owner) | `meta.minCosts { cost30, cost45, cost60 }` (from the settings), `meta.pricing { catalog, durations, packageMinutes, costs (his effective lengths) }` | |
| `POST` / `PATCH /api/mobile/owner/profile` (owner), `costs` map **or** legacy `cost30/45/60` | the save | 400 "<length>: <message>" (section 4.2) |
| `GET /api/mobile/owner/packages` (approved owner) | `packages [{ count, cost, isActive, updatedAt, floor, belowFloor }]`, `counts`, `minCost` (the smallest floor), `maxActive` (3), `packagesDisabled`, `packageSessionPrice`, `maxDiscountPercent`, `floors { count: floor }` | |
| `PUT /api/mobile/owner/packages` `{ count, cost, isActive }` | the list | 400 "أقل سعر مسموح لهذه الباقة {floor} ر.س"; 400 bad input |
| `PATCH /api/mobile/owner/packages` `{ disabled }` | the list | 400 bad input |
| `PUT /api/mobile/owner/packages/prices` (approved owner) `{ costs: { "30": n, "45": n, … } }`: the packages page's price save (`updateConsultantBaseCosts`, the website's). Send every price of his effective lengths, plus 45 while he has an active package; a 45 sent without one is ignored, as on the website. Only new or changed prices must meet the minimum / maximum (an unchanged low one is kept). Dual-write, then the purges (section 6) | the list, as GET (with the new `packageSessionPrice` and `floors`) | 400 "<length>: <message>" (section 4.2); 400 bad input; 403 not an approved owner |
| `GET /api/mobile/consultants/consultant/packages?cid=` | his packages; `[]` while the switch is on | |

## 9. Schema (owned here; applied with `db push` by Ziad)

```prisma
model Consultant {
  cost30           Float
  cost45           Float
  cost60           Float
  costs            Json    @default("{}")    // prices by length; the columns win for 30/45/60
  durations        Int[]   @default([])      // override of single-session lengths; [] = defaultDurations
  packagesDisabled Boolean @default(false)   // "disable all packages"
  // …
}
```
- `FinanceLogEntity` gains `CONSULTANT_PRICES` (the raise-to-minimum tool's log, section 5).
- No other model changed. `Setting` stores any Json.
- **Optional backfill** (not required, since the columns win): `UPDATE consultants SET costs = jsonb_build_object('30',cost30,'45',cost45,'60',cost60) WHERE costs = '{}'`.

## 10. Other settings: consultant of the month

Up to 5 consultants shown with a "مستشار الشهر" label on their cards and their profile headers. The app gets `consultantOfMonth: true` on each of them.

| category | subKey | value (Json) | none |
|---|---|---|---|
| `marketing` | `consultantOfMonth` | `{ "cids": [123, 45] }` | no row, `null`, `{ "cids": [] }`, or an invalid value |

- **Valid:** `cids` is a list of up to 5 positive ints (`CONSULTANT_OF_MONTH_MAX` in `constants/marketing.ts`). A repeat is ignored; the order is the order chosen.
  - The older `{ "cid": 123 }` (one consultant, before 2026-12-08) still reads as a list of one.
  - More than 5, or anything else, is invalid: none, with a logged issue.
- **Only a published, approved platform consultant counts** (`status = true`, `statusA = PUBLISHED`, `approved = APPROVED`, `centerId` null).
  - Anyone else in the list (a center consultant, a hidden one, an unapproved one) is left out; the others keep their label. The main site doesn't throw.
- **The dashboard picker:**
  - lists only published, approved platform consultants (no center consultants);
  - writes `{ "cids": [n, …] }` (1 to 5, different), or deletes the row for none;
  - each consultant added must be a shown platform consultant; one already on the list may stay after the site stops showing him (he gets no label until he is shown again);
  - then sends the purge `consultant-of-month` (section 6).
- **Cached:** `getConsultantOfMonthCids` (tags `consultant-of-month` and `consultant:{cid}` for each stored cid), one read per page.
  - Hiding or unpublishing a chosen consultant drops his label once `consultant:{cid}` is purged.
- **Rollout:** the main site reads both shapes, so deploy it before the dashboard starts writing `cids`. An older main site reads `{ "cids": … }` as invalid and shows no label.
- **Where the label shows:**
  - their cards: `/consultants`, `/freesessions`, `/event`, home (carousel and online list), `/instant` (not in "official" mode), `/discover`, `/packages` (both views), `/pleading`, the article's suggested consultants, `/favorite`;
  - their profile headers (`/consultants/{cid}`).
  - Not on center pages.
- **App:** `consultantOfMonth: boolean` on every consultant in `GET /api/mobile/consultants`, `GET /api/mobile/consultants/list` (`items`), `GET /api/mobile/consultants/consultant` and `GET /api/mobile/online`.
