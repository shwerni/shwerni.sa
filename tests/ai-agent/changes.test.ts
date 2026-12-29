/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: the consultant's changes. a propose tool only saves a pending change of the
// session's own consultant (never a cid from the model) after the dashboard's own rules; the
// card's confirm applies it once (his own, pending, unexpired, claimed), refuses it when anything
// changed since the card or the daily limit is used up, runs the dashboard's saves with the
// session's cid and logs what changed. approved consultants only. everything runs on an in-memory
// source: the database is never reached
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// the database must never be reached from here
const trap = new Proxy({}, { get: (_t, k) => (k === "__esModule" ? false : () => { throw new Error(`db.${String(k)}`); }) });
stubModule("@/lib/database/db", { __esModule: true, default: trap, prismaAll: trap });

const {
  answerAgentChange,
  cancelAgentChange,
  changeUsageResult,
  confirmAgentChange,
  couponRequest,
  couponRuleError,
  dateTimingsRequest,
  discountRequest,
  pricesRequest,
  proposeAgentChange,
  stableJson,
  timingsRequest,
} = require("@/lib/ai-agent/changes");
const { createConsultantTools } = require("@/lib/ai-agent/consultant-tools");
const { typedChange } = require("@/lib/ai-agent/change-turn");
const { defaultPricingSettings } = require("@/constants/pricing");
const { CHANGE_CARD, CHANGE_ERRORS } = require("@/constants/ai-agent/consultant");
const { endpointOutcome } = require("@/lib/ai-agent/usage-log");
const { CHANGE_USAGE_LIMITS } = require("@/lib/ai-agent/change-turn");
const { timeZone } = require("@/utils/date");
const { addDays, format, parseISO } = require("date-fns");

const ME = "user-me";
const MY_CID = 7;
const OTHER_CID = 8;
const CONSULTANT = { mode: "consultant", userId: ME, name: null, phone: null, guestKey: null, ip: "1.2.3.4", cid: MY_CID };

const today = () => timeZone().date as string;
const dayPlus = (n: number) => format(addDays(parseISO(today()), n), "yyyy-MM-dd");
// the weekday of a day (the source's weekday order: SUNDAY first)
const WEEKDAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
// the next sunday after today (1 to 7 days ahead)
const nextSunday = () => {
  let i = 1;
  while (weekdayOf(dayPlus(i)) !== "SUNDAY") i++;
  return dayPlus(i);
};

// ---------------------------------------------------------------------------------------------
// the in-memory source (reset before each test)
// ---------------------------------------------------------------------------------------------
let world: any;

function reset() {
  world = {
    approved: true,
    // the change log's count of the last 24 hours; an Error: the count fails
    applied: 0 as number | Error,
    // the count's calls, and how many of the next ones fail before it answers
    appliedCalls: 0,
    appliedFailures: 0,
    rows: new Map<string, any>(),
    nextId: 1,
    claimOk: true,
    times: { [MY_CID]: { SUNDAY: ["17:00", "18:00"] } } as Record<number, Record<string, string[]>>,
    sessions: [] as { cid: number; date: string; time: string }[],
    // unpaid bookings still holding a time
    held: [] as { cid: number; date: string; time: string }[],
    // one date's own times, by "cid|date"
    own: new Map<string, string[]>(),
    coupons: [
      { cid: MY_CID, code: "MINE20", discount: 20, limits: 1, startsAt: "2026-12-01", expiresAt: null, isPublic: true },
      { cid: OTHER_CID, code: "HIS030", discount: 30, limits: null, startsAt: "2026-12-01", expiresAt: null, isPublic: true },
    ],
    prices: {
      [MY_CID]: {
        cost30: 150,
        cost45: 200,
        cost60: 250,
        costs: null,
        durations: [30, 45, 60],
        packages: [] as { count: number; cost: number; isActive: boolean; updatedAt: Date }[],
      },
    } as Record<number, any>,
    discounts: [] as any[],
    // what ran
    saved: [] as any[],
    finished: [] as any[],
    writes: [] as any[],
    failWrite: null as string | null,
    reads: [] as { what: string; cid: number }[],
  };
}

