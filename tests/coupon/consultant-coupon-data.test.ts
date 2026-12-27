/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the consultant's coupon, as stored (data/coupon.ts createConsultantsCoupon): a limit of 0 is
// unlimited (limits null) and no end date never expires (expires_at null), the values the form's
// "استخدام بدون حدود" and "بدون تاريخ انتهاء" send
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const world = { existing: null as any, created: [] as any[] };

const db = {
  coupon: {
    findUnique: async () => world.existing,
    create: async ({ data }: any) => (world.created.push(data), data),
  },
};
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });

const { createConsultantsCoupon } = require("@/data/coupon");

beforeEach(() => {
  world.existing = null;
  world.created = [];
});

test("createConsultantsCoupon: limit 0 is stored as unlimited, a null end as no end date", async () => {
  await createConsultantsCoupon(7, "SH2025", 20, 0, "2026-12-27", null, true);
  assert.equal(world.created.length, 1);
  assert.equal(world.created[0].consultantId, 7);
  assert.equal(world.created[0].limits, null);
  assert.equal(world.created[0].expires_at, null);
});

test("createConsultantsCoupon: a set limit and end date are stored as sent", async () => {
  await createConsultantsCoupon(7, "SH2025", 20, 5, "2026-12-27", "2027-01-10", false);
  assert.equal(world.created[0].limits, 5);
  assert.ok(world.created[0].expires_at instanceof Date);
});

test("createConsultantsCoupon: a code that exists already: nothing stored", async () => {
  world.existing = { code: "SH2025" };
  assert.equal(await createConsultantsCoupon(7, "SH2025", 20, 0, "2026-12-27", null, true), null);
  assert.equal(world.created.length, 0);
});
