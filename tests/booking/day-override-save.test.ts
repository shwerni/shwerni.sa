/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// one date's own times: the save (an upsert of his row by consultant and date, the timings page's
// half-hour keys, unique and sorted) and the clear (a delete of his row only). the agent's change
// applies them and nothing else: no cache holds a consultant's times (the weekly save purges
// nothing either), so neither purges a tag or a path
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// the database: consultantDayOverride is recorded; any other model is a bug here
const calls: { model: string; method: string; args: any }[] = [];
let fail = false;
const model = (name: string) =>
  new Proxy(
    {},
    {
      get: (_t, method) => async (args: any) => {
        if (name !== "consultantDayOverride") throw new Error(`db.${name}.${String(method)}`);
        calls.push({ model: name, method: String(method), args });
        if (fail) throw new Error("db down");
        return { count: 1 };
      },
    },
  );
const db = new Proxy({}, { get: (_t, k) => (k === "__esModule" ? false : model(String(k))) });
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });

// next's cache: every purge is recorded
const purges: string[] = [];
stubModule("next/cache", new Proxy({}, { get: (_t, k) => (k === "__esModule" ? false : (...args: unknown[]) => void purges.push(`${String(k)}(${args.join(",")})`)) }));

const { clearDayOverride, setDayOverride } = require("@/data/timings");
const { dbChangeSource } = require("@/lib/ai-agent/changes");

beforeEach(() => {
  calls.length = 0;
  purges.length = 0;
  fail = false;
});

describe("setDayOverride / clearDayOverride", () => {
  test("an upsert of his row by consultant and date, the keys unique and sorted", async () => {
    assert.equal(await setDayOverride(7, "2027-01-03", ["18:00", "09:30", "18:00"]), true);
    assert.deepEqual(calls, [
      {
        model: "consultantDayOverride",
        method: "upsert",
        args: {
          where: { consultantId_date: { consultantId: 7, date: "2027-01-03" } },
          create: { consultantId: 7, date: "2027-01-03", times: ["09:30", "18:00"] },
          update: { times: ["09:30", "18:00"] },
        },
      },
    ]);
  });

  test("an empty list is stored (no times that day)", async () => {
    assert.equal(await setDayOverride(7, "2027-01-03", []), true);
    assert.deepEqual(calls[0].args.update, { times: [] });
  });

  test("a time off the half hour or a bad date saves nothing", async () => {
    assert.equal(await setDayOverride(7, "2027-01-03", ["18:15"]), null);
    assert.equal(await setDayOverride(7, "2027-01-03", ["25:00"]), null);
    assert.equal(await setDayOverride(7, "03-01-2027", ["18:00"]), null);
    assert.equal(calls.length, 0);
  });

  test("the clear deletes his row of that date only", async () => {
    assert.equal(await clearDayOverride(7, "2027-01-03"), true);
    assert.deepEqual(calls, [
      { model: "consultantDayOverride", method: "deleteMany", args: { where: { consultantId: 7, date: "2027-01-03" } } },
    ]);
  });

  test("a database failure answers null", async () => {
    fail = true;
    assert.equal(await setDayOverride(7, "2027-01-03", ["18:00"]), null);
    assert.equal(await clearDayOverride(7, "2027-01-03"), null);
  });
});

describe("the agent's apply (dbChangeSource)", () => {
  test("setDayTimes / clearDayTimes: the data functions only, no cache purge", async () => {
    assert.equal(await dbChangeSource.setDayTimes(7, "2027-01-03", ["18:00"]), true);
    assert.equal(await dbChangeSource.clearDayTimes(7, "2027-01-03"), true);
    assert.deepEqual(
      calls.map((c) => c.method),
      ["upsert", "deleteMany"],
    );
    assert.deepEqual(purges, []);
  });

  test("a refused save is false", async () => {
    assert.equal(await dbChangeSource.setDayTimes(7, "2027-01-03", ["18:15"]), false);
    fail = true;
    assert.equal(await dbChangeSource.clearDayTimes(7, "2027-01-03"), false);
  });
});
