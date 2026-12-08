/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// PUT /api/mobile/owner/packages/prices: the app's packages-page price save. the real route, guard,
// updateConsultantBaseCosts (checkPrices, dual-write, purges) and the GET answer builder; the
// database, the settings, the mobile session and next's cache are recorders
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the world
// ---------------------------------------------------------------------------------------------
type Row = {
  cid: number; centerId: number | null; cost30: number; cost45: number; cost60: number;
  costs: unknown; durations: number[]; packagesDisabled: boolean; packagesActive: boolean;
};

const world = {
  row: null as Row | null,
  approval: { cid: 7, name: "مستشار تجربة", approved: "APPROVED" } as { cid: number; name: string; approved: string } | null,
  packages: [] as { count: number; cost: number; isActive: boolean; updated_at: Date }[],
  writes: [] as any[],
  tags: [] as string[],
};

const settings = {
  catalog: [{ minutes: 30, min: 120 }, { minutes: 45, min: 155 }, { minutes: 60, min: 175 }],
  defaultDurations: [30, 60],
  maxPackageDiscountPercent: 40,
  daftraDefaultProductId: null,
};

const row = (over: Partial<Row> = {}): Row => ({
  cid: 7, centerId: null, cost30: 150, cost45: 200, cost60: 250, costs: {}, durations: [],
  packagesDisabled: false, packagesActive: true, ...over,
});

// ---------------------------------------------------------------------------------------------
// stand-ins
// ---------------------------------------------------------------------------------------------
const db: any = {
  consultant: {
    findUnique: async () =>
      world.row ? { ...world.row, packages: world.row.packagesActive ? [{ id: "p" }] : [] } : null,
    update: async ({ data }: any) => {
      world.writes.push({ op: "update", data });
      Object.assign(world.row!, data);
      return { ...world.row };
    },
  },
  package: { findMany: async () => world.packages.map((p) => ({ ...p })) },
};
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/data/admin/settings/pricing", { getPricingSettings: async () => structuredClone(settings) });
stubModule("next/cache", {
  revalidateTag: (tag: string) => world.tags.push(tag),
  revalidatePath: () => undefined,
  cacheTag: () => undefined,
  cacheLife: () => undefined,
});
// the real requireApprovedOwner, over a signed-in owner and his approval row
stubModule("@/lib/auth/require-mobile-user", { requireMobileUser: async () => ({ id: "user-1", role: "OWNER" }) });
stubModule("@/data/consultant", { getOwnerApprovalByUser: async () => world.approval });

const pricesRoute = require("@/app/api/mobile/owner/packages/prices/route");
const packagesRoute = require("@/app/api/mobile/owner/packages/route");
const { packageFloor } = require("@/utils/pricing");

beforeEach(() => {
  world.row = row();
  world.approval = { cid: 7, name: "مستشار تجربة", approved: "APPROVED" };
  world.packages = [
    { count: 4, cost: 500, isActive: true, updated_at: new Date("2026-11-01") },
    { count: 8, cost: 900, isActive: false, updated_at: new Date("2026-11-02") },
  ];
  world.writes = [];
  world.tags = [];
});

// ---------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------
process.env.APP_SECRET = "test-app-secret";
const appRequest = (method: string, body?: unknown) =>
  new Request("https://shwerni.test/api/mobile/owner/packages/prices", {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    headers: { "content-type": "application/json", "x-app-secret": "test-app-secret" },
  }) as any;
const ctx = { params: Promise.resolve({}) };

const putPrices = async (body: unknown) => {
  const res = await pricesRoute.PUT(appRequest("PUT", body), ctx);
  return { status: res.status, body: await res.json() };
};
const getPackages = async () => (await packagesRoute.GET(appRequest("GET"), ctx)).json();

const lastUpdate = () => world.writes.filter((w) => w.op === "update").at(-1)?.data;
const floorsFor = (price: number) =>
  Object.fromEntries([3, 4, 5, 6, 8, 10].map((c) => [String(c), packageFloor(price, c, 40)]));

// ---------------------------------------------------------------------------------------------
// tests
// ---------------------------------------------------------------------------------------------
describe("PUT /api/mobile/owner/packages/prices", () => {
  test("a valid 45 price is saved (dual-write) and the answer carries the new floors, as GET", async () => {
    const { status, body } = await putPrices({ costs: { 30: 150, 45: 220, 60: 250 } });
    assert.equal(status, 200);
    assert.deepEqual(lastUpdate(), { costs: { 30: 150, 45: 220, 60: 250 }, cost30: 150, cost45: 220, cost60: 250 });

    assert.equal(body.packageSessionPrice, 220);
    assert.deepEqual(body.floors, floorsFor(220));
    assert.equal(body.minCost, packageFloor(220, 3, 40));
    // the 4-session package at 500 is now under its floor (528): flagged, still listed
    assert.deepEqual(
      body.packages.map((p: any) => [p.count, p.floor, p.belowFloor]),
      [[4, 528, true], [8, 1056, false]],
    );
    // the same body as GET, so the app can replace its cache
    assert.deepEqual(body, await getPackages());
  });

  test("a new 45 below the minimum: 400 with its label, nothing written or purged", async () => {
    const { status, body } = await putPrices({ costs: { 30: 150, 45: 150, 60: 250 } });
    assert.equal(status, 400);
    assert.deepEqual(body, { error: "٤٥ دقيقة: يجب أن تكون التكلفة 155 على الأقل" });
    assert.deepEqual(world.writes, []);
    assert.deepEqual(world.tags, []);
  });

  test("a missing 45 while he has an active package: 400 with its label", async () => {
    const { status, body } = await putPrices({ costs: { 30: 150, 60: 250 } });
    assert.equal(status, 400);
    assert.deepEqual(body, { error: "٤٥ دقيقة: السعر مطلوب" });
  });

  test("an unchanged low price is kept, and the other prices still save", async () => {
    world.row = row({ cost45: 140 });
    const { status, body } = await putPrices({ costs: { 30: 160, 45: 140, 60: 250 } });
    assert.equal(status, 200);
    assert.equal(lastUpdate().cost45, 140);
    assert.equal(lastUpdate().cost30, 160);
    assert.equal(body.packageSessionPrice, 140);
  });

  test("no active package: 45 can't be set (ignored, as on the website)", async () => {
    world.row = row({ packagesActive: false });
    const { status, body } = await putPrices({ costs: { 30: 150, 45: 300, 60: 250 } });
    assert.equal(status, 200);
    assert.equal("cost45" in lastUpdate(), false);
    assert.equal("45" in lastUpdate().costs, false);
    assert.equal(body.packageSessionPrice, 200);
  });

  test("the price caches are purged", async () => {
    await putPrices({ costs: { 30: 150, 45: 220, 60: 250 } });
    assert.deepEqual(world.tags, ["consultant:7", "consultants"]);
  });

  test("a non-approved owner gets 403, and nothing is written", async () => {
    world.approval = { cid: 7, name: "مستشار تجربة", approved: "PENDING" };
    const { status } = await putPrices({ costs: { 30: 150, 45: 220, 60: 250 } });
    assert.equal(status, 403);
    assert.deepEqual(world.writes, []);
  });

  test("a bad body: 400", async () => {
    assert.deepEqual(await putPrices({ prices: { 45: 220 } }), { status: 400, body: { error: "بيانات خاطئة" } });
    assert.deepEqual(await putPrices({ costs: [220] }), { status: 400, body: { error: "بيانات خاطئة" } });
    assert.deepEqual(world.writes, []);
  });
});
