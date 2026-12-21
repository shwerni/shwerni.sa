/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the session-start ring (GET /api/cron/mobile/room/call, every 5 minutes): the real cron, ring
// rules (ring-participant) and data; the database, the voip ring (dispatchIncomingCall), the
// presence and the expo push are fakes. meeting times are riyadh wall-clock, relative to now
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

type Meeting = {
  mid: string; date: string; time: string; duration: string; blocked: boolean; done: boolean;
  ringedAt: Date | null; recalledAt: Date | null;
  orders: {
    author: string; name: string; type: string; consultantId: number; payment: { payment: string };
    consultant: { userId: string | null; name: string; image: string | null };
  };
};

const world = {
  meetings: [] as Meeting[],
  // participant sessions: identity (user id or a website token) with its side
  sessions: [] as { meetingId: string; participant: string; role: string; joinedAt: Date; leftAt: Date | null }[],
  voip: [] as { userId: string; mid: string; caller: string; kind?: string }[],
  rings: [] as { meetingId: string; calleeId: string; ringedAt: Date }[],
  banners: [] as any[],
  online: new Set<string>(),
  failing: new Set<string>(),
  claimFail: new Set<string>(),
  logs: [] as string[],
  // riyadh's date and time for the cron, when set (else the real clock)
  clock: null as { date: string; time: string; iso: Date } | null,
};

// a field filter like prisma's, for the fields these queries use
const matches = (row: any, where: any): boolean =>
  Object.entries(where ?? {}).every(([key, cond]: [string, any]) => {
    if (key === "OR") return cond.some((c: any) => matches(row, c));
    if (key === "AND") return cond.every((c: any) => matches(row, c));
    if (cond === null) return row[key] === null || row[key] === undefined;
    if (cond instanceof Date || typeof cond !== "object") return row[key] === cond;
    if ("not" in cond) return cond.not === null ? row[key] != null : row[key] !== cond.not;
    if ("in" in cond) return cond.in.includes(row[key]);
    const value = row[key] as Date;
    if (value == null) return false;
    if (cond.gt && !(value > cond.gt)) return false;
    if (cond.gte && !(value >= cond.gte)) return false;
    if (cond.lt && !(value < cond.lt)) return false;
    if (cond.lte && !(value <= cond.lte)) return false;
    return true;
  });

const db: any = {
  meeting: {
    findMany: async ({ where }: any) =>
      world.meetings.filter((m) => matches(m, where)).map((m) => structuredClone(m)),
    findUnique: async ({ where }: any) => {
      const m = world.meetings.find((row) => row.mid === where.mid);
      return m ? { orders: { author: m.orders.author, consultant: { userId: m.orders.consultant.userId } } } : null;
    },
    updateMany: async ({ where, data }: any) => {
      if (world.claimFail.has(where.mid)) throw new Error("database unavailable");
      const hit = world.meetings.filter((m) => matches(m, where));
      hit.forEach((m) => Object.assign(m, data));
      return { count: hit.length };
    },
  },
  participant: {
    findUnique: async ({ where }: any) => {
      const { meetingId, participant } = where.meetingId_participant;
      const logs = world.sessions.filter((s) => s.meetingId === meetingId && s.participant === participant);
      return logs.length ? { logs } : null;
    },
  },
  participantSession: {
    findFirst: async ({ where }: any) => {
      const p = where.participant;
      return (
        world.sessions.find(
          (s) =>
            s.meetingId === p.meetingId &&
            (p.OR
              ? p.OR.some((c: any) => ("participant" in c ? s.participant === c.participant : s.role === c.role))
              : s.participant === p.participant) &&
            matches(s, Object.fromEntries(Object.entries({ leftAt: where.leftAt, OR: where.OR }).filter(([, v]) => v !== undefined))),
        ) ?? null
      );
    },
  },
  pushToken: { findMany: async ({ where }: any) => [{ token: `token-${where.userId}` }] },
  // the rings kept (an instant booking's ring)
  callRing: {
    findFirst: async ({ where }: any) => world.rings.find((r) => matches(r, where)) ?? null,
  },
};

stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
const realDate = require("@/utils/date");
stubModule("@/utils/date", { ...realDate, timeZone: () => world.clock ?? realDate.timeZone() });
stubModule("@/lib/api/routes/cron-auth", { isCronRequest: () => true });
stubModule("@/lib/api/room/dispatch", {
  dispatchIncomingCall: async (userId: string, event: any, options?: any) => {
    if (world.failing.has(userId)) throw Object.assign(new Error("failed to ring"), { status: 502 });
    world.voip.push({ userId, mid: event.serverCallId, caller: event.caller.id, kind: options?.kind });
    return true;
  },
});
stubModule("@/lib/api/room/get-presence", {
  getPresence: async (userId: string) => ({ online: world.online.has(userId), onThisMeeting: false }),
});
stubModule("@/lib/notifications/mobile/mobile-push", {
  sendPushNotifications: async (messages: any[]) => {
    world.banners.push(...messages);
    return [];
  },
});

const cron = require("@/app/api/cron/mobile/room/call/route");
const { ringDates } = require("@/lib/api/room/session-ring-window");

// riyadh wall-clock (utc+3, no dst) n minutes from now, truncated to the minute
const riyadh = (minutes: number) => {
  const iso = new Date(Date.now() + minutes * 60_000 + 3 * 3_600_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
};

// a paid scheduled meeting starting n minutes from now (negative: already started)
const meeting = (mid: string, minutes: number, over: Partial<Meeting> = {}, orders: Partial<Meeting["orders"]> = {}) => {
  const row: Meeting = {
    mid, ...riyadh(minutes), duration: "60", blocked: false, done: false, ringedAt: null, recalledAt: null,
    ...over,
    orders: {
      author: `client-${mid}`, name: "عميل", type: "SCHEDULED", consultantId: 7, payment: { payment: "PAID" },
      consultant: { userId: `owner-${mid}`, name: "مستشار", image: null },
      ...orders,
    },
  };
  world.meetings.push(row);
  return row;
};

const run = async () => (await cron.GET(new Request("https://shwerni.test/api/cron/mobile/room/call"))).json();
const rungUsers = () => world.voip.map((v) => v.userId).sort();

const originalError = console.error;
beforeEach(() => {
  world.meetings = [];
  world.sessions = [];
  world.voip = [];
  world.rings = [];
  world.banners = [];
  world.online = new Set();
  world.failing = new Set();
  world.claimFail = new Set();
  world.logs = [];
  world.clock = null;
  console.error = (...args: unknown[]) => world.logs.push(args.map(String).join(" "));
});
process.on("exit", () => {
  console.error = originalError;
});

describe("the start ring: claimed, and one failure never stops the run", () => {
  test("a session that started rings both sides once, as session_start rings", async () => {
    meeting("m1", -1);
    assert.deepEqual(await run(), { rung: 1, recalled: 0 });
    assert.deepEqual(rungUsers(), ["client-m1", "owner-m1"]);
    assert.ok(world.voip.every((v) => v.kind === "session_start"));
    assert.ok(world.meetings[0].ringedAt instanceof Date);

    // the next run: already claimed
    assert.deepEqual(await run(), { rung: 0, recalled: 0 });
    assert.equal(world.voip.length, 2);
  });

  test("a party whose ring fails: the other is still rung, the meeting stays claimed, never re-rung", async () => {
    meeting("m1", -1);
    world.failing.add("client-m1");
    await run();
    assert.deepEqual(rungUsers(), ["owner-m1"]);
    assert.ok(world.meetings[0].ringedAt);
    assert.ok(world.logs.some((line) => line.includes("[room-call] mid=m1 ring failed")));

    await run();
    await run();
    assert.deepEqual(rungUsers(), ["owner-m1"]);
  });

  test("a failing meeting doesn't stop the others or the recalls", async () => {
    meeting("m1", -1);
    meeting("m2", -1);
    meeting("m3", -6, { ringedAt: new Date(Date.now() - 6 * 60_000) });
    world.claimFail.add("m1");
    const body = await run();
    assert.deepEqual(body, { rung: 1, recalled: 1 });
    assert.deepEqual(rungUsers(), ["client-m2", "client-m3", "owner-m2", "owner-m3"]);
    assert.ok(world.logs.some((line) => line.includes("[room-call] mid=m1 failed")));
  });

  test("two overlapping runs ring each party once", async () => {
    meeting("m1", -1);
    await Promise.all([run(), run()]);
    assert.deepEqual(rungUsers(), ["client-m1", "owner-m1"]);
  });

  test("not paid, not started yet, blocked or done: not rung and not claimed", async () => {
    meeting("unpaid", -1, {}, { payment: { payment: "NEW" } });
    meeting("later", 10);
    meeting("blocked", -1, { blocked: true });
    meeting("done", -1, { done: true });
    await run();
    assert.equal(world.voip.length, 0);
    assert.ok(world.meetings.every((m) => m.ringedAt === null));
  });
});

describe("a party already in the room isn't rung: the app or the website's link", () => {
  test("in the room on the app (the user id): skipped, the other side rung", async () => {
    meeting("m1", -1);
    world.sessions.push({ meetingId: "m1", participant: "client-m1", role: "USER", joinedAt: new Date(), leftAt: null });
    await run();
    assert.deepEqual(rungUsers(), ["owner-m1"]);
  });

  test("in the room on the website's link (the side's token): skipped, no ring and no banner", async () => {
    meeting("m1", -1);
    world.online.add("owner-m1");
    world.sessions.push({ meetingId: "m1", participant: "web-owner-token", role: "OWNER", joinedAt: new Date(), leftAt: null });
    await run();
    assert.deepEqual(rungUsers(), ["client-m1"]);
    assert.equal(world.banners.length, 0);
  });

  test("the recall skips a website attendee who's still in the room, and one who left", async () => {
    meeting("m1", -6, { ringedAt: new Date(Date.now() - 6 * 60_000) });
    world.sessions.push({ meetingId: "m1", participant: "web-owner-token", role: "OWNER", joinedAt: new Date(), leftAt: null });
    await run();
    assert.deepEqual(rungUsers(), ["client-m1"]);
  });

  test("the other side's website token doesn't count for this side", async () => {
    meeting("m1", -1);
    world.sessions.push({ meetingId: "m1", participant: "web-owner-token", role: "OWNER", joinedAt: new Date(), leftAt: null });
    await run();
    assert.equal(rungUsers().includes("client-m1"), true);
  });
});

describe("an instant meeting the booking just rang", () => {
  test("rung in the last 5 minutes: no start ring, claimed (the recall still follows)", async () => {
    meeting("m1", -1, {}, { type: "INSTANT" });
    world.rings.push({ meetingId: "m1", calleeId: "owner-m1", ringedAt: new Date(Date.now() - 2 * 60_000) });
    assert.deepEqual(await run(), { rung: 0, recalled: 0 });
    assert.equal(world.voip.length, 0);
    assert.ok(world.meetings[0].ringedAt);

    world.meetings[0].ringedAt = new Date(Date.now() - 5 * 60_000);
    world.meetings[0].time = riyadh(-6).time;
    world.meetings[0].date = riyadh(-6).date;
    assert.deepEqual(await run(), { rung: 0, recalled: 1 });
    assert.deepEqual(rungUsers(), ["client-m1", "owner-m1"]);
  });

  test("the booking's ring over 5 minutes ago, or none kept: the start ring as usual", async () => {
    meeting("m1", -1, {}, { type: "INSTANT" });
    meeting("m2", -1, {}, { type: "INSTANT" });
    world.rings.push({ meetingId: "m1", calleeId: "owner-m1", ringedAt: new Date(Date.now() - 6 * 60_000) });
    assert.deepEqual(await run(), { rung: 2, recalled: 0 });
    assert.equal(world.voip.length, 4);
  });

  test("a scheduled meeting with a recent ring is still rung at the start", async () => {
    meeting("m1", -1);
    world.rings.push({ meetingId: "m1", calleeId: "owner-m1", ringedAt: new Date(Date.now() - 60_000) });
    await run();
    assert.equal(world.voip.length, 2);
  });
});

describe("around riyadh midnight", () => {
  const at = (date: string, time: string) => {
    world.clock = { date, time, iso: new Date() };
  };

  test("the days looked at: yesterday too in the first 10 minutes, across a month and a year", () => {
    assert.deepEqual(ringDates({ date: "2026-12-22", time: "00:00" }), ["2026-12-22", "2026-12-21"]);
    assert.deepEqual(ringDates({ date: "2026-12-22", time: "00:09" }), ["2026-12-22", "2026-12-21"]);
    assert.deepEqual(ringDates({ date: "2026-12-22", time: "00:10" }), ["2026-12-22"]);
    assert.deepEqual(ringDates({ date: "2026-12-22", time: "23:59" }), ["2026-12-22"]);
    assert.deepEqual(ringDates({ date: "2027-01-01", time: "00:05" }), ["2027-01-01", "2026-12-31"]);
    assert.deepEqual(ringDates({ date: "2027-03-01", time: "00:05" }), ["2027-03-01", "2027-02-28"]);
  });

  test("a 23:58 session rings at 00:00", async () => {
    meeting("m1", 0, { date: "2026-12-21", time: "23:58" });
    at("2026-12-22", "00:00");
    assert.deepEqual(await run(), { rung: 1, recalled: 0 });
    assert.deepEqual(rungUsers(), ["client-m1", "owner-m1"]);
  });

  test("a 23:55 session is recalled after midnight", async () => {
    meeting("m1", 0, { date: "2026-12-21", time: "23:55", ringedAt: new Date(Date.now() - 5 * 60_000) });
    at("2026-12-22", "00:05");
    assert.deepEqual(await run(), { rung: 0, recalled: 1 });
  });

  test("past the 10 minutes, yesterday's meetings are left alone", async () => {
    meeting("m1", 0, { date: "2026-12-21", time: "23:59" });
    at("2026-12-22", "00:10");
    assert.deepEqual(await run(), { rung: 0, recalled: 0 });
    assert.equal(world.meetings[0].ringedAt, null);
  });
});

describe("a center consultant (no user): the client alone", () => {
  const center = { consultant: { userId: null, name: "مركز", image: "c.png" } };

  test("the start ring rings the client, with the consultant's name", async () => {
    meeting("m1", -1, {}, center);
    assert.deepEqual(await run(), { rung: 1, recalled: 0 });
    assert.deepEqual(world.voip.map((v) => [v.userId, v.caller]), [["client-m1", "7"]]);
    assert.ok(world.meetings[0].ringedAt);
  });

  test("the recall rings the client when they never joined", async () => {
    meeting("m1", -6, { ringedAt: new Date(Date.now() - 6 * 60_000) }, center);
    assert.deepEqual(await run(), { rung: 0, recalled: 1 });
    assert.deepEqual(rungUsers(), ["client-m1"]);
  });

  test("the client joined: no recall ring", async () => {
    meeting("m1", -6, { ringedAt: new Date(Date.now() - 6 * 60_000) }, center);
    world.sessions.push({
      meetingId: "m1", participant: "client-m1", role: "USER", joinedAt: new Date(), leftAt: new Date(),
    });
    await run();
    assert.equal(world.voip.length, 0);
    assert.ok(world.meetings[0].recalledAt);
  });
});

describe("never after the session's end (a late payment)", () => {
  const at = (time: string) => {
    world.clock = { date: "2026-12-21", time, iso: new Date() };
  };
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);

  test("paid after a 30-minute session ended: not rung, not claimed", async () => {
    meeting("m1", 0, { date: "2026-12-21", time: "11:00", duration: "30" });
    at("11:30");
    assert.deepEqual(await run(), { rung: 0, recalled: 0 });
    assert.equal(world.voip.length, 0);
    assert.equal(world.meetings[0].ringedAt, null);
  });

  test("the last minute of the session still rings", async () => {
    meeting("m1", 0, { date: "2026-12-21", time: "11:00", duration: "30" });
    at("11:29");
    assert.deepEqual(await run(), { rung: 1, recalled: 0 });
  });

  test("a missing duration counts as 60 minutes", async () => {
    meeting("m1", 0, { date: "2026-12-21", time: "11:00", duration: "" });
    meeting("m2", 0, { date: "2026-12-21", time: "10:59", duration: "" });
    at("11:59");
    assert.deepEqual(await run(), { rung: 1, recalled: 0 });
    assert.deepEqual(rungUsers(), ["client-m1", "owner-m1"]);
  });

  test("rung, then the session ends before the recall: no recall", async () => {
    meeting("m1", 0, { date: "2026-12-21", time: "11:00", duration: "30", ringedAt: ago(30) });
    at("11:30");
    assert.deepEqual(await run(), { rung: 0, recalled: 0 });
    assert.equal(world.meetings[0].recalledAt, null);

    // still inside it: recalled
    at("11:29");
    assert.deepEqual(await run(), { rung: 0, recalled: 1 });
  });

  test("a session from before midnight that ended: not rung after midnight", async () => {
    meeting("m1", 0, { date: "2026-12-21", time: "23:30", duration: "30" });
    world.clock = { date: "2026-12-22", time: "00:05", iso: new Date() };
    assert.deepEqual(await run(), { rung: 0, recalled: 0 });
  });
});

