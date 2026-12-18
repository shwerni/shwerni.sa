/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// GET discover/times and GET discover/consultants (the app's docs/api/endpoints.md, Discover): the
// real routes, schemas and queries; the database (it records the sql), the pricing settings and the
// mobile session are recorders
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const world = {
  user: { id: "user-1" } as { id: string } | null,
  queries: [] as { sql: string; values: unknown[] }[],
  rows: [] as any[],
};

const db: any = {
  $queryRaw: async (query: { sql: string; values: unknown[] }) => {
    world.queries.push({ sql: query.sql, values: query.values });
    return world.rows;
  },
};
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/data/admin/settings/pricing", {
  getPricingSettings: async () => ({
    catalog: [{ minutes: 30, min: 120 }, { minutes: 45, min: 155 }, { minutes: 60, min: 175 }],
    defaultDurations: [30, 60],
    maxPackageDiscountPercent: 40,
    daftraDefaultProductId: null,
  }),
});
stubModule("@/lib/auth/require-mobile-user", {
  requireMobileUser: async () => {
    if (!world.user) {
      const { HttpError } = require("@/lib/api/http-error");
      throw new HttpError("unauthorized", 401);
    }
    return world.user;
  },
});

const timesRoute = require("@/app/api/mobile/discover/times/route");
const consultantsRoute = require("@/app/api/mobile/discover/consultants/route");
const { discoverDay } = require("@/data/mobile/discover");
const { getDatesAhead, timeZone } = require("@/utils/date");

process.env.APP_SECRET = "test-app-secret";
const get = (route: any, path: string) =>
  route.GET(
    Object.assign(
      new Request(`https://shwerni.test/api/mobile/${path}`, {
        headers: { "x-app-secret": "test-app-secret", "x-session-token": "t" },
      }),
      { nextUrl: new URL(`https://shwerni.test/api/mobile/${path}`) },
    ) as any,
    { params: Promise.resolve({}) },
  );

// a day in the window with no same-day cutoff (two days from riyadh today)
const laterDay = () => getDatesAhead(7, timeZone().iso)[2];

const consultantRow = (over: Record<string, unknown> = {}) => ({
  cid: 12, name: "مستشارة تجربة", title: "أخصائية نفسية", nabout: "نبذة", gender: "FEMALE", category: "PSYCHIC",
  image: "", rate: 0, cost30: 120, cost45: 155, cost60: 175, durations: [], seniority: new Date("2015-01-01"),
  review_count: 4, phone: "966500000000", commission: 60, userId: "owner-1", ...over,
});

const originalError = console.error;
beforeEach(() => {
  world.user = { id: "user-1" };
  world.queries = [];
  world.rows = [];
  console.error = () => undefined;
});
process.on("exit", () => {
  console.error = originalError;
});

describe("the booking window (discoverDay)", () => {
  // riyadh wall-clock times, the way timeZone().iso holds them
  const at = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m - 1, d, h, min);

  test("today from now + 25 minutes; later days without a cutoff; 7 days", () => {
    const now = at(2026, 12, 18, 10, 0);
    assert.deepEqual(discoverDay("2026-12-18", now), { open: true, after: "10:25" });
    assert.deepEqual(discoverDay("2026-12-20", now), { open: true, after: null });
    assert.deepEqual(discoverDay("2026-12-24", now), { open: true, after: null });
    assert.equal(discoverDay("2026-12-25", now), null);
    assert.equal(discoverDay("2026-12-17", now), null);
  });

  test("late at night the lead passes midnight: today closed, tomorrow from the lead", () => {
    const now = at(2026, 12, 18, 23, 50);
    assert.deepEqual(discoverDay("2026-12-18", now), { open: false, after: null });
    assert.deepEqual(discoverDay("2026-12-19", now), { open: true, after: "00:15" });
    assert.deepEqual(discoverDay("2026-12-25", now), { open: true, after: null });
  });
});

