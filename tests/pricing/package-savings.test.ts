/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// package savings: one rule (utils/packages.ts) against one 45-minute session's price now, the
// campaign applied. the batch price (singleSessionPrices) must equal resolveConsultantPricing's,
// and the /packages savings sort and cards use it; the database is a recorder
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the world
// ---------------------------------------------------------------------------------------------
type Rule = { did: number; name: string; type: "PERCENT" | "FIXED" | "OVERRIDE"; discount: number; durations: number[] };
type Row = { cid: number; cost30: number; cost45: number; cost60: number; costs: unknown; durations: number[] };

const world = {
  consultants: new Map<number, Row>(),
  // each consultant's active discount links, newest (highest discountId) first
  links: new Map<number, Rule[]>(),
  // the /packages sql: rows by query kind
  packageRows: [] as any[],
  consultantRows: [] as any[],
  linkWheres: [] as any[],
};

const row = (cid: number, cost45: number, over: Partial<Row> = {}): Row => ({
  cid, cost30: 150, cost45, cost60: 250, costs: {}, durations: [], ...over,
});

const sqlOf = (query: any, values: any[]) =>
  Array.isArray(query) ? [...query, ...values.map((v) => (typeof v?.sql === "string" ? v.sql : ""))].join(" ") : String(query?.sql ?? query);

const db: any = {
  consultant: {
    findUnique: async ({ where }: any) => world.consultants.get(where.cid) ?? null,
    findMany: async ({ where }: any) => [...world.consultants.values()].filter((r) => where.cid.in.includes(r.cid)),
  },
  discountConsultant: {
    findFirst: async ({ where }: any) => {
      const rule = world.links.get(where.consultantId)?.[0];
      return rule ? { consultantId: where.consultantId, discountId: rule.did, discount: rule } : null;
    },
    findMany: async ({ where }: any) => {
      world.linkWheres.push(where);
      return where.consultantId.in
        .flatMap((cid: number) => (world.links.get(cid) ?? []).map((rule) => ({ consultantId: cid, discountId: rule.did, discount: rule })))
        .sort((a: any, b: any) => b.discountId - a.discountId);
    },
  },
  $queryRaw: async (query: any, ...values: any[]) => {
    const sql = sqlOf(query, values);
    if (/COUNT\(DISTINCT/i.test(sql)) return [{ count: world.consultantRows.length }];
    if (/COUNT\(\*\)::int AS count/i.test(sql)) return [{ count: world.packageRows.length }];
    return /json_agg/.test(sql) ? world.consultantRows.map((r) => ({ ...r })) : world.packageRows.map((r) => ({ ...r }));
  },
};
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/data/admin/settings/pricing", {
  getPricingSettings: async () => ({
    catalog: [{ minutes: 30, min: 120 }, { minutes: 45, min: 155 }, { minutes: 60, min: 175 }],
    defaultDurations: [30, 60], maxPackageDiscountPercent: 40, daftraDefaultProductId: null,
  }),
});
stubModule("next/cache", { revalidateTag: () => undefined, revalidatePath: () => undefined, cacheTag: () => undefined, cacheLife: () => undefined });

const { packageSavings, savingsRatio } = require("@/utils/packages");
const { resolveConsultantPricing, singleSessionPrices } = require("@/data/event");
const { getPublicPackages, getPublicPackageConsultants } = require("@/data/packages");

const filters = (sort: string, page = 1) => ({ search: "", category: [], gender: [], sessions: [], page, sort });

beforeEach(() => {
  world.consultants = new Map([
    [7, row(7, 200)],
    [8, row(8, 300)],
    [9, row(9, 0, { cost45: undefined as any })],
  ]);
  world.links = new Map();
  world.packageRows = [];
  world.consultantRows = [];
  world.linkWheres = [];
});

// ---------------------------------------------------------------------------------------------
describe("the saving rule", () => {
  test("against the same sessions at one 45-minute price; nothing without a price or a saving", () => {
    assert.deepEqual(packageSavings(200, 5, 800), { percent: 20, amount: 200 });
    assert.deepEqual(packageSavings(null, 5, 800), { percent: 0, amount: 0 });
    assert.deepEqual(packageSavings(0, 5, 800), { percent: 0, amount: 0 });
    // a package dearer than its sessions shows no saving (never a negative one)
    assert.deepEqual(packageSavings(100, 3, 400), { percent: 0, amount: 0 });
    assert.equal(savingsRatio(200, 5, 800), 0.8);
    assert.equal(savingsRatio(null, 5, 800), null);
  });
});

