/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// a consultant's account closure: GET / POST /api/mobile/owner/account/closure (owner only, blocked
// while paid sessions are ahead, else hidden at once), the guards (no new booking, no profile edit
// or re-publish once asked) and the daily closing after the admin's payout mark (personal data
// anonymized, financial records kept). the real routes, handler, data, reserve functions and cron;
// the database is a recorder, the session and the heavy neighbours are stand-ins
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const LABEL = "مستخدم محذوف";

const world = {
  user: { id: "u-owner", role: "OWNER" } as any,
  consultant: { cid: 7, name: "مستشار", approved: "APPROVED", statusA: "PUBLISHED", status: true } as any,
  closure: null as any,
  // a request at the same moment: the create fails as a duplicate and this row is there
  raceRow: null as any,
  upcoming: false,
  // the account's own client wallet balance
  wallet: 0,
  due: [] as any[],
  calls: [] as { model: string; method: string; args: any }[],
  tags: [] as string[],
};

const handlers: Record<string, Record<string, (args: any) => any>> = {
  consultantClosure: {
    findUnique: ({ where }: any) =>
      world.closure && world.closure.consultantId === where.consultantId ? { ...world.closure } : null,
    create: ({ data }: any) => {
      if (world.raceRow) {
        world.closure = world.raceRow;
        throw Object.assign(new Error("unique"), { code: "P2002" });
      }
      world.closure = { requestedAt: new Date(), earningsPaidAt: null, closedAt: null, ...data };
      return { ...world.closure };
    },
    findMany: () => world.due,
    update: ({ data }: any) => ({ ...world.closure, ...data }),
  },
  consultant: {
    update: ({ data }: any) => ({ centerId: null, ...world.consultant, ...data }),
    findFirst: () => ({ name: "مستشار", commission: null, centerId: null, center: null }),
  },
  user: { findUniqueOrThrow: () => ({ phone: "966500000000" }) },
  wallet: { findUnique: ({ where }: any) => (where.userId === "u-owner" ? { credit: world.wallet } : null) },
  participant: { findMany: () => [] },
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
      if (key === "$queryRaw") return async () => [{ upcoming: world.upcoming, exists: false }];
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
  revalidateTag: (tag: string) => world.tags.push(tag),
  revalidatePath: () => undefined,
  cacheTag: () => undefined,
  cacheLife: () => undefined,
});
stubModule("@/lib/rate-limit", { rateLimit: async () => true });
stubModule("@/lib/notifications/site", { notificationSecurityOtp: async () => undefined, notificationNewFreeSession: async () => undefined });
stubModule("@/lib/api/routes/cron-auth", { isCronRequest: () => true });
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
const closuresCron = require("@/app/api/cron/consultants/closures/route");
const { saveConsultant, ownerVisibility } = require("@/handlers/conusltant/owner/profile");
const { reserveConsultant } = require("@/data/order/reserveation");
const { reserveProgram } = require("@/data/order/program");
const { reserveFreeSession } = require("@/data/freesession");

process.env.APP_SECRET = "test-app-secret";
const call = (method: "GET" | "POST") =>
  closureRoute[method](
    new Request("https://shwerni.test/api/mobile/owner/account/closure", {
      method,
      headers: { "x-app-secret": "test-app-secret" },
    }),
    { params: Promise.resolve({}) },
  );

const writes = (modelName: string, method?: string) =>
  world.calls.filter((c) => c.model === modelName && (!method || c.method === method));

const originalError = console.error;
const originalLog = console.log;
beforeEach(() => {
  world.user = { id: "u-owner", role: "OWNER" };
  world.consultant = { cid: 7, name: "مستشار", approved: "APPROVED", statusA: "PUBLISHED", status: true };
  world.closure = null;
  world.raceRow = null;
  world.upcoming = false;
  world.wallet = 0;
  world.due = [];
  world.calls = [];
  world.tags = [];
  console.error = () => undefined;
  console.log = () => undefined;
});
process.on("exit", () => {
  console.error = originalError;
  console.log = originalLog;
});

