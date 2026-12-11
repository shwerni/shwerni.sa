/* eslint-disable @typescript-eslint/no-require-imports */
// the generic form error ("بيانات النموذج غير صالحة") is now traceable: the real reserveConsultant and
// reserveInstant log the step and the refused field names, never a value. the database and every
// side effect are stand-ins that fail the test if touched (a refused form must stop before them)
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const touched: string[] = [];
const trap = (name: string) =>
  new Proxy({}, {
    get: (_t, k) => {
      if (k === "__esModule") return false;
      if (k === "then") return undefined;
      return () => {
        touched.push(`${name}.${String(k)}`);
        throw new Error(`${name}.${String(k)} touched`);
      };
    },
  });
const dbTrap = new Proxy({}, { get: (_t, k) => (k === "then" ? undefined : trap(`db.${String(k)}`)) });
stubModule("@/lib/database/db", { __esModule: true, default: dbTrap, prismaAll: dbTrap });
for (const m of [
  "@/data/wallet", "@/data/meeting-log", "@/handlers/admin/order/payment", "@/lib/api/telegram/telegram",
  "@/data/instant-payment", "@/data/booking/lock", "@/lib/booking/free-slot-where", "@/lib/api/realtime/internal",
  "@/data/online-busy",
])
  stubModule(m, trap(m));

const { reserveConsultant } = require("@/data/order/reserveation");
const { reserveInstant } = require("@/data/online");

const GENERIC = "بيانات النموذج غير صالحة، برجاء مراجعتها والمحاولة مرة أخرى";
const FINANCE = { tax: 15, commission: 60, payments: ["visaMoyasar"], couponEnabled: true };
const NAME = "عميل تجربة";
const PHONE = "966512345678";

// the forms as the website's onSubmit sent them before the fix: hasCoupon on, the unapplied code dropped
const consultantForm = {
  order: "consultant", user: "user-1", cid: 7, consultant: "مستشار", collaboration: null, unavailable: [],
  cost: { 30: 150 }, scale: null, times: {}, finance: FINANCE, type: "SCHEDULED", sessionType: "ONCE",
  sessions: 1, package: null, date: new Date("2026-12-20T00:00:00Z"), time: "10:00", duration: "30",
  name: NAME, phone: PHONE, notes: "", hasBeneficiary: false, method: "visaMoyasar", acceptTerms: true,
  hasCoupon: true, couponCode: undefined,
};
const instantForm = {
  order: "instant", user: "user-1", cid: 7, cost: 150, date: new Date("2026-12-20T00:00:00Z"), duration: 30,
  consultant: "مستشار", time: "10:00", finance: FINANCE, name: NAME, phone: PHONE, notes: "",
  method: "visaMoyasar", acceptTerms: true, hasCoupon: true, couponCode: undefined,
};

let logged: string[] = [];
const realWarn = console.warn;
beforeEach(() => {
  logged = [];
  touched.length = 0;
  console.warn = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
});
process.on("exit", () => (console.warn = realWarn));

describe("a refused booking form logs its step and fields, never values", () => {
  test("reserveConsultant", async () => {
    const out = await reserveConsultant(consultantForm, 150, 15, 60);
    assert.deepEqual(out, { state: false, code: "invalid", message: GENERIC });
    assert.deepEqual(logged, ["[pay] invalid form at reserve_consultant: couponCode:custom"]);
    assert.deepEqual(touched, [], "stopped before the database");
  });

  test("reserveInstant", async () => {
    const out = await reserveInstant(instantForm, 150, 15, 60);
    assert.equal(out.message, GENERIC);
    assert.deepEqual(logged, ["[pay] invalid form at reserve_instant: couponCode:custom"]);
    assert.deepEqual(touched, []);
  });

  test("several bad fields: every field name, and none of the values", async () => {
    await reserveConsultant({ ...consultantForm, phone: "12", name: "x", hasCoupon: false, couponCode: "SECRET" }, 150, 15, 60);
    assert.equal(logged.length, 1);
    assert.match(logged[0], /^\[pay\] invalid form at reserve_consultant: /);
    assert.match(logged[0], /name:too_small/);
    assert.match(logged[0], /phone:too_small/);
    const fields = logged[0].replace("[pay] invalid form at reserve_consultant: ", "");
    for (const value of ["SECRET", NAME, PHONE, "user-1"]) assert.equal(fields.includes(value), false, value);
    assert.equal(/\b12\b/.test(fields), false, "the bad phone itself");
  });
});