describe("singleSessionPrices: the same price as resolveConsultantPricing", () => {
  const cases: [string, Rule[]][] = [
    ["no campaign", []],
    ["a percent campaign on 45", [{ did: 3, name: "c", type: "PERCENT", discount: 25, durations: [30, 45, 60] }]],
    ["a fixed campaign on 45", [{ did: 3, name: "c", type: "FIXED", discount: 40, durations: [45] }]],
    ["a campaign that skips 45", [{ did: 3, name: "c", type: "PERCENT", discount: 50, durations: [30, 60] }]],
    [
      "two campaigns: the newest wins",
      [
        { did: 9, name: "new", type: "PERCENT", discount: 10, durations: [45] },
        { did: 2, name: "old", type: "PERCENT", discount: 50, durations: [45] },
      ],
    ],
  ];
  for (const [name, rules] of cases) {
    test(name, async () => {
      world.links.set(7, rules);
      const one = (await resolveConsultantPricing(7, [45])).cost["45"];
      const batch = (await singleSessionPrices([7, 8], 45)).get(7);
      assert.equal(batch, one);
    });
  }

  test("platform discounts only, active ones only; no price for that length: left out", async () => {
    const prices = await singleSessionPrices([7, 9], 45);
    assert.equal(prices.has(9), false);
    const where = world.linkWheres[0];
    assert.equal(where.status, true);
    assert.deepEqual(Object.keys(where.discount).sort(), ["endDate", "startDate", "status"]);
    assert.deepEqual(where.AND, [{ consultant: { centerId: null }, discount: { centerId: null } }]);
    assert.deepEqual(await singleSessionPrices([], 45), new Map());
  });
});

describe("/packages: the cards and the savings sort use the 45-minute price, the campaign applied", () => {
  const consultantColumns = { name: "م", title: "", image: null, rate: null, gender: "MALE", category: "FAMILY", review_count: 0 };

  test("one row per package: each gets its consultant's single price; savings sorts by it, none last", async () => {
    // 7: 45 at 200, but a 50% campaign → 100; 8: 45 at 300
    world.links.set(7, [{ did: 3, name: "c", type: "PERCENT", discount: 50, durations: [45] }]);
    world.packageRows = [
      { id: "a", count: 3, cost: 270, cid: 7, ...consultantColumns }, // 270 / 300 = 0.9
      { id: "b", count: 3, cost: 600, cid: 8, ...consultantColumns }, // 600 / 900 ≈ 0.67
      { id: "c", count: 3, cost: 500, cid: 9, ...consultantColumns }, // no 45 price: last
      { id: "d", count: 5, cost: 1200, cid: 8, ...consultantColumns }, // 1200 / 1500 = 0.8
    ];
    const out = await getPublicPackages(filters("savings"));
    assert.deepEqual(out.items.map((i: any) => i.id), ["b", "d", "a", "c"]);
    assert.deepEqual(out.items.map((i: any) => i.single), [300, 300, 100, null]);
    assert.equal(out.total, 4);

    // the card's numbers from the same rule
    const a = out.items.find((i: any) => i.id === "a");
    assert.deepEqual(packageSavings(a.single, a.count, a.cost), { percent: 10, amount: 30 });

    // another sort keeps the sql's order and still gets the single price
    const other = await getPublicPackages(filters("price_asc"));
    assert.deepEqual(other.items.map((i: any) => i.single), [100, 300, null, 300]);
  });

  test("one row per consultant: ranked by the best package's saving", async () => {
    world.consultantRows = [
      { cid: 7, ...consultantColumns, packages: [{ id: "a", count: 3, cost: 570 }] }, // 570 / 600 = 0.95
      { cid: 8, ...consultantColumns, packages: [{ id: "b", count: 3, cost: 850 }, { id: "d", count: 5, cost: 1200 }] }, // best 0.8
      { cid: 9, ...consultantColumns, packages: [{ id: "c", count: 3, cost: 500 }] },
    ];
    const out = await getPublicPackageConsultants(filters("savings"));
    assert.deepEqual(out.items.map((i: any) => i.cid), [8, 7, 9]);
    assert.deepEqual(out.items.map((i: any) => i.single), [300, 200, null]);
  });
});