describe("GET / POST owner/account/closure", () => {
  test("GET before a request: none, with no blockers", async () => {
    const res = await call("GET");
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "none");
    assert.deepEqual(body.blockers, []);
  });

  test("GET with paid sessions ahead lists the blocker", async () => {
    world.upcoming = true;
    const body = await (await call("GET")).json();
    assert.deepEqual(body.blockers.map((b: any) => b.code), ["upcoming_sessions"]);
    assert.match(body.blockers[0].message, /لديك جلسات قادمة مدفوعة/);
  });

  test("POST with paid sessions ahead: 409 with the blockers, nothing changed", async () => {
    world.upcoming = true;
    const res = await call("POST");
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.error, "لا يمكن إغلاق الحساب الآن");
    assert.deepEqual(body.blockers.map((b: any) => b.code), ["upcoming_sessions"]);
    assert.equal(writes("consultantClosure", "create").length, 0);
    assert.equal(writes("consultant", "update").length, 0);
  });

  test("a balance in the account's wallet blocks it, with the clients' deletion message", async () => {
    world.wallet = 25;
    const check = await (await call("GET")).json();
    assert.deepEqual(check.blockers, [
      { code: "wallet_balance", message: "لديك رصيد في المحفظة. استخدمه في حجز أو تواصل مع الدعم لاسترداده قبل حذف الحساب." },
    ]);
    // the wallet read is the session user's own
    assert.deepEqual(writes("wallet", "findUnique")[0].args.where, { userId: "u-owner" });

    const res = await call("POST");
    assert.equal(res.status, 409);
    assert.deepEqual((await res.json()).blockers.map((b: any) => b.code), ["wallet_balance"]);
    assert.equal(writes("consultantClosure", "create").length, 0);
    assert.equal(writes("consultant", "update").length, 0);
  });

  test("both blockers at once", async () => {
    world.upcoming = true;
    world.wallet = 10;
    const body = await (await call("POST")).json();
    assert.deepEqual(body.blockers.map((b: any) => b.code), ["upcoming_sessions", "wallet_balance"]);
  });

  test("POST otherwise: the request kept and the profile hidden at once", async () => {
    const res = await call("POST");
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "requested");
    assert.ok(body.requestedAt);
    assert.equal(body.earningsPaidAt, null);

    assert.deepEqual(writes("consultantClosure", "create")[0].args.data, { consultantId: 7, userId: "u-owner" });
    assert.deepEqual(writes("consultant", "update")[0].args.data, {
      status: false,
      statusA: "HIDDEN",
      online_status: "OFFLINE",
    });
    assert.ok(world.tags.includes("consultant:7"));
  });

  test("POST again answers the same request", async () => {
    await call("POST");
    world.calls = [];
    const res = await call("POST");
    assert.equal(res.status, 200);
    assert.equal((await res.json()).status, "requested");
    assert.equal(writes("consultantClosure", "create").length, 0);
  });

  test("two requests at once: the one that lost answers the winner's", async () => {
    world.raceRow = { consultantId: 7, userId: "u-owner", requestedAt: new Date(), earningsPaidAt: null, closedAt: null };
    const res = await call("POST");
    assert.equal(res.status, 200);
    assert.equal((await res.json()).status, "requested");
  });

  test("GET after the request: requested, the payout mark shown", async () => {
    world.closure = { consultantId: 7, userId: "u-owner", requestedAt: new Date(), earningsPaidAt: new Date(), closedAt: null };
    const body = await (await call("GET")).json();
    assert.equal(body.status, "requested");
    assert.ok(body.earningsPaidAt);
  });

  test("a client account: 403; an owner without a consultant row: 404", async () => {
    world.user = { id: "u-client", role: "USER" };
    assert.equal((await call("POST")).status, 403);
    world.user = { id: "u-owner", role: "OWNER" };
    world.consultant = null;
    assert.equal((await call("POST")).status, 404);
  });
});

