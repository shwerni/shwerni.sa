/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// a consultant's account closure: asking from the app is always refused with the support message, an
// earlier request (before 2027-01) still shows its state, and the guards on one (no new booking, no
// profile edit or re-publish). the real routes, handler, data and reserve functions; the database is
// a recorder, the session and the heavy neighbours are stand-ins
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const SUPPORT = "لإغلاق حساب المستشار يرجى التواصل مع الدعم لتسوية المستحقات";

const world = {
  user: { id: "u-owner", role: "OWNER" } as any,
  consultant: { cid: 7, name: "مستشار", approved: "APPROVED", statusA: "PUBLISHED", status: true } as any,
  closure: null as any,
  calls: [] as { model: string; method: string; args: any }[],
};

const handlers: Record<string, Record<string, (args: any) => any>> = {
  consultantClosure: {
    findUnique: ({ where }: any) =>
      world.closure && world.closure.consultantId === where.consultantId ? { ...world.closure } : null,
  },
  consultant: {
    update: ({ data }: any) => ({ centerId: null, ...world.consultant, ...data }),
    findFirst: () => ({ name: "مستشار", commission: null, centerId: null, center: null }),
  },
};

const model = (name: string) =>
  new Proxy(
    {},
    {
      get: (_target, method) => async (args: any) => {
        world.calls.push({ model: name, method: String(method), args });
        const handler = handlers[name]?.[String(method)];
        return handler ? handler(args) : { count: 0 };
      },
    },
  );

const db: any = new Proxy(
  {},
  {
    get: (_target, key) => {
      if (key === "$transaction")
        return async (arg: any, options: any) => {
          world.calls.push({ model: "$transaction", method: "run", args: options });
          return Array.isArray(arg) ? Promise.all(arg) : arg(db);
        };
      if (key === "$queryRaw") return async () => [{ exists: false }];
      if (key === "$executeRaw") return async () => 0;
      if (typeof key === "symbol" || key === "then") return undefined;
      return model(key);
    },
  },
);

const pass = { safeParse: (data: unknown) => ({ success: true, data }) };

stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/lib/auth/require-mobile-user", { requireMobileUser: async () => world.user });
stubModule("@/data/consultant", {
  getOwnerApprovalByUser: async () => world.consultant,
  getOwnerbyAuthor: async () => (world.consultant ? { ...world.consultant, userId: world.user.id } : null),
});
stubModule("next/cache", {
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  cacheTag: () => undefined,
  cacheLife: () => undefined,
});
stubModule("@/lib/rate-limit", { rateLimit: async () => true });
stubModule("@/lib/notifications/site", {
  notificationSecurityOtp: async () => assert.fail("no code is sent to a consultant"),
  notificationNewFreeSession: async () => undefined,
});
// the profile save's neighbours
stubModule("@/schemas", { ConsultantSchema: pass, reservationSchema: pass, programReservationSchema: pass, freeSessionSchema: pass });
stubModule("@/schemas/consultant/iban", { BankAccountSchema: pass });
stubModule("@/lib/api/gatewaies/iban", { checkSaudiIban: (iban: string) => ({ ok: true, iban, bankCode: "80" }) });
stubModule("@/data/blocked", { CheckIsBlocked: async () => false });
stubModule("@/data/admin/settings/finance", { getTaxCommission: async () => ({ commission: 60, tax: 15 }), getFinanceConfig: async () => null });
stubModule("@/data/admin/settings/pricing", { getPricingSettings: async () => ({ catalog: [], defaultDurations: [30, 60] }) });
stubModule("@/lib/api/ai/ai", { aiAcceptOwners: async () => false });
stubModule("@/lib/api/telegram/templates/owner", { sendReviewerNotification: async () => undefined });
// the reserve functions' neighbours
stubModule("@/data/wallet", { addWalletCredit: async () => undefined, payPartiallyByWallet: async () => undefined });
stubModule("@/data/meeting-log", { logBookedMeeting: async () => undefined, writeMeetingLog: async () => undefined });
stubModule("@/lib/api/telegram/telegram", { telegramAdmin: async () => undefined });
stubModule("@/handlers/admin/order/payment", { onPaymentHold: async () => undefined, onPaymentRefund: async () => undefined, onPaymentSuccess: async () => undefined });
stubModule("@/data/instant-payment", { holdInstantPaymentIfTaken: async () => false });
stubModule("@/data/booking/lock", { lockConsultantBookings: async () => undefined });
stubModule("@/lib/api/google", { createGoogleMeeting: async () => null });

const closureRoute = require("@/app/api/mobile/owner/account/closure/route");
const codeRoute = require("@/app/api/mobile/owner/account/closure/code/route");
const { saveConsultant, ownerVisibility } = require("@/handlers/conusltant/owner/profile");
const { reserveConsultant } = require("@/data/order/reserveation");
const { reserveProgram } = require("@/data/order/program");
const { reserveFreeSession } = require("@/data/freesession");