const source = {
  approved: async (userId: string, cid: number) => world.approved && userId === ME && cid === MY_CID,
  appliedSince: async () => {
    world.appliedCalls += 1;
    if (world.appliedFailures > 0) {
      world.appliedFailures -= 1;
      throw new Error("connection refused");
    }
    if (world.applied instanceof Error) throw world.applied;
    return world.applied;
  },
  save: async (data: any) => {
    const id = `chg${world.nextId++}`;
    world.saved.push(data);
    world.rows.set(id, { id, ...data, state: "PENDING" });
    return { id };
  },
  load: async (id: string, cid: number, userId: string) => {
    const row = world.rows.get(id);
    return row && row.cid === cid && row.userId === userId ? row : null;
  },
  claim: async (id: string) => {
    const row = world.rows.get(id);
    if (!world.claimOk || !row || row.state !== "PENDING") return false;
    row.state = "APPLYING";
    return true;
  },
  finish: async (id: string, end: any) => {
    world.finished.push({ id, ...end });
    world.rows.get(id).state = end.applied ? "APPLIED" : end.cancelled ? "CANCELLED" : "FAILED";
  },
  weekdayTimes: async (cid: number, day: string) => {
    world.reads.push({ what: "times", cid });
    return [...(world.times[cid]?.[day] ?? [])].sort();
  },
  paidSessionsAt: async (cid: number, times: string[], from: string) =>
    world.sessions.filter((s: any) => s.cid === cid && times.includes(s.time) && s.date >= from),
  heldSessionsAt: async (cid: number, date: string, times: string[]) =>
    world.held.filter((s: any) => s.cid === cid && s.date === date && times.includes(s.time)),
  dayOverride: async (cid: number, date: string) => {
    world.reads.push({ what: "own", cid });
    const own = world.own.get(`${cid}|${date}`);
    return own ? [...own].sort() : null;
  },
  ownTimesDates: async (cid: number, day: string, from: string) => {
    world.reads.push({ what: "ownDates", cid });
    return [...world.own.keys()]
      .map((k: string) => k.split("|"))
      .filter(([c, date]: string[]) => Number(c) === cid && date >= from && weekdayOf(date) === day)
      .map(([, date]: string[]) => date)
      .sort();
  },
  setDayTimes: async (cid: number, date: string, times: string[]) => {
    world.writes.push({ what: "dayTimes", cid, date, times });
    if (world.failWrite === "dayTimes") return false;
    world.own.set(`${cid}|${date}`, times);
    return true;
  },
  clearDayTimes: async (cid: number, date: string) => {
    world.writes.push({ what: "clearDay", cid, date });
    world.own.delete(`${cid}|${date}`);
    return true;
  },
  coupon: async (cid: number, code: string) => {
    world.reads.push({ what: "coupon", cid });
    const c = world.coupons.find((x: any) => x.cid === cid && x.code === code);
    if (!c) return null;
    return { code: c.code, discount: c.discount, limits: c.limits, startsAt: c.startsAt, expiresAt: c.expiresAt, isPublic: c.isPublic };
  },
  codeTaken: async (code: string) => world.coupons.some((x: any) => x.code === code),
  prices: async (cid: number) => {
    world.reads.push({ what: "prices", cid });
    return { row: world.prices[cid] ?? null, settings: defaultPricingSettings() };
  },
  discounts: async (cid: number) => {
    world.reads.push({ what: "discounts", cid });
    return world.discounts;
  },
  setWeekdayTimes: async (userId: string, cid: number, day: string, times: string[]) => {
    world.writes.push({ what: "times", userId, cid, day, times });
    if (world.failWrite === "times") return false;
    world.times[cid] = { ...(world.times[cid] ?? {}), [day]: times };
    return true;
  },
  createCoupon: async (cid: number, c: any) => {
    world.writes.push({ what: "coupon", cid, ...c });
    world.coupons.push({ cid, code: c.code, discount: c.discount, limits: c.uses || null, startsAt: c.startsAt, expiresAt: c.endsAt, isPublic: c.isPublic });
    return true;
  },
  deleteCoupon: async (code: string) => {
    world.writes.push({ what: "delete", code });
    world.coupons = world.coupons.filter((x: any) => x.code !== code);
    return true;
  },
  setBaseCosts: async (cid: number, costs: Record<string, number>) => {
    world.writes.push({ what: "costs", cid, costs });
    Object.assign(world.prices[cid], { cost30: costs["30"], cost45: costs["45"], cost60: costs["60"] });
    return { success: true };
  },
  upsertPackage: async (cid: number, count: number, cost: number, isActive: boolean) => {
    world.writes.push({ what: "package", cid, count, cost, isActive });
    if (world.failWrite === "package") return { success: false };
    const row = world.prices[cid];
    const existing = row.packages.find((p: any) => p.count === count);
    if (existing) Object.assign(existing, { cost, isActive, updatedAt: new Date() });
    else row.packages.push({ count, cost, isActive, updatedAt: new Date() });
    return { success: true };
  },
  setDiscount: async (cid: number, did: number, join: boolean) => {
    world.writes.push({ what: "discount", cid, did, join });
    const d = world.discounts.find((x: any) => x.did === did);
    if (d) d.joined = join;
    return true;
  },
};

const ctx = { source, cid: MY_CID, userId: ME };
const propose = (request: any) => proposeAgentChange(request, ctx);
const confirm = (changeId: string, client: any = CONSULTANT) => confirmAgentChange({ changeId }, client, source);

// an applied change, with its one new-state line ending in `tail`
function assertApplied(result: any, tail: string) {
  assert.equal(result.ok, true);
  assert.equal(result.now.length, 1);
  assert.ok(result.now[0].endsWith(tail), result.now[0]);
}

beforeEach(reset);

