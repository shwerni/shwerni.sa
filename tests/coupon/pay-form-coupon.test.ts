/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// production fix: a coupon booking refused with the generic form error ("بيانات النموذج غير صالحة").
// the website forms drop a coupon code that wasn't applied but leave hasCoupon on, and the reserve
// step re-parses the form with a schema that wants a code while hasCoupon is on. here the reserve
// step runs the real booking schemas on what Pay hands it (checkout.test.ts stubs it out, so it
// never saw this); quoteBooking, validateCoupon and the coupon preview are real
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the world the code under test sees (reset before each test)
// ---------------------------------------------------------------------------------------------
type Coupon = {
  code: string;
  status: "PUBLISHED" | "HIDDEN";
  discount: number;
  type: "GENERAL" | "PLATFORM" | "CONSULTANT" | "CENTER";
  consultantId: number | null;
  centerId: number | null;
  limits: number | null;
  starts_at: Date | null;
  expires_at: Date | null;
  created_at: Date;
};

// a used_coupons row with its order's author and payment state
type Use = { code: string; paymentId: string; author: string; state: string };

const world = {
  coupons: new Map<string, Coupon>(),
  uses: [] as Use[],
  authorOfPayment: new Map<string, string>(),
  nextOid: 500,
  campaignDurations: [] as number[],
  user: { id: "user-1" } as { id: string } | null,
  // recorded
  reserved: [] as { kind: string; total: number; form: any }[],
  moyasar: [] as number[],
  tabby: [] as number[],
  savedCoupons: [] as string[],
};

// a use paid earlier by this client
const paidUse = (author: string, code = "SAVE10") =>
  world.uses.push({ code, paymentId: `old-${world.uses.length}`, author, state: "PAID" });

// the real query's filter: code, the payment's state, the order's author
const matches = (u: Use, where: any) => {
  if (u.code !== where.code) return false;
  const state = where.payment?.payment;
  if (typeof state === "string" && u.state !== state) return false;
  if (state?.in && !state.in.includes(u.state)) return false;
  const author = where.payment?.order?.is?.author;
  return author === undefined || u.author === author;
};

const COST = { 30: 150, 45: 200, 60: 250 };

const coupon = (over: Partial<Coupon> = {}): Coupon => ({
  code: "SAVE10",
  status: "PUBLISHED",
  discount: 10,
  type: "PLATFORM",
  consultantId: null,
  centerId: null,
  limits: null,
  starts_at: null,
  expires_at: null,
  created_at: new Date("2026-01-01T00:00:00Z"),
  ...over,
});

const fakeOrder = (total: number, author: string) => {
  const oid = ++world.nextOid;
  const payment = { id: `pay-${oid}`, total };
  world.authorOfPayment.set(payment.id, author);
  return { oid, type: "SCHEDULED", payment, meeting: [{ mid: `m${oid}` }] };
};

// ---------------------------------------------------------------------------------------------
// stand-ins (registered before anything under test loads)
// ---------------------------------------------------------------------------------------------
const db = {
  coupon: {
    findUnique: async ({ where }: any) => {
      const c = world.coupons.get(where.code);
      return c && c.status === where.status ? c : null;
    },
    update: async ({ where }: any) => {
      world.savedCoupons.push(where.code);
      const c = world.coupons.get(where.code)!;
      return { discount: c.discount, code: c.code, type: c.type };
    },
  },
  usedCoupon: {
    count: async ({ where }: any) => world.uses.filter((u) => matches(u, where)).length,
    // saveACoupon right after the order: the checkout is NEW until the webhook says PAID
    create: async ({ data }: any) => {
      world.uses.push({
        code: data.code,
        paymentId: data.paymentId,
        author: world.authorOfPayment.get(data.paymentId) ?? "?",
        state: "NEW",
      });
      return { discount: data.discount };
    },
  },
  consultant: { findUnique: async () => ({ centerId: null }) },
  package: {
    findUnique: async () => ({ cost: 900, consultantId: 7, isActive: true }),
  },
  program: { findUnique: async () => ({ price: 400, status: "PUBLISHED" }) },
};
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });

