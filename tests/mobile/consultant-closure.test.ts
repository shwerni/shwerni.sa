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
  // a refund request of the account's own booking, not paid out yet
  pendingRefund: false,
  due: [] as any[],
  calls: [] as { model: string; method: string; args: any }[],
  tags: [] as string[],
  // the phone code: better auth's verification rows, the code the whatsapp sender got, the limiter
  codes: [] as any[],
  sent: [] as { phone: string; code: string }[],
  phone: "966500000000" as string | null,
  rateOk: true,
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
  user: {
    findUniqueOrThrow: () => ({ phone: "966500000000" }),
    findUnique: () => ({ phone: world.phone, name: "مستشار" }),
  },
  mobileVerification: {
    deleteMany: ({ where }: any) => {
      const before = world.codes.length;
      const ids: string[] = where.identifier.in ?? [where.identifier];
      world.codes = world.codes.filter((c) => !ids.includes(c.identifier));
      return { count: before - world.codes.length };
    },
    create: ({ data }: any) => {
      const row = { id: `v${world.codes.length + 1}`, createdAt: new Date(), ...data };
      world.codes.push(row);
      return row;
    },
    findFirst: ({ where }: any) => world.codes.filter((c) => c.identifier === where.identifier).at(-1) ?? null,
    update: ({ where, data }: any) => {
      const row = world.codes.find((c) => c.id === where.id);
      Object.assign(row, data);
      return row;
    },
  },
  wallet: { findUnique: ({ where }: any) => (where.userId === "u-owner" ? { credit: world.wallet } : null) },
  refundRequest: { findFirst: () => (world.pendingRefund ? { id: "r1" } : null) },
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
stubModule("@/lib/rate-limit", { rateLimit: async () => world.rateOk });
stubModule("@/lib/notifications/site", {
  notificationSecurityOtp: async (phone: string, _name: string, code: string) => {
    world.sent.push({ phone, code });
  },
  notificationNewFreeSession: async () => undefined,
});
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
const codeRoute = require("@/app/api/mobile/owner/account/closure/code/route");
const closuresCron = require("@/app/api/cron/consultants/closures/route");
const { saveConsultant, ownerVisibility } = require("@/handlers/conusltant/owner/profile");
const { reserveConsultant } = require("@/data/order/reserveation");
const { reserveProgram } = require("@/data/order/program");
const { reserveFreeSession } = require("@/data/freesession");

