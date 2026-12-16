/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// pricing step 6: the daftra product of an invoice from the pricing settings (catalog entry, then the
// default), with the transition env fallback (DAFTRA_PRODUCT_ID_<minutes>, then the 60 one). the real
// daftraProductFor and buildOrderInvoice; the settings are a recorder
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const world = {
  settings: null as any,
};

// no settings rows: getPricingSettings answers the defaults (catalog without products, no default)
const defaults = () => ({
  catalog: [{ minutes: 30, min: 120 }, { minutes: 45, min: 155 }, { minutes: 60, min: 175 }],
  defaultDurations: [30, 60],
  maxPackageDiscountPercent: 40,
  daftraDefaultProductId: null,
});

stubModule("@/data/admin/settings/pricing", { getPricingSettings: async () => structuredClone(world.settings) });

const { daftraProductFor } = require("@/lib/daftra/products");
const { buildOrderInvoice } = require("@/lib/daftra/invoice");
const { withTax } = require("@/utils/tax");

// today's env: the three products (the values are the test's own)
const ENV = { DAFTRA_PRODUCT_ID_30: "1101", DAFTRA_PRODUCT_ID_45: "1102", DAFTRA_PRODUCT_ID_60: "1103" };

beforeEach(() => {
  world.settings = defaults();
  Object.assign(process.env, ENV);
});

describe("daftraProductFor", () => {
  test("the settings' catalog product wins (over the default and the env)", async () => {
    world.settings.catalog[0].daftraProductId = 2001;
    world.settings.daftraDefaultProductId = 2999;
    assert.deepEqual(await daftraProductFor(30), { id: 2001, source: "catalog" });
  });

  test("a length without its own product gets the settings' default", async () => {
    world.settings.catalog[0].daftraProductId = 2001;
    world.settings.daftraDefaultProductId = 2999;
    assert.deepEqual(await daftraProductFor(45), { id: 2999, source: "default" });
    assert.deepEqual(await daftraProductFor(90), { id: 2999, source: "default" });
  });

  test("no settings rows: the env product of the length, then the 60 one", async () => {
    assert.deepEqual(await daftraProductFor(30), { id: 1101, source: "env" });
    assert.deepEqual(await daftraProductFor(45), { id: 1102, source: "env" });
    assert.deepEqual(await daftraProductFor(60), { id: 1103, source: "env" });
    assert.deepEqual(await daftraProductFor(90), { id: 1103, source: "env-60" }, "never fails for a length");
  });

  test("no product anywhere: null (the invoice is a config failure, as before)", async () => {
    for (const key of Object.keys(ENV)) delete process.env[key];
    assert.equal(await daftraProductFor(30), null);
  });
});

// a paid order as data/daftra.ts selects it
const order = (duration: string, over: Record<string, unknown> = {}) => ({
  oid: 123, name: "عميل", phone: "966500000000", author: "user-1", type: "SCHEDULED", gift: false, guest: null,
  sessionCount: 1, programId: null, packageId: null, scaleId: null, origin: "PLATFORM",
  created_at: new Date("2026-11-20T10:00:00Z"), daftraSkip: false,
  consultant: { name: "مستشار", category: "FAMILY" }, center: null, program: null, package: null, pleading: null, reconciliation: null,
  meeting: [{ session: 1, date: "2026-11-21", time: "10:00", duration }],
  payment: { id: "p", pid: "pay_1", total: duration === "60" ? 250 : 150, tax: 15, payment: "PAID", method: "visaMoyasar", wallet: 0, usedCoupon: null },
  ...over,
});
const config = { enabled: true, ok: true, subdomain: "x", apiKey: "k", walletMethod: "wallet", startDate: "2026-01-01", clientEmail: "a@b.co" };

describe("invoices with today's data (no settings rows, the env products)", () => {
  for (const [label, duration, extra, envId, total] of [
    ["30 minutes", "30", {}, 1101, 150],
    ["45 minutes (package)", "45", { packageId: "pkg-1", package: { count: 3 }, sessionCount: 3, payment: { id: "p", pid: "pay_2", total: 900, tax: 15, payment: "PAID", method: "visaMoyasar", wallet: 0, usedCoupon: null } }, 1102, 900],
    ["60 minutes", "60", {}, 1103, 250],
  ] as const) {
    test(label, async () => {
      const o = order(duration, extra);
      const product = await daftraProductFor(Number(duration));
      const built = buildOrderInvoice(o, config, product?.id ?? null);
      assert.equal(built.ok, true, built.error);
      assert.equal(built.productId, envId, "the same product as the env gave before");
      assert.equal(built.amount, withTax(total));
      assert.equal(built.item, `جلسة ${duration} دقيقة`);
      assert.deepEqual(built.lines.map((l: any) => l.amount), [withTax(total)]);
    });
  }

  test("an invoice with no product anywhere fails cleanly (nothing sent)", () => {
    const built = buildOrderInvoice(order("30"), config, null);
    assert.equal(built.ok, false);
    assert.match(built.error, /no daftra product/);
  });
});

// a gift order: Order.name/phone are the beneficiary, the Guest row is the payer
describe("gift orders: the invoice goes to the payer, never the beneficiary", () => {
  const gift = (over: Record<string, unknown> = {}) =>
    order("60", {
      gift: true,
      name: "المهدى له",
      phone: "966511111111",
      guest: { name: "الدافع", phone: "966522222222" },
      ...over,
    });

  test("the payer is the Guest row, and the notes name the payer as the client", async () => {
    const built = buildOrderInvoice(gift(), config, 1103);
    assert.equal(built.ok, true, built.error);
    assert.deepEqual(built.payer, { name: "الدافع", phone: "966522222222" });
    assert.match(built.notes, /اسم العميل: الدافع/);
    assert.match(built.notes, /جوال العميل: \+966522222222/);
    assert.match(built.notes, /نوع الطلب: .*هدية/);
    assert.doesNotMatch(built.notes, /966511111111/, "the beneficiary's phone is never on the invoice");
    assert.doesNotMatch(built.notes, /المهدى له/, "nor the beneficiary's name");
  });

  test("a gift order without its Guest row fails (never falls back to the beneficiary)", () => {
    const built = buildOrderInvoice(gift({ guest: null }), config, 1103);
    assert.equal(built.ok, false);
    assert.match(built.error, /no payer contact/);
  });

  test("an ordinary order: the payer is Order.name/phone, as before", () => {
    const built = buildOrderInvoice(order("60"), config, 1103);
    assert.equal(built.ok, true, built.error);
    assert.deepEqual(built.payer, { name: "عميل", phone: "966500000000" });
    assert.match(built.notes, /اسم العميل: عميل/);
  });
});
