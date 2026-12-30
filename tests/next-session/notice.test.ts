/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the package next-session notice: the rule (utils/next-session.ts) and the cron's run
// (handlers/clients/next-session-notice.ts). the database and whatsapp are fakes
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------- fakes ----------
const world = {
  candidates: [] as any[],
  // mid -> the notice field
  notice: new Map<string, Date | null>(),
  doneAt: new Map<string, Date>(),
  sends: [] as any[],
  sendOk: true,
};

stubModule("@/data/next-session-notice", {
  getNextSessionNoticeCandidates: async () => world.candidates,
  claimNextSessionNotice: async (mid: string) => {
    if (world.notice.get(mid)) return null;
    const at = new Date();
    world.notice.set(mid, at);
    return at;
  },
  releaseNextSessionNotice: async (mid: string, at: Date) => {
    if (world.notice.get(mid) === at) world.notice.set(mid, null);
  },
  sessionDoneAt: async (mid: string) => world.doneAt.get(mid) ?? null,
});

stubModule("@/lib/notifications/site", {
  notificationPackageNextSession: async (...args: any[]) => {
    world.sends.push(args);
    return world.sendOk ? { ok: true, data: {} } : { ok: false, errorCode: 131026, errorMessage: "x" };
  },
});

const { nextSessionNotice } = require("@/utils/next-session");
const { sendPackageNextSessionNotices, NEXT_SESSION_RETRY_MS } = require("@/handlers/clients/next-session-notice");

// a paid 5-session package: these sessions booked, these done
const order = (meetings: [number, boolean][], over: any = {}) => ({
  oid: 41,
  name: "سارة",
  phone: "966500000000",
  session: "MULTIPLE",
  programId: null,
  sessionCount: 5,
  consultant: { name: "أحمد" },
  payment: { payment: "PAID" },
  meeting: meetings.map(([session, done]) => ({ session, done })),
  ...over,
});

const candidate = (mid: string, session: number, o: any) => ({ mid, session, done: true, orders: o });

describe("nextSessionNotice (the rule)", () => {
  test("the latest session done, sessions left: due, with the next session and what's left", () => {
    const o = order([[1, true], [2, true]]);
    assert.deepEqual(nextSessionNotice(o, { session: 2, done: true }), { completed: 2, next: 3, remaining: 3 });
  });

  test("not the latest booked session (the next one is booked already): none", () => {
    const o = order([[1, true], [2, false]]);
    assert.equal(nextSessionNotice(o, { session: 1, done: true }), null);
  });

  test("another booked session still pending: none", () => {
    const o = order([[1, false], [2, true]]);
    assert.equal(nextSessionNotice(o, { session: 2, done: true }), null);
  });

  test("every session booked: none", () => {
    const o = order([[1, true], [2, true]], { sessionCount: 2 });
    assert.equal(nextSessionNotice(o, { session: 2, done: true }), null);
  });

  test("refunded, canceled or unpaid: none", () => {
    for (const payment of ["REFUND", "CANCELED", "NEW", "HOLD"]) {
      const o = order([[1, true]], { payment: { payment } });
      assert.equal(nextSessionNotice(o, { session: 1, done: true }), null, payment);
    }
  });

  test("a program or a single session: none", () => {
    assert.equal(nextSessionNotice(order([[1, true]], { programId: 3 }), { session: 1, done: true }), null);
    assert.equal(nextSessionNotice(order([[1, true]], { session: "ONCE" }), { session: 1, done: true }), null);
  });

  test("not done: none", () => {
    assert.equal(nextSessionNotice(order([[1, false]]), { session: 1, done: false }), null);
  });
});

describe("sendPackageNextSessionNotices (the cron's run)", () => {
  beforeEach(() => {
    world.candidates = [];
    world.notice = new Map();
    world.doneAt = new Map();
    world.sends = [];
    world.sendOk = true;
  });

  test("sends the template's fields once, and a second run sends nothing", async () => {
    world.candidates = [candidate("m1", 1, order([[1, true]]))];
    world.notice.set("m1", null);

    assert.deepEqual(await sendPackageNextSessionNotices(), { sent: 1, failed: 0, retry: 0 });
    // phone, name, completed, consultant, oid, remaining, next
    assert.deepEqual(world.sends[0], ["966500000000", "سارة", 1, "أحمد", 41, 4, 2]);

    // the next run still reads the candidate (a stale read): its claim fails, nothing is sent
    assert.deepEqual(await sendPackageNextSessionNotices(), { sent: 0, failed: 0, retry: 0 });
    assert.equal(world.sends.length, 1);
  });

  test("two overlapping runs: one send", async () => {
    world.candidates = [candidate("m1", 1, order([[1, true]]))];
    world.notice.set("m1", null);
    await Promise.all([sendPackageNextSessionNotices(), sendPackageNextSessionNotices()]);
    assert.equal(world.sends.length, 1);
  });

  test("a session not due is never claimed", async () => {
    world.candidates = [candidate("m1", 1, order([[1, true], [2, false]]))];
    world.notice.set("m1", null);
    await sendPackageNextSessionNotices();
    assert.equal(world.sends.length, 0);
    assert.equal(world.notice.get("m1"), null);
  });

  test("meta refuses, marked done recently: given back to the next run", async () => {
    world.sendOk = false;
    world.candidates = [candidate("m1", 1, order([[1, true]]))];
    world.notice.set("m1", null);
    world.doneAt.set("m1", new Date(Date.now() - 10 * 60_000));

    assert.deepEqual(await sendPackageNextSessionNotices(), { sent: 0, failed: 1, retry: 1 });
    assert.equal(world.notice.get("m1"), null);
  });

  test("meta refuses after the retry window: kept as handled (given up)", async () => {
    world.sendOk = false;
    world.candidates = [candidate("m1", 1, order([[1, true]]))];
    world.notice.set("m1", null);
    world.doneAt.set("m1", new Date(Date.now() - NEXT_SESSION_RETRY_MS - 60_000));

    assert.deepEqual(await sendPackageNextSessionNotices(), { sent: 0, failed: 1, retry: 0 });
    assert.ok(world.notice.get("m1"));
  });

  test("a broken candidate read: the run ends quietly", async () => {
    // not iterable: the loop throws, the run catches it
    world.candidates = null as any;
    assert.deepEqual(await sendPackageNextSessionNotices(), { sent: 0, failed: 0, retry: 0 });
  });
});
