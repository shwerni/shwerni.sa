/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// a consultant's times on a date (lib/booking/day-times.ts dayTimes) and the readers built on it,
// run as real sql in an in-memory postgres (pglite, already in node_modules through prisma's
// tooling; the suite is skipped when it isn't there). only the columns the queries read exist:
// - a date with its own times (consultant_day_overrides) has them, as ONLINE, in place of its
//   weekday's ONLINE weekly times; ONSITE weekly times always stay, never listed twice
// - isBookableSlot, getConsultantAvailableTimes, getUnavailableWeekdays and the next-slots query
//   read it, with their own rules (freeSlotWhere) unchanged
import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the database: pglite, or the suite is skipped
// ---------------------------------------------------------------------------------------------
let PGlite: any = null;
try {
  ({ PGlite } = require("@electric-sql/pglite"));
} catch {
  PGlite = null;
}

let pg: any = null;

const { Prisma } = require("@/lib/generated/prisma/client");

// run a prisma raw query (a tagged template, or a Prisma.sql) in pglite
const raw = async (query: any, ...values: unknown[]) => {
  const sql = typeof query?.text === "string" ? query : Prisma.sql(query, ...values);
  return (await pg.query(sql.text, sql.values)).rows;
};

const db = { $queryRaw: raw };
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });

const SCHEMA = `
  CREATE TYPE "Weekday" AS ENUM ('SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY');
  CREATE TYPE "TimingType" AS ENUM ('ONLINE','ONSITE');
  CREATE TABLE "consultant_timings" (
    id serial PRIMARY KEY, "consultantId" int NOT NULL, day "Weekday" NOT NULL, time text NOT NULL,
    type "TimingType" NOT NULL DEFAULT 'ONLINE', UNIQUE ("consultantId", day, time)
  );
  CREATE TABLE "consultant_day_overrides" (
    "consultantId" int NOT NULL, date text NOT NULL, times text[] NOT NULL, UNIQUE ("consultantId", date)
  );
  CREATE TABLE "orders" (oid int PRIMARY KEY, "consultantId" int NOT NULL, created_at timestamp NOT NULL DEFAULT now());
  CREATE TABLE "payments" ("orderId" int NOT NULL, payment text NOT NULL);
  CREATE TABLE "meetings" (mid text PRIMARY KEY, "orderId" int NOT NULL, date text NOT NULL, time text NOT NULL);
  CREATE TABLE "free_sessions" ("consultantId" int NOT NULL, date text NOT NULL, time text NOT NULL);
`;

// the code under test (after the database stand-in)
const { dayTimes } = require("@/lib/booking/day-times");
const { isBookableSlot } = require("@/data/booking/slots");
const { getConsultantAvailableTimes, getUnavailableWeekdays } = require("@/data/consultant");
const { getNextSlots } = require("@/data/mobile/next-slots");
const { timeZone, dateToWeekDay } = require("@/utils/date");
const { addDays, format, parseISO } = require("date-fns");

// ---------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------
const CID = 7;
const OTHER = 8;

// a riyadh day from today, and its weekday
const day = (offset: number) => format(addDays(parseISO(timeZone().date), offset), "yyyy-MM-dd");
const weekdayOf = (date: string) => dateToWeekDay(new Date(`${date}T12:00:00Z`));

const weekly = (cid: number, date: string, time: string, type = "ONLINE") =>
  pg.query(`INSERT INTO "consultant_timings" ("consultantId", day, time, type) VALUES ($1, $2::"Weekday", $3, $4::"TimingType")`, [
    cid,
    weekdayOf(date),
    time,
    type,
  ]);
const own = (cid: number, date: string, times: string[]) =>
  pg.query(`INSERT INTO "consultant_day_overrides" ("consultantId", date, times) VALUES ($1, $2, $3)`, [cid, date, times]);
const paidAt = (cid: number, oid: number, date: string, time: string) =>
  pg.exec(`
    INSERT INTO "orders" (oid, "consultantId") VALUES (${oid}, ${cid});
    INSERT INTO "payments" ("orderId", payment) VALUES (${oid}, 'PAID');
    INSERT INTO "meetings" (mid, "orderId", date, time) VALUES ('m${oid}', ${oid}, '${date}', '${time}');
  `);

// the times dayTimes lists, as "HH:mm TYPE", sorted
const timesOf = async (date: string | any, cid?: number) =>
  (await raw(Prisma.sql`SELECT ct."consultantId", ct."day", ct."time", ct."type" FROM ${dayTimes(date, cid)} ct`))
    .map((r: any) => `${r.consultantId} ${r.day} ${r.time} ${r.type}`)
    .sort();