// ---------------------------------------------------------------------------------------------
// timings
// ---------------------------------------------------------------------------------------------
describe("proposeWeekdayTimings", () => {
  test("a card of his own weekday: before, after, every week; saved pending for his cid only", async () => {
    const out = await propose(timingsRequest({ weekday: "SUNDAY", add: ["19:00"], remove: ["17:00"] }));
    assert.equal(out.note, null);
    assert.equal(out.change.kind, "WEEKDAY_TIMINGS");
    assert.equal(out.change.subtitle, "يتغيّر كل الأحد");
    assert.deepEqual(world.saved[0].before, { weekday: "SUNDAY", times: ["17:00", "18:00"] });
    assert.deepEqual(world.saved[0].after, { weekday: "SUNDAY", times: ["18:00", "19:00"] });
    assert.equal(world.saved[0].cid, MY_CID);
    assert.equal(world.saved[0].userId, ME);
    assert.equal(world.saved[0].state, undefined);
    assert.ok(world.saved[0].expiresAt.getTime() - Date.now() <= 10 * 60_000);
    // nothing written
    assert.equal(world.writes.length, 0);
    assert.ok(world.reads.every((r: any) => r.cid === MY_CID));
  });

  test("a weekday and times are needed (one date is proposeDateTimings)", () => {
    assert.equal(timingsRequest({ add: ["10:00"] }).note, "invalid");
    assert.equal(timingsRequest({ weekday: "SUNDAY" }).note, "invalid");
  });

  test("dates of that weekday with their own times: the card says they stay, and their bookings aren't warned", async () => {
    const sunday = nextSunday();
    const later = format(addDays(parseISO(sunday), 7), "yyyy-MM-dd");
    world.own.set(`${MY_CID}|${sunday}`, ["09:00"]);
    world.sessions = [
      // on the date with its own times: the weekly change doesn't reach it
      { cid: MY_CID, date: sunday, time: "17:00" },
      { cid: MY_CID, date: later, time: "17:00" },
    ];
    const out = await propose(timingsRequest({ weekday: "SUNDAY", remove: ["17:00"] }));
    assert.equal(out.change.warnings.length, 2);
    assert.ok(out.change.warnings[0].includes("مواقيت خاصة"));
    assert.ok(out.change.warnings[1].includes("محجوزة وتبقى قائمة"));
    // the weekly save only: the date's own times are untouched
    await confirm(out.change.changeId);
    assert.deepEqual(world.writes.map((w: any) => w.what), ["times"]);
    assert.deepEqual(world.own.get(`${MY_CID}|${sunday}`), ["09:00"]);
  });

  test("a removed time with a paid session ahead on that weekday: the booking stays, the card says so", async () => {
    // the next sunday
    let sunday = dayPlus(1);
    for (let i = 1; weekdayOf(sunday) !== "SUNDAY"; i++) sunday = dayPlus(i);
    world.sessions = [
      { cid: MY_CID, date: sunday, time: "17:00" },
      // another weekday at the same time, and another consultant: no warning
      { cid: MY_CID, date: format(addDays(parseISO(sunday), 1), "yyyy-MM-dd"), time: "17:00" },
      { cid: OTHER_CID, date: sunday, time: "17:00" },
    ];
    const out = await propose(timingsRequest({ weekday: "SUNDAY", remove: ["17:00"] }));
    assert.equal(out.change.warnings.length, 1);
    assert.ok(out.change.warnings[0].includes("محجوزة وتبقى قائمة"));
  });

  test("the dashboard's rules: half-hour times only, not added and removed at once, a real change", async () => {
    assert.equal((await propose(timingsRequest({ weekday: "SUNDAY", add: ["17:15"] }))).note, "invalid");
    assert.equal((await propose(timingsRequest({ weekday: "SUNDAY", add: ["19:00"], remove: ["19:00"] }))).note, "invalid");
    assert.equal((await propose(timingsRequest({ weekday: "SUNDAY", add: ["17:00"] }))).note, "unchanged");
    assert.equal(world.saved.length, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// one date's times
// ---------------------------------------------------------------------------------------------
describe("proposeDateTimings", () => {
  const key = (date: string) => `${MY_CID}|${date}`;

  test("a card for one date of his: from its weekly times to the date's own list; saved pending, nothing written", async () => {
    const sunday = nextSunday();
    const out = await propose(dateTimingsRequest({ date: sunday, add: ["20:00"], remove: ["17:00"] }));
    assert.equal(out.note, null);
    assert.equal(out.change.kind, "DATE_TIMINGS");
    assert.equal(out.change.subtitle, CHANGE_CARD.oneDay);
    assert.ok(out.change.title.includes(sunday));
    assert.deepEqual(world.saved[0].before, { date: sunday, own: null, weekly: ["17:00", "18:00"], booked: [], held: [] });
    assert.deepEqual(world.saved[0].after, { date: sunday, own: ["18:00", "20:00"] });
    assert.equal(world.saved[0].cid, MY_CID);
    assert.equal(world.writes.length, 0);
    assert.ok(world.reads.every((r: any) => r.cid === MY_CID));
  });

  test("the date's own list is where a change starts; the same list is unchanged", async () => {
    const sunday = nextSunday();
    assert.equal((await propose(dateTimingsRequest({ date: sunday, add: ["17:00"] }))).note, "unchanged");
    world.own.set(key(sunday), ["09:00"]);
    await propose(dateTimingsRequest({ date: sunday, add: ["10:00"] }));
    assert.deepEqual(world.saved[0].after, { date: sunday, own: ["09:00", "10:00"] });
    assert.equal((await propose(dateTimingsRequest({ date: sunday, add: ["09:00"] }))).note, "unchanged");
    // another consultant's own times of that date are never read
    world.own.set(`${OTHER_CID}|${sunday}`, ["11:00"]);
    await propose(dateTimingsRequest({ date: sunday, remove: ["09:00"] }));
    assert.deepEqual(world.saved[1].after, { date: sunday, own: [] });
    assert.ok(world.reads.every((r: any) => r.cid === MY_CID));
  });

  test("today up to 30 days, a real day, half-hour times, no passed time today: refused, nothing saved", async () => {
    for (const date of [dayPlus(-1), dayPlus(31), "2026-02-30"])
      assert.equal((await propose(dateTimingsRequest({ date, add: ["10:00"] }))).note, "invalid", date);
    const sunday = nextSunday();
    assert.equal((await propose(dateTimingsRequest({ date: sunday, add: ["17:15"] }))).note, "invalid");
    assert.equal((await propose(dateTimingsRequest({ date: sunday, add: ["19:00"], remove: ["19:00"] }))).note, "invalid");
    assert.equal((await propose(dateTimingsRequest({ date: today(), add: ["00:00"] }))).note, "invalid");
    // closeDay and reset are alone
    assert.equal(dateTimingsRequest({ date: sunday }).note, "invalid");
    assert.equal(dateTimingsRequest({ date: sunday, closeDay: true, reset: true }).note, "invalid");
    assert.equal(dateTimingsRequest({ date: sunday, closeDay: true, add: ["10:00"] }).note, "invalid");
    assert.equal(world.saved.length, 0);
  });

  test("closeDay: no times that date; reset: back to the weekly times (with none of its own: unchanged)", async () => {
    const sunday = nextSunday();
    const closed = await propose(dateTimingsRequest({ date: sunday, closeDay: true }));
    assert.deepEqual(world.saved[0].after, { date: sunday, own: [] });
    assertApplied(await confirm(closed.change.changeId), `الآن: ${CHANGE_CARD.none}`);
    assert.deepEqual(world.writes, [{ what: "dayTimes", cid: MY_CID, date: sunday, times: [] }]);

    const other = dayPlus(9);
    assert.equal((await propose(dateTimingsRequest({ date: other, reset: true }))).note, "unchanged");
    const reset = await propose(dateTimingsRequest({ date: sunday, reset: true }));
    assert.equal(reset.change.subtitle, CHANGE_CARD.backToWeekly);
    assert.deepEqual(world.saved[1].after, { date: sunday, own: null });
    assertApplied(await confirm(reset.change.changeId), "الآن: 05:00 مساءً، 06:00 مساءً");
    assert.deepEqual(world.writes[1], { what: "clearDay", cid: MY_CID, date: sunday });
    assert.equal(world.own.has(key(sunday)), false);
  });

  test("a removed time with a paid session or an unpaid booking that date: kept, the card warns; other dates don't", async () => {
    const sunday = nextSunday();
    world.sessions = [
      { cid: MY_CID, date: sunday, time: "18:00" },
      { cid: MY_CID, date: format(addDays(parseISO(sunday), 7), "yyyy-MM-dd"), time: "17:00" },
      { cid: OTHER_CID, date: sunday, time: "17:00" },
    ];
    world.held = [
      { cid: MY_CID, date: sunday, time: "17:00" },
      { cid: OTHER_CID, date: sunday, time: "18:00" },
    ];
    const out = await propose(dateTimingsRequest({ date: sunday, closeDay: true }));
    assert.equal(out.change.warnings.length, 2);
    assert.ok(out.change.warnings[0].includes("محجوزة وتبقى قائمة"));
    assert.ok(out.change.warnings[1].includes("بانتظار الدفع"));
    assert.deepEqual(world.saved[0].before.booked, ["18:00"]);
    assert.deepEqual(world.saved[0].before.held, ["17:00"]);
  });

  test("confirm: his date's save with the session's cid, logged, once; a booking since the card: changed", async () => {
    const sunday = nextSunday();
    const out = await propose(dateTimingsRequest({ date: sunday, remove: ["17:00"] }));
    assertApplied(await confirm(out.change.changeId), "الآن: 06:00 مساءً");
    assert.deepEqual(world.writes, [{ what: "dayTimes", cid: MY_CID, date: sunday, times: ["18:00"] }]);
    assert.deepEqual(world.finished[0].log, {
      cid: MY_CID,
      userId: ME,
      kind: "DATE_TIMINGS",
      before: { date: sunday, own: null, weekly: ["17:00", "18:00"], booked: [], held: [] },
      after: { date: sunday, own: ["18:00"] },
    });
    assert.equal((await confirm(out.change.changeId)).reason, "not_found");

    // an unpaid booking of the removed time arrives before «تأكيد»
    const next = await propose(dateTimingsRequest({ date: sunday, remove: ["18:00"] }));
    world.held = [{ cid: MY_CID, date: sunday, time: "18:00" }];
    assert.equal((await confirm(next.change.changeId)).reason, "changed");
    // a save that fails
    const failing = await propose(dateTimingsRequest({ date: sunday, add: ["21:00"] }));
    world.failWrite = "dayTimes";
    assert.equal((await confirm(failing.change.changeId)).reason, "failed");
    assert.equal(world.writes.filter((w: any) => w.what === "dayTimes" && w.times.includes("21:00")).length, 1);
    assert.deepEqual(world.own.get(key(sunday)), ["18:00"]);
  });

  test("the tool: his session only, a card per call", async () => {
    const consultantSource = { slots: async () => [], day: async () => [], order: async () => null };
    const tools = createConsultantTools(CONSULTANT, consultantSource, source);
    const out = await tools.proposeDateTimings.execute({ date: nextSunday(), closeDay: true }, { toolCallId: "t", messages: [] });
    assert.equal(out.change.kind, "DATE_TIMINGS");
    assert.equal("oneDate" in out, false);
    const other = createConsultantTools({ ...CONSULTANT, mode: "client" }, consultantSource, source);
    assert.equal(
      (await other.proposeDateTimings.execute({ date: nextSunday(), closeDay: true }, { toolCallId: "t", messages: [] })).note,
      "not_found",
    );
    assert.equal(world.saved.length, 1);
  });
});

// ---------------------------------------------------------------------------------------------
// coupons
// ---------------------------------------------------------------------------------------------
describe("proposeCoupon", () => {
  const create = (over: any = {}) =>
    couponRequest({ action: "create", code: "new25x", discount: 25, uses: 0, endsAt: null, ...over }, today());

  test("create: the form's rules on the server, a limit of 0 is unlimited, no end date is null", async () => {
    const out = await propose(create());
    assert.equal(out.note, null);
    assert.equal(world.saved[0].payload.code, "NEW25X");
    assert.equal(world.saved[0].payload.uses, 0);
    assert.equal(world.saved[0].payload.endsAt, null);
    assert.equal(world.saved[0].payload.startsAt, today());
    assert.ok(out.change.lines.some((l: any) => l.after === "بدون حدود"));
    assert.ok(out.change.lines.some((l: any) => l.after === "بدون تاريخ انتهاء"));
  });

  test("create: refused by the rules, a taken code, or missing values (nothing saved)", async () => {
    const base = { code: "AB12CD", discount: 20, uses: 1, startsAt: "2027-01-01", endsAt: "2027-01-10", isPublic: true };
    assert.equal(couponRuleError(base), null);
    for (const bad of [
      { discount: 51 },
      { discount: 0 },
      { uses: -1 },
      { uses: 1.5 },
      { code: "AB12C" },
      { code: "AB-12C" },
      { endsAt: "2027-01-01" },
      { endsAt: "2026-12-31" },
      { startsAt: "2027-02-30" },
    ])
      assert.ok(couponRuleError({ ...base, ...bad }), JSON.stringify(bad));

    assert.equal((await propose(create({ discount: 60 }))).note, "invalid");
    assert.equal((await propose(create({ code: "mine20" }))).note, "taken");
    assert.equal((await propose(couponRequest({ action: "create", code: "AB12CD", discount: 20 }, today()))).note, "invalid");
    assert.equal(world.saved.length, 0);
  });

  test("delete: his own coupon only; another consultant's reads like a missing one", async () => {
    assert.equal((await propose(couponRequest({ action: "delete", code: "his030" }, today()))).note, "not_found");
    assert.equal((await propose(couponRequest({ action: "delete", code: "NOPE00" }, today()))).note, "not_found");
    const out = await propose(couponRequest({ action: "delete", code: "mine20" }, today()));
    assert.equal(out.change.kind, "COUPON_DELETE");
    assert.equal(world.saved.length, 1);
    assert.ok(world.reads.every((r: any) => r.cid === MY_CID));
  });
});

// ---------------------------------------------------------------------------------------------
// prices and packages
// ---------------------------------------------------------------------------------------------
describe("proposePrices", () => {
  test("a price within the minimum: every field kept, only the asked one changed", async () => {
    const out = await propose(pricesRequest({ prices: [{ minutes: 60, price: 300 }] }));
    assert.equal(out.note, null);
    assert.deepEqual(world.saved[0].after.costs, { "30": 150, "45": 200, "60": 300 });
    assert.equal(out.change.lines.length, 1);
  });

  test("the platform's minimums and his lengths", async () => {
    const low = await propose(pricesRequest({ prices: [{ minutes: 30, price: 50 }] }));
    assert.equal(low.note, "invalid");
    assert.ok(low.message.includes("دقيقة"));
    assert.equal((await propose(pricesRequest({ prices: [{ minutes: 90, price: 400 }] }))).note, "invalid");
    assert.equal((await propose(pricesRequest({ prices: [{ minutes: 30, price: 150 }] }))).note, "unchanged");
    assert.equal(pricesRequest({}).note, "invalid");
    assert.equal(world.saved.length, 0);
  });

  test("packages: an allowed count, at least the floor (his 45 price after this change)", async () => {
    // floor: 200 × 4 × 60% = 480
    const below = await propose(pricesRequest({ packages: [{ count: 4, cost: 479, isActive: true }] }));
    assert.equal(below.note, "invalid");
    assert.ok(below.message.includes("أقل سعر مسموح"));
    assert.equal((await propose(pricesRequest({ packages: [{ count: 7, cost: 900, isActive: true }] }))).note, "invalid");
    assert.equal((await propose(pricesRequest({ packages: [{ count: 4, cost: 480, isActive: true }] }))).note, null);
    // a higher 45 price in the same change raises the floor: 250 × 4 × 60% = 600
    const raised = await propose(
      pricesRequest({ prices: [{ minutes: 45, price: 250 }], packages: [{ count: 4, cost: 500, isActive: true }] }),
    );
    assert.equal(raised.note, "invalid");
  });

  test("a 4th active package: the card warns that the oldest one switches off", async () => {
    const at = (s: number) => new Date(Date.now() - s * 1000);
    world.prices[MY_CID].packages = [
      { count: 3, cost: 400, isActive: true, updatedAt: at(300) },
      { count: 5, cost: 700, isActive: true, updatedAt: at(200) },
      { count: 6, cost: 800, isActive: true, updatedAt: at(100) },
    ];
    const out = await propose(pricesRequest({ packages: [{ count: 4, cost: 500, isActive: true }] }));
    assert.equal(out.change.warnings.length, 1);
    assert.ok(out.change.warnings[0].includes("3"));
    const after = world.saved[0].after.packages;
    assert.deepEqual(after.find((p: any) => p.count === 3), { count: 3, cost: 400, isActive: false });
    assert.equal(after.filter((p: any) => p.isActive).length, 3);
  });
});

// ---------------------------------------------------------------------------------------------
// discounts
// ---------------------------------------------------------------------------------------------
describe("proposeDiscountMembership", () => {
  const campaign = (over: any = {}) => ({
    did: 5,
    name: "خصم الشتاء",
    image: null,
    type: "PERCENT",
    discount: 10,
    startDate: addDays(new Date(), -5).toISOString(),
    endDate: addDays(new Date(), 5).toISOString(),
    joined: false,
    ...over,
  });

  test("join a running campaign; leave one: the card warns it stops right away", async () => {
    world.discounts = [campaign()];
    assert.equal((await propose(discountRequest({ did: 5, join: true }))).note, null);
    world.discounts = [campaign({ joined: true })];
    const leave = await propose(discountRequest({ did: 5, join: false }));
    assert.ok(leave.change.warnings[0].includes("يتوقف الخصم"));
  });

  test("an ended campaign can't be joined; not in the list → not_found; the same state → unchanged", async () => {
    world.discounts = [campaign({ startDate: addDays(new Date(), -20).toISOString(), endDate: addDays(new Date(), -2).toISOString() })];
    assert.equal((await propose(discountRequest({ did: 5, join: true }))).note, "ended");
    // leaving an ended one is still allowed
    world.discounts[0].joined = true;
    assert.equal((await propose(discountRequest({ did: 5, join: false }))).note, null);
    assert.equal((await propose(discountRequest({ did: 99, join: true }))).note, "not_found");
    world.discounts = [campaign()];
    assert.equal((await propose(discountRequest({ did: 5, join: false }))).note, "unchanged");
    assert.equal(discountRequest({ did: 5 }).note, "invalid");
  });
});

// ---------------------------------------------------------------------------------------------
// who may propose
// ---------------------------------------------------------------------------------------------
describe("propose: approved consultants, the daily limit, per-message cards", () => {
  test("not approved, or the daily changes used up: no card, nothing saved", async () => {
    world.approved = false;
    assert.equal((await propose(timingsRequest({ weekday: "SUNDAY", add: ["19:00"] }))).note, "not_approved");
    world.approved = true;
    world.applied = 20;
    assert.equal((await propose(timingsRequest({ weekday: "SUNDAY", add: ["19:00"] }))).note, "limit");
    assert.equal(world.saved.length, 0);
  });

  test("the daily limit fails closed: a count that fails twice is limiter_unavailable (not limit), no card, nothing saved", async () => {
    world.applied = new Error("connection refused");
    const out = await propose(timingsRequest({ weekday: "SUNDAY", add: ["19:00"] }));
    assert.equal(out.note, "limiter_unavailable");
    assert.equal(out.change, null);
    assert.equal(world.saved.length, 0);
    // the count was tried twice (one retry)
    assert.equal(world.appliedCalls, 2);
  });

  test("the daily limit: a count that fails once, then answers on the retry, decides", async () => {
    world.appliedFailures = 1;
    assert.notEqual((await propose(timingsRequest({ weekday: "SUNDAY", add: ["19:00"] }))).change, null);
    assert.equal(world.appliedCalls, 2);
  });

  test("the model's instruction for limiter_unavailable: the honest busy line and the support card, never the limit's", async () => {
    world.applied = new Error("connection refused");
    const tools = createConsultantTools(CONSULTANT, { slots: async () => [], day: async () => [], order: async () => null }, source);
    const input = { weekday: "SUNDAY", add: ["19:00"] };
    const output = await tools.proposeWeekdayTimings.execute(input, { toolCallId: "t", messages: [] });
    const { instruction } = (await tools.proposeWeekdayTimings.toModelOutput({ toolCallId: "t", input, output })).value;
    assert.ok(instruction.includes(CHANGE_ERRORS.limiter_unavailable));
    assert.ok(instruction.includes("getSupport"));
    assert.ok(!instruction.includes(CHANGE_ERRORS.limit));
  });

  test("the tools: two cards per message; another mode or no cid gets nothing", async () => {
    const consultantSource = { slots: async () => [], day: async () => [], order: async () => null };
    const tools = createConsultantTools(CONSULTANT, consultantSource, source);
    const run = (input: unknown) => tools.proposeWeekdayTimings.execute(input, { toolCallId: "t", messages: [] });
    assert.equal((await run({ weekday: "SUNDAY", add: ["19:00"] })).note, null);
    assert.equal((await run({ weekday: "MONDAY", add: ["19:00"] })).note, null);
    assert.equal((await run({ weekday: "TUESDAY", add: ["19:00"] })).note, "call_limit");
    assert.equal(world.saved.length, 2);

    for (const client of [
      { ...CONSULTANT, mode: "client" },
      { ...CONSULTANT, cid: null },
      { ...CONSULTANT, userId: null },
      null,
    ]) {
      const other = createConsultantTools(client, consultantSource, source);
      const out = await other.proposeCoupon.execute(
        { action: "create", code: "ZZ11ZZ", discount: 10, uses: 1, endsAt: null },
        { toolCallId: "t", messages: [] },
      );
      assert.equal(out.note, "not_found");
    }
    assert.equal(world.saved.length, 2);
  });
});

// ---------------------------------------------------------------------------------------------
// confirm
// ---------------------------------------------------------------------------------------------
describe("confirmAgentChange", () => {
  const prepared = async () => (await propose(timingsRequest({ weekday: "SUNDAY", add: ["19:00"], remove: ["17:00"] }))).change.changeId;

  test("his own pending change: the dashboard's save with the session's cid, logged, once", async () => {
    const id = await prepared();
    assert.deepEqual(await confirm(id), { ok: true, now: ["مواقيتك أيام الأحد الآن: 06:00 مساءً، 07:00 مساءً"] });
    assert.deepEqual(world.writes, [{ what: "times", userId: ME, cid: MY_CID, day: "SUNDAY", times: ["18:00", "19:00"] }]);
    const end = world.finished[0];
    assert.equal(end.applied, true);
    assert.deepEqual(end.log, {
      cid: MY_CID,
      userId: ME,
      kind: "WEEKDAY_TIMINGS",
      before: { weekday: "SUNDAY", times: ["17:00", "18:00"] },
      after: { weekday: "SUNDAY", times: ["18:00", "19:00"] },
    });
    // a second confirm of the same card: nothing more
    assert.equal((await confirm(id)).reason, "not_found");
    assert.equal(world.writes.length, 1);
  });

  test("another's change, a missing one, an expired one, a lost claim: the same not_found, nothing applied", async () => {
    const id = await prepared();
    // another account's change with the same id
    world.rows.get(id).userId = "someone-else";
    assert.equal((await confirm(id)).reason, "not_found");
    world.rows.get(id).userId = ME;
    world.rows.get(id).cid = OTHER_CID;
    assert.equal((await confirm(id)).reason, "not_found");
    world.rows.get(id).cid = MY_CID;
    assert.equal((await confirm("chg999")).reason, "not_found");
    world.rows.get(id).expiresAt = new Date(Date.now() - 1000);
    assert.equal((await confirm(id)).reason, "not_found");
    world.rows.get(id).expiresAt = new Date(Date.now() + 60_000);
    world.claimOk = false;
    assert.equal((await confirm(id)).reason, "not_found");
    assert.equal(world.writes.length, 0);
    assert.equal(world.finished.length, 0);
  });

  test("not his session: another mode, no cid, not approved, a bad body", async () => {
    const id = await prepared();
    assert.equal((await confirm(id, { ...CONSULTANT, mode: "client" })).reason, "not_found");
    assert.equal((await confirm(id, { ...CONSULTANT, cid: null })).reason, "not_found");
    assert.equal((await confirmAgentChange({ changeId: "x y" }, CONSULTANT, source)).reason, "invalid_input");
    world.approved = false;
    assert.equal((await confirm(id)).reason, "not_approved");
    assert.equal(world.writes.length, 0);
  });

  test("changed since the card: refused and ended, nothing applied", async () => {
    const id = await prepared();
    world.times[MY_CID].SUNDAY = ["17:00", "18:00", "20:00"];
    assert.equal((await confirm(id)).reason, "changed");
    assert.equal(world.writes.length, 0);
    assert.equal(world.finished[0].applied, false);
    assert.equal(world.finished[0].failure, "changed");
    assert.equal(world.finished[0].log, undefined);
  });

  test("a coupon code taken since the card: changed; the daily limit: limit; nothing applied", async () => {
    const coupon = await propose(couponRequest({ action: "create", code: "LATE01", discount: 10, uses: 1, endsAt: null }, today()));
    world.coupons.push({ cid: OTHER_CID, code: "LATE01", discount: 5, limits: null, startsAt: today(), expiresAt: null, isPublic: true });
    assert.equal((await confirm(coupon.change.changeId)).reason, "changed");

    const id = await prepared();
    world.applied = 20;
    assert.equal((await confirm(id)).reason, "limit");
    assert.equal(world.writes.length, 0);
  });

  test("the confirm's daily limit fails closed: a count that fails twice is the busy reply (not the limit's), nothing applied", async () => {
    const id = await prepared();
    world.applied = new Error("connection refused");
    const out = await confirm(id);
    assert.equal(out.reason, "limiter_unavailable");
    assert.equal(out.message, CHANGE_ERRORS.limiter_unavailable);
    assert.notEqual(out.message, CHANGE_ERRORS.limit);
    assert.equal(world.writes.length, 0);
    assert.equal(world.finished.at(-1).failure, "limiter_unavailable");
    // the change endpoint's usage row: an ERROR (a health problem), not a LIMIT
    assert.deepEqual(endpointOutcome(changeUsageResult(out), CHANGE_USAGE_LIMITS), {
      outcome: "ERROR",
      errorCode: "limiter_unavailable",
    });
  });

  test("a save that fails: ended as failed, not logged when nothing changed", async () => {
    const id = await prepared();
    world.failWrite = "times";
    assert.equal((await confirm(id)).reason, "failed");
    assert.equal(world.finished[0].applied, false);
    assert.equal(world.finished[0].log, undefined);
  });

  test("prices that stop part way: what was saved is logged", async () => {
    const out = await propose(
      pricesRequest({ prices: [{ minutes: 60, price: 300 }], packages: [{ count: 4, cost: 600, isActive: true }] }),
    );
    world.failWrite = "package";
    assert.equal((await confirm(out.change.changeId)).reason, "failed");
    const end = world.finished[0];
    assert.equal(end.applied, false);
    assert.equal(end.log.before.costs["60"], 250);
    assert.equal(end.log.after.costs["60"], 300);
    // the base costs went to his own cid with every field
    assert.deepEqual(world.writes[0], { what: "costs", cid: MY_CID, costs: { "30": 150, "45": 200, "60": 300 } });
  });

  test("a coupon delete: his own coupon by its code, logged", async () => {
    const out = await propose(couponRequest({ action: "delete", code: "MINE20" }, today()));
    assert.deepEqual(await confirm(out.change.changeId), { ok: true, now: ["تم حذف الكوبون MINE20"] });
    assert.deepEqual(world.writes, [{ what: "delete", code: "MINE20" }]);
    assert.equal(world.finished[0].log.kind, "COUPON_DELETE");
  });

  test("stableJson: the stored state matches whatever the key order", () => {
    assert.equal(stableJson({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: null } }), stableJson({ a: { c: null, d: [1, { x: 1, y: 2 }] }, b: 1 }));
    assert.notEqual(stableJson({ a: [1, 2] }), stableJson({ a: [2, 1] }));
  });
});

// ---------------------------------------------------------------------------------------------
// cancel, and the typed yes / no
// ---------------------------------------------------------------------------------------------
describe("cancelAgentChange and the typed confirm", () => {
  const prepared = async () => (await propose(timingsRequest({ weekday: "SUNDAY", add: ["19:00"] }))).change.changeId;

  test("cancel: his own pending change ends CANCELLED (no failure), nothing applied, no log; once", async () => {
    const id = await prepared();
    assert.deepEqual(await cancelAgentChange({ changeId: id }, CONSULTANT, source), { ok: true, now: [], cancelled: true });
    assert.deepEqual(world.finished, [{ id, applied: false, cancelled: true }]);
    assert.equal(world.rows.get(id).state, "CANCELLED");
    assert.equal(world.writes.length, 0);
    // a cancelled card can't be confirmed or cancelled again
    assert.equal((await confirm(id)).reason, "not_found");
    assert.equal((await cancelAgentChange({ changeId: id }, CONSULTANT, source)).reason, "not_found");
    assert.equal(world.writes.length, 0);
  });

  test("cancel: another's, an expired one, another mode: not_found, nothing ended", async () => {
    const id = await prepared();
    world.rows.get(id).userId = "someone-else";
    assert.equal((await cancelAgentChange({ changeId: id }, CONSULTANT, source)).reason, "not_found");
    world.rows.get(id).userId = ME;
    world.rows.get(id).expiresAt = new Date(Date.now() - 1000);
    assert.equal((await cancelAgentChange({ changeId: id }, CONSULTANT, source)).reason, "not_found");
    world.rows.get(id).expiresAt = new Date(Date.now() + 60_000);
    assert.equal((await cancelAgentChange({ changeId: id }, { ...CONSULTANT, mode: "client" }, source)).reason, "not_found");
    assert.equal(world.finished.length, 0);
  });

  test("the change endpoint's action: cancel or confirm (the default)", async () => {
    const id = await prepared();
    assert.equal((await answerAgentChange({ changeId: id, action: "cancel" }, CONSULTANT, source)).cancelled, true);
    const next = await prepared();
    assert.equal((await answerAgentChange({ changeId: next }, CONSULTANT, source)).ok, true);
    assert.equal(world.writes.length, 1);
    assert.equal((await answerAgentChange({ changeId: next, action: "other" }, CONSULTANT, source)).reason, "invalid_input");
  });

  test("a typed «تأكيد» runs the card's own confirm (applied once); «لا» its cancel; other text or no pending: nothing", async () => {
    const id = await prepared();
    assert.equal(await typedChange("تأكيد بس بعدين", id, CONSULTANT, source), null);
    assert.equal(await typedChange("تأكيد", null, CONSULTANT, source), null);
    assert.equal(await typedChange("تأكيد", id, { ...CONSULTANT, mode: "client" }, source), null);
    assert.equal(world.writes.length, 0);

    const typed = await typedChange("أكّد", id, CONSULTANT, source);
    assert.equal(typed.action, "confirm");
    assert.equal(typed.changeId, id);
    assert.deepEqual(typed.result, { ok: true, now: ["مواقيتك أيام الأحد الآن: 05:00 مساءً، 06:00 مساءً، 07:00 مساءً"] });
    assert.equal(world.writes.length, 1);
    assert.equal(world.finished[0].applied, true);

    const other = (await propose(timingsRequest({ weekday: "SUNDAY", remove: ["17:00"] }))).change.changeId;
    const no = await typedChange("لا", other, CONSULTANT, source);
    assert.equal(no.action, "cancel");
    assert.equal(no.result.cancelled, true);
    assert.equal(world.writes.length, 1);
  });

  test("the usage log reads a cancel as a refusal (cancelled), the rest as is", () => {
    assert.deepEqual(changeUsageResult({ ok: true, now: [], cancelled: true }), { ok: false, reason: "cancelled" });
    assert.deepEqual(changeUsageResult({ ok: true, now: ["x"] }), { ok: true });
    assert.equal(changeUsageResult({ ok: false, reason: "limit", message: "m" }).reason, "limit");
  });
});