process.env.APP_SECRET = "test-app-secret";
const call = (method: "GET" | "POST", body?: unknown) =>
  closureRoute[method](
    new Request("https://shwerni.test/api/mobile/owner/account/closure", {
      method,
      headers: { "x-app-secret": "test-app-secret", "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
    { params: Promise.resolve({}) },
  );

// POST owner/account/closure/code
const sendCode = () =>
  codeRoute.POST(
    new Request("https://shwerni.test/api/mobile/owner/account/closure/code", {
      method: "POST",
      headers: { "x-app-secret": "test-app-secret" },
    }),
    { params: Promise.resolve({}) },
  );

// a code to the phone, then the request with it
const closeWithCode = async () => {
  assert.equal((await sendCode()).status, 200);
  return call("POST", { code: world.sent.at(-1)!.code });
};

// a well-formed code that was never sent
const WRONG = { code: "00000" };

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
  world.pendingRefund = false;
  world.due = [];
  world.calls = [];
  world.tags = [];
  world.codes = [];
  world.sent = [];
  world.phone = "966500000000";
  world.rateOk = true;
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
    const res = await call("POST", WRONG);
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

    const res = await call("POST", WRONG);
    assert.equal(res.status, 409);
    assert.deepEqual((await res.json()).blockers.map((b: any) => b.code), ["wallet_balance"]);
    assert.equal(writes("consultantClosure", "create").length, 0);
    assert.equal(writes("consultant", "update").length, 0);
  });

  test("both blockers at once", async () => {
    world.upcoming = true;
    world.wallet = 10;
    const body = await (await call("POST", WRONG)).json();
    assert.deepEqual(body.blockers.map((b: any) => b.code), ["upcoming_sessions", "wallet_balance"]);
  });

  test("POST with a valid code: the request kept and the profile hidden at once", async () => {
    const res = await closeWithCode();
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

  test("POST again (with a new code) answers the same request", async () => {
    await closeWithCode();
    world.calls = [];
    const res = await closeWithCode();
    assert.equal(res.status, 200);
    assert.equal((await res.json()).status, "requested");
    assert.equal(writes("consultantClosure", "create").length, 0);
  });

  test("two requests at once: the one that lost answers the winner's", async () => {
    world.raceRow = { consultantId: 7, userId: "u-owner", requestedAt: new Date(), earningsPaidAt: null, closedAt: null };
    const res = await closeWithCode();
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
    assert.equal((await call("POST", WRONG)).status, 403);
    assert.equal((await sendCode()).status, 403);
    world.user = { id: "u-owner", role: "OWNER" };
    world.consultant = null;
    assert.equal((await call("POST", WRONG)).status, 404);
    assert.equal((await sendCode()).status, 404);
    assert.equal(world.sent.length, 0);
  });
});

describe("the phone code (the clients' deletion code)", () => {
  // nothing about the closure changed: no request row, the profile untouched
  const unchanged = () => {
    assert.equal(writes("consultantClosure", "create").length, 0);
    assert.equal(writes("consultant", "update").length, 0);
    assert.equal(world.closure, null);
  };

  test("POST without a code: 400, nothing changed", async () => {
    await sendCode();
    for (const body of [undefined, {}, { code: "" }, { code: "1234" }, { code: "12a45" }, { code: 12345 }]) {
      const res = await call("POST", body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal((await res.json()).error, "رمز التحقق غير صحيح أو منتهي الصلاحية");
    }
    unchanged();
    // the sent code is still good
    assert.equal(world.codes.length, 1);
  });

  test("POST with a wrong code: 400, nothing changed; the right one still works", async () => {
    await sendCode();
    const res = await call("POST", WRONG);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, "رمز التحقق غير صحيح أو منتهي الصلاحية");
    unchanged();

    const ok = await call("POST", { code: world.sent[0].code });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).status, "requested");
  });

  test("POST with a wrong code and no code sent at all: 400", async () => {
    assert.equal((await call("POST", WRONG)).status, 400);
    unchanged();
  });

  test("POST with a valid code: 200, and the code is used up", async () => {
    const res = await closeWithCode();
    assert.equal(res.status, 200);
    assert.equal(world.codes.length, 0);
    world.closure = null;
    assert.equal((await call("POST", { code: world.sent[0].code })).status, 400);
  });

  test("an expired code: 400", async () => {
    await sendCode();
    world.codes[0].expiresAt = new Date(Date.now() - 1000);
    assert.equal((await call("POST", { code: world.sent[0].code })).status, 400);
    unchanged();
  });

  test("5 wrong tries end the code (the clients' limit)", async () => {
    await sendCode();
    for (let i = 0; i < 5; i++) assert.equal((await call("POST", WRONG)).status, 400);
    assert.equal((await call("POST", { code: world.sent[0].code })).status, 400);
    unchanged();
  });

  test("a blocked try keeps the code (blockers first, as for clients)", async () => {
    await sendCode();
    world.upcoming = true;
    assert.equal((await call("POST", { code: world.sent[0].code })).status, 409);
    world.upcoming = false;
    assert.equal((await call("POST", { code: world.sent[0].code })).status, 200);
  });

  test("POST closure/code: to the account's own phone, masked, 5 minutes", async () => {
    const res = await sendCode();
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { sentTo: "•••• 0000", expiresIn: 300 });
    assert.equal(world.sent[0].phone, "966500000000");
    assert.match(world.sent[0].code, /^\d{5}$/);
    // the clients' deletion code row
    assert.equal(world.codes[0].identifier, "account-delete:u-owner");
  });

  test("POST closure/code: 409 with the blockers (no code sent), 429 over the limit, 400 without a phone", async () => {
    world.wallet = 3;
    const blocked = await sendCode();
    assert.equal(blocked.status, 409);
    assert.deepEqual((await blocked.json()).blockers.map((b: any) => b.code), ["wallet_balance"]);
    assert.equal(world.sent.length, 0);
    world.wallet = 0;

    world.rateOk = false;
    const limited = await sendCode();
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error, "عدد كبير من المحاولات، حاول لاحقاً");
    world.rateOk = true;

    world.phone = null;
    const noPhone = await sendCode();
    assert.equal(noPhone.status, 400);
    assert.equal((await noPhone.json()).error, "لا يوجد رقم جوال لهذا الحساب، تواصل مع الدعم");
    assert.equal(world.sent.length, 0);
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
    // his own date times go with the weekly ones (only his)
    assert.deepEqual(writes("consultantDayOverride", "deleteMany")[0].args.where, { consultantId: 7 });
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

  test("a pending refund of the account's own booking: waits for the next run", async () => {
    due();
    world.pendingRefund = true;
    assert.deepEqual(await run(), { closed: 0, blocked: 1, failed: 0 });
    assert.equal(writes("consultant", "update").length, 0);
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
