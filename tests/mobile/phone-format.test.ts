/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// website backlog #27: the phone-change route stores the format sign-in looks up (a saudi mobile as
// 9665XXXXXXXX, other countries as sent), and the one-off fix plan for rows stored as 05…. the real
// normalizer, route and plan; the database and the mobile session are recorders
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const world = {
  current: "966500000001" as string | null,
  writes: [] as any[],
  unique: false,
  cooldown: false,
};

const db: any = {
  user: {
    findUnique: async ({ select }: any) =>
      select.phoneChangedAt ? { phoneChangedAt: new Date() } : { phone: world.current },
    updateMany: async ({ data }: any) => {
      if (world.unique) throw Object.assign(new Error("unique"), { code: "P2002" });
      if (world.cooldown) return { count: 0 };
      world.writes.push(data);
      return { count: 1 };
    },
  },
};
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/lib/auth/require-mobile-user", { requireMobileUser: async () => ({ id: "user-1" }) });

const { toSaudiMobile, toAccountPhone } = require("@/utils/phone");
const route = require("@/app/api/mobile/account/profile/phone/route");
const { planPhoneFixes, targetPhones } = require("@/scripts/fix-phone-format-plan");

process.env.APP_SECRET = "test-app-secret";
const post = (phone: unknown) =>
  route.POST(
    new Request("https://shwerni.test/api/mobile/account/profile/phone", {
      method: "POST",
      body: JSON.stringify({ phone }),
      headers: { "content-type": "application/json", "x-app-secret": "test-app-secret", "x-session-token": "t" },
    }) as any,
    { params: Promise.resolve({}) },
  );

const originalError = console.error;
beforeEach(() => {
  world.current = "966500000001";
  world.writes = [];
  world.unique = false;
  world.cooldown = false;
  console.error = () => undefined;
});
process.on("exit", () => {
  console.error = originalError;
});

describe("toSaudiMobile (the app's rule)", () => {
  test("every saudi form becomes 9665XXXXXXXX", () => {
    for (const raw of ["0551234567", "551234567", "966551234567", "+966551234567", "00966551234567", "+966 0551234567", "055 123 4567", "055-123-4567", "(055) 123.4567", "٠٥٥١٢٣٤٥٦٧", "\u200e0551234567"]) {
      assert.equal(toSaudiMobile(raw), "966551234567", raw);
    }
  });

  test("not a saudi mobile: null", () => {
    for (const raw of ["0112345678", "05512345", "05512345678", "966112345678", "971501234567", "abc", ""]) {
      assert.equal(toSaudiMobile(raw), null, raw);
    }
  });
});

describe("toAccountPhone", () => {
  test("saudi normalized; other countries kept as the app sends them (digits only)", () => {
    assert.equal(toAccountPhone("0551234567"), "966551234567");
    assert.equal(toAccountPhone("971501234567"), "971501234567");
    assert.equal(toAccountPhone("+20 101 420 3964"), "201014203964");
    assert.equal(toAccountPhone("0096550123456"), "96550123456");
  });

  test("refused: a local number that isn't a saudi mobile, a saudi non-mobile, too short or long, letters", () => {
    for (const raw of ["0112345678", "966112345678", "1234567", "1234567890123456", "05x1234567", "phone"]) {
      assert.equal(toAccountPhone(raw), null, raw);
    }
  });
});

describe("POST /account/profile/phone", () => {
  test("a saudi number typed as 05… is stored as sign-in looks it up", async () => {
    const res = await post("0551234567");
    assert.equal(res.status, 200);
    assert.equal(world.writes[0].phone, "966551234567");
    assert.equal(world.writes[0].phoneVerified, null);
    assert.equal(world.writes[0].mobilePhoneVerified, false);
  });

  test("+966 and arabic-indic digits too", async () => {
    await post("+966 55 123 4567");
    await post("٠٥٥١٢٣٤٥٦٨");
    assert.deepEqual(world.writes.map((w) => w.phone), ["966551234567", "966551234568"]);
  });

  test("another country's number is kept as sent (digits only)", async () => {
    const res = await post("971501234567");
    assert.equal(res.status, 200);
    assert.equal(world.writes[0].phone, "971501234567");
  });

  test("400 for an invalid number, nothing written", async () => {
    for (const phone of ["0112345678", "12345", "abc", 551234567]) {
      assert.equal((await post(phone)).status, 400, String(phone));
    }
    assert.deepEqual(world.writes, []);
  });

  test("the same number is refused, also when the current one is still stored as 05…", async () => {
    world.current = "0551234567";
    const res = await post("+966551234567");
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "الرقم الجديد مطابق للرقم الحالي" });
  });

  test("a number of another account → 409; the cooldown → 429", async () => {
    world.unique = true;
    assert.equal((await post("0551234567")).status, 409);
    world.unique = false;
    world.cooldown = true;
    assert.equal((await post("0551234567")).status, 429);
  });
});

describe("the one-off fix plan (scripts/fix-phone-format.ts)", () => {
  test("05… rows get 9665…; a number already held by another account is a conflict; others skipped", () => {
    const rows = [
      { id: "a", phone: "0551234567" },
      { id: "b", phone: "0551234568" },
      { id: "c", phone: "05512" },
      { id: "d", phone: "0551234569" },
    ];
    assert.deepEqual(targetPhones(rows), ["966551234567", "966551234568", "966551234569"]);

    const plan = planPhoneFixes(rows, [
      { id: "other", phone: "966551234568" },
      // the account's own row can't conflict with itself
      { id: "d", phone: "966551234569" },
    ]);
    assert.deepEqual(plan.fixes, [
      { id: "a", from: "0551234567", to: "966551234567" },
      { id: "d", from: "0551234569", to: "966551234569" },
    ]);
    assert.deepEqual(plan.conflicts, [{ id: "b", from: "0551234568", to: "966551234568", ownerId: "other" }]);
    assert.deepEqual(plan.skipped, [{ id: "c", phone: "05512" }]);
  });

  test("nothing to do: an empty plan", () => {
    assert.deepEqual(planPhoneFixes([], []), { fixes: [], conflicts: [], skipped: [] });
  });
});
