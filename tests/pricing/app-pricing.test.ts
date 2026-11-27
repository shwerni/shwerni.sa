/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// pricing step 7: GET /api/mobile/pricing. the real route (through its app-secret check); the
// database, the settings and the mobile session are recorders
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const world = {
  rows: new Map<number, any>(),
  owners: new Map<string, number>(),
  user: "user-1",
};

const row = (cid: number, over: Record<string, unknown> = {}) => ({
  cid, cost30: 150, cost45: 200, cost60: 250, costs: { 90: 400 }, durations: [], packagesDisabled: false, ...over,
});

const consultantDb = {
  findUnique: async ({ where }: any) => {
    const cid = where.cid ?? world.owners.get(where.userId);
    return cid !== undefined ? (world.rows.get(cid) ?? null) : null;
  },
};
stubModule("@/lib/database/db", { __esModule: true, default: { consultant: consultantDb }, prismaAll: { consultant: consultantDb } });
stubModule("@/data/admin/settings/pricing", {
  getPricingSettings: async () => ({
    catalog: [{ minutes: 30, min: 120 }, { minutes: 45, min: 155 }, { minutes: 60, min: 175, max: 900 }],
    defaultDurations: [30, 60],
    maxPackageDiscountPercent: 40,
    daftraDefaultProductId: null,
  }),
});
stubModule("@/lib/auth/require-mobile-user", { requireMobileUser: async () => ({ id: world.user }) });

const route = require("@/app/api/mobile/pricing/route");

process.env.APP_SECRET = "pricing-test";
const get = async (query = "") => {
  const res = await route.GET(
    new NextRequest(`https://x/api/mobile/pricing${query}`, { headers: { "x-app-secret": "pricing-test" } }) as any,
    { params: Promise.resolve({}) },
  );
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  world.rows = new Map([[7, row(7)], [8, row(8, { durations: [30, 45, 60], packagesDisabled: true })]]);
  world.owners = new Map([["owner-8", 8]]);
  world.user = "user-1";
});

test("the settings: catalog with labels and max, default lengths, package discount and length", async () => {
  const { status, body } = await get();
  assert.equal(status, 200);
  assert.deepEqual(body.catalog, [
    { minutes: 30, min: 120, label: "٣٠ دقيقة" },
    { minutes: 45, min: 155, label: "٤٥ دقيقة" },
    { minutes: 60, min: 175, max: 900, label: "٦٠ دقيقة" },
  ]);
  assert.deepEqual(body.defaultDurations, [30, 60]);
  assert.equal(body.maxPackageDiscountPercent, 40);
  assert.equal(body.packageMinutes, 45);
});

test("?cid: that consultant's lengths, prices (columns win, json extra) and package switch", async () => {
  assert.deepEqual((await get("?cid=7")).body.consultant, {
    cid: 7, durations: [30, 60], costs: { 30: 150, 45: 200, 60: 250, 90: 400 }, packagesDisabled: false,
  });
  assert.deepEqual((await get("?cid=8")).body.consultant.durations, [30, 45, 60]);
  assert.equal((await get("?cid=8")).body.consultant.packagesDisabled, true);
});

test("no cid: an owner gets his own, anyone else null", async () => {
  assert.equal((await get()).body.consultant, null);
  world.user = "owner-8";
  assert.equal((await get()).body.consultant.cid, 8);
});

test("a missing consultant → 404; a bad cid → 400", async () => {
  const missing = await get("?cid=99");
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body, { error: "الاستشاري غير موجود" });
  for (const bad of ["?cid=abc", "?cid=0", "?cid=1.5"]) assert.equal((await get(bad)).status, 400);
});

test("without the app secret → 401", async () => {
  const res = await route.GET(new NextRequest("https://x/api/mobile/pricing") as any, { params: Promise.resolve({}) });
  assert.equal(res.status, 401);
});