describe("once asked: no new booking, no edit, no re-publish", () => {
  const asked = () => {
    world.closure = { consultantId: 7, userId: "u-owner", requestedAt: new Date(), earningsPaidAt: null, closedAt: null };
  };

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
    handlers.consultantClosure.findUnique = () => {
      throw Object.assign(new Error("missing table"), { code: "P2021" });
    };
    try {
      const program = await reserveProgram({ cid: 7, duration: 60, time: "10:00", date: new Date() }, 100, 15);
      assert.notEqual(program?.message, "هذا المستشار غير متاح حالياً");
      assert.ok(writes("$transaction").length > 0);
    } finally {
      handlers.consultantClosure.findUnique = ({ where }: any) =>
        world.closure && world.closure.consultantId === where.consultantId ? { ...world.closure } : null;
    }
  });
});

describe("the daily closing (cron), after the admin's payout mark", () => {
  const due = () => {
    world.closure = { consultantId: 7, userId: "u-owner", requestedAt: new Date(), earningsPaidAt: new Date(), closedAt: null };
    world.due = [world.closure];
  };
  const run = async () =>
    (await closuresCron.GET(new Request("https://shwerni.test/api/cron/consultants/closures"))).json();

  test("anonymizes the personal data and keeps the financial records", async () => {
    due();
    assert.deepEqual(await run(), { closed: 1, blocked: 0, failed: 0 });

    const consultant = writes("consultant", "update")[0].args;
    assert.equal(consultant.where.cid, 7);
    assert.equal(consultant.data.name, LABEL);
    assert.equal(consultant.data.phone, LABEL);
    for (const field of ["image", "pendingImage", "cv", "edu", "cert", "info", "adminNote"]) {
      assert.equal(consultant.data[field], null, field);
    }
    assert.equal(consultant.data.nabout, "");
    assert.deepEqual(consultant.data.neducation, []);
    assert.equal(consultant.data.status, false);
    assert.equal(consultant.data.statusA, "HIDDEN");

    assert.deepEqual(writes("bankAccount", "deleteMany")[0].args.where, { consultantId: 7 });
    assert.deepEqual(writes("consultantTiming", "deleteMany")[0].args.where, { consultantId: 7 });
    assert.deepEqual(writes("package", "updateMany")[0].args.data, { isActive: false });
    assert.deepEqual(writes("freeTimings", "updateMany")[0].args.data, { status: false });

    // the user, like a client's deletion
    const user = writes("user", "update")[0].args;
    assert.equal(user.data.name, LABEL);
    assert.equal(user.data.phone, null);
    assert.ok(user.data.deletedAt instanceof Date);
    assert.equal(writes("mobileSession", "deleteMany").length, 1);
    assert.equal(writes("pushToken", "deleteMany").length, 1);

    // financial records stay: no delete of orders, payments, invoices or dues
    const financial = ["order", "payment", "invoice", "financeEntry", "refund", "wallet"];
    assert.equal(world.calls.filter((c) => financial.includes(c.model) && c.method.startsWith("delete")).length, 0);

    assert.ok(writes("consultantClosure", "update")[0].args.data.closedAt instanceof Date);
    assert.ok(world.tags.includes("consultant:7"));
  });

  test("a paid session booked meanwhile: waits for the next run", async () => {
    due();
    world.upcoming = true;
    assert.deepEqual(await run(), { closed: 0, blocked: 1, failed: 0 });
    assert.equal(writes("consultant", "update").length, 0);
    assert.equal(writes("consultantClosure", "update").length, 0);
  });

  test("a wallet balance at closing time: waits for the next run", async () => {
    due();
    world.wallet = 5;
    assert.deepEqual(await run(), { closed: 0, blocked: 1, failed: 0 });
    assert.deepEqual(writes("wallet", "findUnique")[0].args.where, { userId: "u-owner" });
    assert.equal(writes("consultant", "update").length, 0);
    assert.equal(writes("consultantClosure", "update").length, 0);
  });

  test("nothing due (no payout mark yet): nothing closed", async () => {
    world.closure = { consultantId: 7, userId: "u-owner", requestedAt: new Date(), earningsPaidAt: null, closedAt: null };
    assert.deepEqual(await run(), { closed: 0, blocked: 0, failed: 0 });
    assert.deepEqual(writes("consultantClosure", "findMany")[0].args.where, {
      closedAt: null,
      earningsPaidAt: { not: null },
    });
  });
});