process.env.APP_SECRET = "test-app-secret";
const call = (route: any, method: "GET" | "POST", body?: unknown) =>
  route[method](
    new Request("https://shwerni.test/api/mobile/owner/account/closure", {
      method,
      headers: { "x-app-secret": "test-app-secret", "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    { params: Promise.resolve({}) },
  );

const writes = (modelName: string, method?: string) =>
  world.calls.filter((c) => c.model === modelName && (!method || c.method === method));

// a request sent before consultants closed through support
const asked = () => {
  world.closure = { consultantId: 7, userId: "u-owner", requestedAt: new Date(), earningsPaidAt: null, closedAt: null };
};

const originalError = console.error;
const originalLog = console.log;
beforeEach(() => {
  world.user = { id: "u-owner", role: "OWNER" };
  world.consultant = { cid: 7, name: "مستشار", approved: "APPROVED", statusA: "PUBLISHED", status: true };
  world.closure = null;
  world.calls = [];
  console.error = () => undefined;
  console.log = () => undefined;
});
process.on("exit", () => {
  console.error = originalError;
  console.log = originalLog;
});

describe("GET / POST owner/account/closure", () => {
  test("asking, for a code or the closure: always 403 with the support message, nothing changes", async () => {
    for (const res of [await call(closureRoute, "POST", { code: "12345" }), await call(codeRoute, "POST")]) {
      assert.equal(res.status, 403);
      assert.equal((await res.json()).error, SUPPORT);
    }
    assert.equal(world.calls.length, 0);
  });

  test("GET without an earlier request: 403 with the support message", async () => {
    const res = await call(closureRoute, "GET");
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error, SUPPORT);
  });

  test("GET with an earlier request: its state", async () => {
    asked();
    const res = await call(closureRoute, "GET");
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "requested");
    assert.deepEqual(body.blockers, []);
  });

  test("a client account: 403; an owner without a consultant row: 404", async () => {
    world.user = { id: "u-client", role: "USER" };
    assert.equal((await call(closureRoute, "GET")).status, 403);
    world.user = { id: "u-owner", role: "OWNER" };
    world.consultant = null;
    assert.equal((await call(closureRoute, "GET")).status, 404);
  });
});

describe("an earlier request: no new booking, no edit, no re-publish", () => {
  test("reserveConsultant refuses (the website's Pay and the app's create)", async () => {
    asked();
    const result = await reserveConsultant({ cid: 7, time: "10:00", date: new Date(), user: "u-client", phone: "966500000001" }, 100, 15, 60);
    assert.deepEqual(result, { state: false, code: "owner_missing", message: "هذا المستشار غير متاح حالياً" });
    assert.equal(writes("$transaction").length, 0);
  });

  test("reserveConsultant goes on as before without a request", async () => {
    await reserveConsultant({ cid: 7, time: "10:00", date: new Date(), user: "u-client", phone: "966500000001" }, 100, 15, 60);
    assert.ok(writes("consultantClosure", "findUnique").length > 0);
    assert.ok(writes("$transaction").length > 0);
  });

  test("reserveProgram and reserveFreeSession refuse", async () => {
    asked();
    const program = await reserveProgram({ cid: 7, duration: 60, time: "10:00", date: new Date() }, 100, 15);
    assert.deepEqual(program, { state: false, code: "info", message: "هذا المستشار غير متاح حالياً" });
    assert.equal(await reserveFreeSession({ cid: 7, time: "10:00", date: new Date() }), null);
    assert.equal(writes("$transaction").length, 0);
  });

  test("the profile save and the visibility switch can't publish it again", async () => {
    asked();
    const saved = await saveConsultant(
      "u-owner", "966500000000",
      { name: "مستشار", title: "مستشار أسري", category: "FAMILY", gender: "MALE", costs: {} },
      "", "", "", "", "", [], [], "BOTH", new Date("2015-01-01").toISOString(),
      { holderName: "صاحب الحساب", iban: "SA0000" },
    );
    assert.deepEqual(saved, { state: false, message: "تم طلب إغلاق هذا الحساب، لا يمكن تعديل الملف" });
    assert.equal(writes("consultant", "update").length, 0);

    const shown = await ownerVisibility("u-owner", true);
    assert.equal(shown.state, false);
    assert.equal(writes("consultant", "update").length, 0);

    // hiding stays allowed
    const hidden = await ownerVisibility("u-owner", false);
    assert.equal(hidden.state, true);
  });

  test("a failed closure read (the table not there yet) keeps bookings going", async () => {
    const read = handlers.consultantClosure.findUnique;
    handlers.consultantClosure.findUnique = () => {
      throw Object.assign(new Error("missing table"), { code: "P2021" });
    };
    try {
      const program = await reserveProgram({ cid: 7, duration: 60, time: "10:00", date: new Date() }, 100, 15);
      assert.notEqual(program?.message, "هذا المستشار غير متاح حالياً");
      assert.ok(writes("$transaction").length > 0);
    } finally {
      handlers.consultantClosure.findUnique = read;
    }
  });
});