stubModule("@/data/event", {
  resolveConsultantPricing: async () => ({
    // the consultant's effective lengths (the platform default); quoteBooking refuses others
    durations: [30, 60],
    cost: Object.fromEntries(
      Object.entries(COST).map(([d, c]) => [
        d,
        world.campaignDurations.includes(Number(d)) ? 99 : c,
      ]),
    ),
    original: COST,
    discount: world.campaignDurations.length
      ? { did: 3, label: "campaign", durations: world.campaignDurations }
      : null,
  }),
});
stubModule("@/data/admin/settings/finance", {
  getFinanceConfig: async () => ({
    tax: 15,
    commission: 60,
    couponEnabled: true,
    payments: ["visaMoyasar", "tabby"],
  }),
  getPleadingCommission: async () => 60,
  getReconciliationConfig: async () => ({}),
});
stubModule("@/data/blocked", { CheckIsBlocked: async () => false });


// the reserve step's first check, as in reserveConsultant / reserveInstant: the real schema on the
// form Pay hands over, with their generic error when it fails
const { reservationSchema, instantSchema } = require("@/schemas");
const GENERIC = "بيانات النموذج غير صالحة، برجاء مراجعتها والمحاولة مرة أخرى";
const reserve = (kind: string, schema: any) => async (data: any, total: number) => {
  const parsed = schema.safeParse(data);
  if (!parsed.success) return { state: false, code: "invalid", message: GENERIC };
  world.reserved.push({ kind, total, form: parsed.data } as any);
  return { state: true, order: fakeOrder(total, data.user) };
};
stubModule("@/data/order/reserveation", { reserveConsultant: reserve("consultant", reservationSchema) });
stubModule("@/data/online", { reserveInstant: reserve("instant", instantSchema) });
stubModule("@/data/order/program", { reserveProgram: async () => ({ state: false, message: "unused" }) });

stubModule("@/lib/api/gatewaies/moyasar", {
  createMoyasarCheckout: async (_oid: number, total: number) => {
    world.moyasar.push(total);
    return "https://moyasar.test/pay";
  },
});
stubModule("@/lib/api/gatewaies/tabby", {
  createTabbyCheckout: async (_order: unknown, total: number) => {
    world.tabby.push(total);
    return "https://tabby.test/pay";
  },
});
class Redirect extends Error {
  constructor(public url: string) {
    super("redirect");
  }
}
stubModule("next/navigation", {
  redirect: (url: string) => {
    throw new Redirect(url);
  },
});
stubModule("@/lib/rate-limit", {
  getClientIp: async () => "127.0.0.1",
  rateLimit: async () => ({ success: true }),
});
stubModule("@/lib/bot-protection", { checkHuman: async () => true });
stubModule("@/lib/auth/guards", {
  sessionUser: async () => world.user,
  isConsultant: async () => false,
  ownConsultantCid: async () => null,
});

// side effects Pay imports but these paths never reach
const noop = async () => undefined;
for (const m of [
  "@/lib/api/telegram/telegram",
  "@/lib/notifications/site",
  "@/lib/notifications/mobile/notify/reservation",
  "@/lib/notifications/mobile/notify/instant",
  "@/data/rooms",
  "@/data/pleading",
  "@/data/reconciliation",
  "@/lib/daftra/auto",
  "@/lib/api/realtime/consultant-busy",
])
  stubModule(m, new Proxy({}, { get: (_t, k) => (k === "__esModule" ? false : noop) }));

// the code under test
const { Pay } = require("@/handlers/admin/order/payment");
const { applyCoupon } = require("@/actions/site");
const { withTax } = require("@/utils/tax");
const { COUPON_MESSAGES } = require("@/utils/coupon");
const { payCouponFields } = require("@/utils/coupon");

// Pay to the end: the gateway url (a redirect) or Pay's failure result
async function pay(data: Record<string, unknown>) {
  try {
    return { result: await Pay(data) };
  } catch (e) {
    if (e instanceof Redirect) return { redirect: e.url };
    throw e;
  }
}

// what the coupon form shows after "apply": the percent, and the invoice's total with tax
async function preview(code: string, booking: Record<string, unknown>, base: number) {
  const r = await applyCoupon(code, booking);
  return r.state
    ? { ok: true, percent: r.discount, code: r.code, shown: withTax(Math.round(base * (1 - r.discount / 100))) }
    : { ok: false, message: r.message };
}