describe("the recall (5 minutes after the start): claimed, failures contained", () => {
  test("recalled once; a party who joined isn't recalled", async () => {
    meeting("m1", -6, { ringedAt: new Date(Date.now() - 6 * 60_000) });
    world.sessions.push({ meetingId: "m1", participant: "owner-m1", role: "OWNER", joinedAt: new Date(), leftAt: null });
    assert.deepEqual(await run(), { rung: 0, recalled: 1 });
    assert.deepEqual(rungUsers(), ["client-m1"]);
    assert.ok(world.meetings[0].recalledAt);

    await run();
    assert.deepEqual(rungUsers(), ["client-m1"]);
  });

  test("a party who attended on the website's link (its token) and left isn't recalled", async () => {
    meeting("m1", -6, { ringedAt: new Date(Date.now() - 6 * 60_000) });
    world.sessions.push({
      meetingId: "m1", participant: "web-client-token", role: "USER",
      joinedAt: new Date(Date.now() - 4 * 60_000), leftAt: new Date(Date.now() - 60_000),
    });
    await run();
    assert.deepEqual(rungUsers(), ["owner-m1"]);
  });

  test("a late run (10 minutes after the start) rings, and recalls only on a run 4+ minutes later", async () => {
    meeting("m1", -10);
    assert.deepEqual(await run(), { rung: 1, recalled: 0 });
    assert.equal(world.voip.length, 2);

    // 3 minutes later: still too soon
    world.meetings[0].ringedAt = new Date(Date.now() - 3 * 60_000);
    assert.deepEqual(await run(), { rung: 0, recalled: 0 });

    // 4 minutes after the ring
    world.meetings[0].ringedAt = new Date(Date.now() - 4 * 60_000);
    assert.deepEqual(await run(), { rung: 0, recalled: 1 });
    assert.equal(world.voip.length, 4);
  });

  test("a failing recall ring: the other party still recalled, claimed once", async () => {
    meeting("m1", -6, { ringedAt: new Date(Date.now() - 6 * 60_000) });
    world.failing.add("owner-m1");
    await run();
    await run();
    assert.deepEqual(rungUsers(), ["client-m1"]);
    assert.ok(world.logs.some((line) => line.includes("[room-call] mid=m1 ring failed")));
  });
});