// ---------------------------------------------------------------------------------------------
// tests
// ---------------------------------------------------------------------------------------------
describe("a consultant's times on a date", { skip: PGlite ? false : "pglite is not installed" }, () => {
  before(async () => {
    pg = new PGlite();
    await pg.exec(SCHEMA);
  });
  after(async () => {
    await pg?.close();
  });
  beforeEach(async () => {
    await pg.exec(
      `TRUNCATE "consultant_timings", "consultant_day_overrides", "orders", "payments", "meetings", "free_sessions"`,
    );
  });

  const D = day(2);
  const W = () => weekdayOf(D);

  test("dayTimes: no own times = the weekday's weekly times, his only", async () => {
    await weekly(CID, D, "18:00");
    await weekly(CID, D, "10:00", "ONSITE");
    await weekly(CID, day(3), "19:00");
    await weekly(OTHER, D, "20:00");
    assert.deepEqual(await timesOf(D, CID), [`${CID} ${W()} 10:00 ONSITE`, `${CID} ${W()} 18:00 ONLINE`]);
    // every consultant when no cid is given
    assert.deepEqual(await timesOf(D), [`${CID} ${W()} 10:00 ONSITE`, `${CID} ${W()} 18:00 ONLINE`, `${OTHER} ${W()} 20:00 ONLINE`]);
  });

  test("dayTimes: own times replace the ONLINE weekly times only; ONSITE stays, never twice", async () => {
    await weekly(CID, D, "18:00");
    await weekly(CID, D, "10:00", "ONSITE");
    await weekly(CID, D, "21:00", "ONSITE");
    await own(CID, D, ["21:00", "22:00"]);
    assert.deepEqual(await timesOf(D, CID), [
      `${CID} ${W()} 10:00 ONSITE`,
      `${CID} ${W()} 21:00 ONSITE`,
      `${CID} ${W()} 22:00 ONLINE`,
    ]);

    // an empty list: no ONLINE times that day, the ONSITE ones stay
    await pg.exec(`UPDATE "consultant_day_overrides" SET times = '{}'`);
    assert.deepEqual(await timesOf(D, CID), [`${CID} ${W()} 10:00 ONSITE`, `${CID} ${W()} 21:00 ONSITE`]);

    // a reader that filters by type keeps working
    const onsite = await raw(Prisma.sql`SELECT ct."time" FROM ${dayTimes(D, CID)} ct WHERE ct."type" = 'ONSITE'::"TimingType" ORDER BY 1`);
    assert.deepEqual(onsite.map((r: any) => r.time), ["10:00", "21:00"]);
  });

  test("dayTimes: own times of one date touch no other date and no other consultant", async () => {
    await weekly(CID, D, "18:00");
    await weekly(OTHER, D, "18:00");
    await own(CID, D, ["09:00"]);
    // the same weekday a week later keeps the weekly time
    const next = format(addDays(parseISO(D), 7), "yyyy-MM-dd");
    assert.deepEqual(await timesOf(next, CID), [`${CID} ${W()} 18:00 ONLINE`]);
    assert.deepEqual(await timesOf(D, OTHER), [`${OTHER} ${W()} 18:00 ONLINE`]);
    // a weekday with no weekly times at all gets the date's own times
    const empty = day(4);
    await own(CID, empty, ["11:00"]);
    assert.deepEqual(await timesOf(empty, CID), [`${CID} ${weekdayOf(empty)} 11:00 ONLINE`]);
  });

  test("isBookableSlot: an own time can be booked, a removed one can't, ONSITE stays, booked stays taken", async () => {
    await weekly(CID, D, "18:00");
    await weekly(CID, D, "10:00", "ONSITE");
    assert.equal(await isBookableSlot(CID, D, "18:00"), true);
    assert.equal(await isBookableSlot(CID, D, "22:00"), false);

    await own(CID, D, ["22:00", "23:00"]);
    assert.equal(await isBookableSlot(CID, D, "18:00"), false);
    assert.equal(await isBookableSlot(CID, D, "22:00"), true);
    assert.equal(await isBookableSlot(CID, D, "10:00"), true);
    // another consultant's own times never open his slot
    await own(OTHER, D, ["20:00"]);
    assert.equal(await isBookableSlot(CID, D, "20:00"), false);

    // freeSlotWhere still applies on top: a paid session holds its time and the conflict window
    await paidAt(CID, 1, D, "22:00");
    assert.equal(await isBookableSlot(CID, D, "22:00"), false);
    assert.equal(await isBookableSlot(CID, D, "23:00"), true);
  });

  test("getConsultantAvailableTimes: the date's times by phase, from the date (not the weekday sent)", async () => {
    await weekly(CID, D, "18:00");
    await weekly(CID, D, "20:00");
    await own(CID, D, ["09:00", "20:00"]);
    await paidAt(CID, 2, D, "20:00");
    // a wrong weekday from the client changes nothing: the weekday is read from the date
    const times = await getConsultantAvailableTimes(CID, D, weekdayOf(day(3)), undefined);
    assert.deepEqual(times, { day: ["09:00"] });
  });

  test("getUnavailableWeekdays: a weekday opens with own times ahead; empty or past own times don't", async () => {
    await weekly(CID, D, "18:00");
    const open = day(4);
    const past = day(-2);
    const empty = day(5);
    await own(CID, open, ["11:00"]);
    await own(CID, past, ["11:00"]);
    await own(CID, empty, []);

    const unavailable: string[] = await getUnavailableWeekdays(CID);
    assert.ok(!unavailable.includes(weekdayOf(D)), "a weekday with weekly times");
    assert.ok(!unavailable.includes(weekdayOf(open)), "a weekday opened by a date's own times");
    if (![weekdayOf(D), weekdayOf(open)].includes(weekdayOf(past))) assert.ok(unavailable.includes(weekdayOf(past)), "past own times");
    if (![weekdayOf(D), weekdayOf(open)].includes(weekdayOf(empty))) assert.ok(unavailable.includes(weekdayOf(empty)), "an empty list");
    assert.equal(unavailable.length, 5);
  });

  test("the next-slots query: a date's own times count, per row (the date is a sql expression)", async () => {
    // no weekly times: the only slot is a date's own time
    await own(CID, D, ["21:30"]);
    const [slot] = await getNextSlots([CID]);
    assert.deepEqual({ date: slot.date, time: slot.time }, { date: D, time: "21:30" });

    // a removed weekly time is never the next slot
    await pg.exec(`TRUNCATE "consultant_day_overrides"`);
    for (let i = 1; i <= 6; i++) await weekly(CID, day(i), "23:30");
    await own(CID, day(1), []);
    const [next] = await getNextSlots([CID]);
    assert.notEqual(next.date, day(1));
  });
});