describe("GET discover/times", () => {
  test("401 without a session", async () => {
    world.user = null;
    const res = await get(timesRoute, `discover/times?date=${laterDay()}`);
    assert.equal(res.status, 401);
    assert.deepEqual(world.queries, []);
  });

  test("400 for a bad query or a date outside the window", async () => {
    for (const query of ["", "date=18-12-2026", `date=${laterDay()}&gender=OTHER`, `date=${laterDay()}&category=MEDICINE`, "date=2020-01-01"]) {
      const res = await get(timesRoute, `discover/times?${query}`);
      assert.equal(res.status, 400, query);
    }
    assert.deepEqual(world.queries, []);
  });

  test("the free times with the filters, through the booking's free-slot rule", async () => {
    world.rows = [{ time: "09:00" }, { time: "21:30" }];
    const res = await get(timesRoute, `discover/times?date=${laterDay()}&gender=FEMALE&category=PSYCHIC`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { times: ["09:00", "21:30"] });

    const [{ sql, values }] = world.queries;
    assert.ok(values.includes("FEMALE") && values.includes("PSYCHIC"));
    assert.ok(values.includes(laterDay()));
    // the listed consultants: the website's reels rule
    assert.match(sql, /c\.status = true/);
    assert.match(sql, /'PUBLISHED'::"ConsultantState"/);
    assert.match(sql, /c\."centerId" IS NULL/);
    // freeSlotWhere: paid and held orders, and free sessions
    assert.match(sql, /"free_sessions" fs/);
    assert.match(sql, /make_interval\(mins =>/);
  });

  test("an empty filter is the same as none (الكل)", async () => {
    await get(timesRoute, `discover/times?date=${laterDay()}&gender=&category=`);
    const [{ sql }] = world.queries;
    assert.doesNotMatch(sql, /c\.gender =/);
    assert.doesNotMatch(sql, /c\.category =/);
  });
});

describe("GET discover/consultants", () => {
  const path = (query: string) => `discover/consultants?date=${laterDay()}&time=19:00${query}`;

  test("401 without a session", async () => {
    world.user = null;
    assert.equal((await get(consultantsRoute, path(""))).status, 401);
  });

  test("400 for a bad time, cursor or page size", async () => {
    for (const query of [`discover/consultants?date=${laterDay()}`, `discover/consultants?date=${laterDay()}&time=7pm`, path("&cursor=0"), path("&pageSize=21"), path("&pageSize=x")]) {
      assert.equal((await get(consultantsRoute, query)).status, 400, query);
    }
  });

  test("public fields only, the contract's shape", async () => {
    world.rows = [consultantRow(), consultantRow({ cid: 13, rate: 4.5, image: "https://x/i.png", durations: [30, 45, 60] })];
    const res = await get(consultantsRoute, path(""));
    assert.equal(res.status, 200);
    const page = await res.json();
    assert.equal(page.nextCursor, null);
    assert.deepEqual(page.items[0], {
      cid: 12, name: "مستشارة تجربة", title: "أخصائية نفسية", about: "نبذة", gender: "FEMALE", category: "PSYCHIC",
      image: null, rate: null, years: page.items[0].years, reviews: 4, prices: { 30: 120, 45: 155, 60: 175 }, durations: [30, 60],
    });
    assert.ok(page.items[0].years >= 10);
    assert.equal(page.items[1].rate, 4.5);
    assert.deepEqual(page.items[1].durations, [30, 45, 60]);
    const text = JSON.stringify(page);
    for (const secret of ["966500000000", "commission", "owner-1"]) assert.doesNotMatch(text, new RegExp(secret));
  });

  test("paging: the cursor is the page number; one more row is read to know the next page", async () => {
    world.rows = Array.from({ length: 4 }, (_, i) => consultantRow({ cid: 20 + i }));
    const res = await get(consultantsRoute, path("&pageSize=3&cursor=2"));
    const page = await res.json();
    assert.deepEqual(page.items.map((c: any) => c.cid), [20, 21, 22]);
    assert.equal(page.nextCursor, "3");
    const { sql, values } = world.queries[0];
    assert.match(sql, /LIMIT \?\s+OFFSET \?/);
    assert.deepEqual(values.slice(-2), [4, 3]);
    assert.ok(values.includes("19:00"));
    assert.match(sql, /"free_sessions" fs/);
    assert.match(sql, /ORDER BY c\.sort_key DESC/);
  });

  test("the default page size is 8", async () => {
    await get(consultantsRoute, path(""));
    assert.deepEqual(world.queries[0].values.slice(-2), [9, 0]);
  });
});