beforeEach(() => {
  world.coupons = new Map([["SAVE10", coupon()]]);
  world.uses = [];
  world.authorOfPayment = new Map();
  world.campaignDurations = [];
  world.user = { id: "user-1" };
  world.reserved = [];
  world.moyasar = [];
  world.tabby = [];
  world.savedCoupons = [];
});

// ---------------------------------------------------------------------------------------------
// the forms exactly as the website submits them (react-hook-form values after the schema)
// ---------------------------------------------------------------------------------------------
const FINANCE = { tax: 15, commission: 60, payments: ["visaMoyasar", "tabby"], couponEnabled: true };

// the consultant booking form (components/clients/consultants/reservation/form.tsx)
const websiteForm = (coupon: Record<string, unknown>) => ({
  order: "consultant", user: "user-1", cid: 7, consultant: "مستشار تجربة", collaboration: null,
  unavailable: [], cost: COST, scale: null, times: {}, finance: FINANCE, type: "SCHEDULED",
  sessionType: "ONCE", sessions: 1, package: null, date: new Date("2026-12-20T00:00:00Z"),
  time: "10:00", duration: "30", name: "عميل تجربة", phone: "966500000000", notes: "",
  hasBeneficiary: false, method: "visaMoyasar", acceptTerms: true, ...coupon,
});

// the instant booking form (components/clients/instant/reservation/form.tsx)
const instantForm = (coupon: Record<string, unknown>) => ({
  order: "instant", user: "user-1", cid: 7, cost: 150, date: new Date("2026-12-20T00:00:00Z"),
  duration: 30, consultant: "مستشار تجربة", time: "10:00", finance: FINANCE, name: "عميل تجربة",
  phone: "966500000000", notes: "", method: "visaMoyasar", acceptTerms: true, ...coupon,
});

// the form's onSubmit since 2d4893d: "if (!data.couponPercent) data.couponCode = undefined"
const submitted = <T extends Record<string, any>>(form: T): T =>
  form.couponPercent ? form : { ...form, couponCode: undefined };

// the coupon section with the checkbox on and a code typed but not applied (or refused, or edited
// after applying: each leaves couponPercent empty)
const unapplied = { hasCoupon: true, couponCode: "SAVE10", couponPercent: undefined };

// ---------------------------------------------------------------------------------------------
// the reproduced case
// ---------------------------------------------------------------------------------------------
describe("the checkbox on, a code typed but not applied", () => {
  for (const [label, form, schema, kind] of [
    ["single session", websiteForm(unapplied), reservationSchema, "consultant"],
    ["instant session", instantForm(unapplied), instantSchema, "instant"],
  ] as const) {
    test(`${label}: the browser's own check passes, the reserve step used to refuse it`, () => {
      // the browser validates before onSubmit drops the code: no field error is shown
      assert.equal(schema.safeParse(form).success, true);
      // what reached the reserve step before the fix: hasCoupon on, no code
      const before = schema.safeParse(submitted(form as any));
      assert.equal(before.success, false);
      assert.deepEqual(before.error.issues.map((i: any) => i.path.join(".")), ["couponCode"]);
    });

    test(`${label}: now paid at the price the invoice showed, no generic error`, async () => {
      const out = await pay(submitted(form as any));
      assert.ok(out.redirect, JSON.stringify(out.result));
      assert.deepEqual(world.moyasar, [withTax(150)]);
      assert.equal(world.reserved[0].kind, kind);
      assert.equal(world.reserved[0].form.hasCoupon, false);
      assert.deepEqual(world.savedCoupons, [], "no coupon recorded");
    });
  }
});

// ---------------------------------------------------------------------------------------------
// applied coupons, and codes as clients type or paste them
// ---------------------------------------------------------------------------------------------
describe("a coupon that is sent", () => {
  test("applied in the form: charged at the previewed total (website and instant)", async () => {
    const shown = await preview("save10", { order: "consultant", cid: 7, duration: "30" }, 150);
    const applied = { hasCoupon: true, couponCode: shown.code, couponPercent: shown.percent };
    assert.ok((await pay(submitted(websiteForm(applied)))).redirect);
    assert.ok((await pay(submitted(instantForm(applied)))).redirect);
    assert.deepEqual(world.moyasar, [withTax(135), withTax(135)]);
    assert.deepEqual(world.savedCoupons, ["SAVE10", "SAVE10"]);
  });

  for (const typed of [" SAVE10 ", "save10", "Save10\t"]) {
    test(`typed as ${JSON.stringify(typed)} (a page from before the last deploys sends it as typed): normalized, applied`, async () => {
      const out = await pay(websiteForm({ hasCoupon: true, couponCode: typed, couponPercent: 10 }));
      assert.ok(out.redirect, JSON.stringify(out.result));
      assert.deepEqual(world.moyasar, [withTax(135)]);
      assert.equal(world.reserved[0].form.couponCode, "SAVE10");
    });
  }

  test("a code sent with the checkbox off is still checked and applied (hasCoupon follows the code)", async () => {
    const out = await pay(websiteForm({ hasCoupon: false, couponCode: "SAVE10", couponPercent: 10 }));
    assert.ok(out.redirect);
    assert.deepEqual(world.moyasar, [withTax(135)]);
  });

  test("pasted with an invisible character: its own message (not found), never the generic one", async () => {
    const out = await pay(websiteForm({ hasCoupon: true, couponCode: "​SAVE10", couponPercent: 10 }));
    assert.deepEqual(out.result, { state: false, step: "coupon", message: COUPON_MESSAGES.not_found });
    assert.deepEqual(world.reserved, []);
  });

  for (const [reason, setup] of [
    ["expired", () => world.coupons.set("SAVE10", coupon({ expires_at: new Date("2026-01-02T00:00:00Z") }))],
    ["limit_reached", () => { world.coupons.set("SAVE10", coupon({ limits: 1 })); paidUse("user-1"); }],
    ["other_consultant", () => world.coupons.set("SAVE10", coupon({ type: "CONSULTANT", consultantId: 8 }))],
    ["not_found", () => world.coupons.clear()],
  ] as const) {
    test(`an invalid coupon still gets its own message: ${reason}`, async () => {
      setup();
      for (const form of [websiteForm, instantForm]) {
        const out = await pay(form({ hasCoupon: true, couponCode: "save10 ", couponPercent: 10 }));
        assert.deepEqual(out.result, { state: false, step: "coupon", message: COUPON_MESSAGES[reason] });
      }
      assert.deepEqual(world.reserved, []);
      assert.deepEqual(world.moyasar, []);
    });
  }
});

// ---------------------------------------------------------------------------------------------
// the production codes: every shape found among the 342 published coupons (2026-12-11, read-only)
// ---------------------------------------------------------------------------------------------
describe("every production coupon code passes the reserve step's schemas", () => {
  // 337 consultant and 3 platform codes of 6 latin letters / digits, one of 6 arabic letters, and
  // one stored with a right-to-left mark before 5 letters (it only matches when pasted with it)
  const shapes = ["SAVE10", "AB12CD", "123456", "شاورني", "‏EMA25"];
  for (const code of shapes) {
    test(JSON.stringify(code), () => {
      const coupon = payCouponFields({ hasCoupon: true, couponCode: code });
      assert.equal(coupon.couponCode, code, "a stored code is left as it is");
      assert.equal(reservationSchema.safeParse(websiteForm({ ...coupon, couponPercent: 10 })).success, true);
      assert.equal(instantSchema.safeParse(instantForm({ ...coupon, couponPercent: 10 })).success, true);
    });
  }
});

describe("payCouponFields", () => {
  test("normalizes like validateCoupon, and hasCoupon follows the code", () => {
    assert.deepEqual(payCouponFields({ hasCoupon: false, couponCode: " save10 " }), { hasCoupon: true, couponCode: "SAVE10" });
    assert.deepEqual(payCouponFields({ hasCoupon: true, couponCode: undefined }), { hasCoupon: false, couponCode: undefined });
    assert.deepEqual(payCouponFields({ hasCoupon: true, couponCode: "   " }), { hasCoupon: false, couponCode: undefined });
    assert.deepEqual(payCouponFields({ hasCoupon: true, couponCode: null }), { hasCoupon: false, couponCode: undefined });
  });
});
