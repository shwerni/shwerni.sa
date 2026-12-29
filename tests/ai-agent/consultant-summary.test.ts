/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: the consultant's summaries (getConsultantSummary). the month's numbers from
// the database (paid orders like the dues page, completed sessions, published reviews, riyadh month
// bounds), the month's dues equal the dues page's own calculation (getOwnerDues + sumShare), the
// today card's counts, the session consultant only (never another mode), and the model reads no
// number (the kind's fixed line only)
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the world (reset before each test)
// ---------------------------------------------------------------------------------------------
const world = {
  queries: [] as { model: string; args: any }[],
  orderCount: 0,
  meetings: [] as { done: boolean; participants: { attended: boolean }[] }[],
  review: { avg: null as number | null, count: 0 },
  dueOrders: [] as any[],
  blocked: false,
};

const db = {
  order: {
    count: async (args: any) => {
      world.queries.push({ model: "order.count", args });
      return world.orderCount;
    },
    findMany: async (args: any) => {
      world.queries.push({ model: "order.findMany", args });
      return world.dueOrders;
    },
  },
  meeting: {
    findMany: async (args: any) => {
      world.queries.push({ model: "meeting.findMany", args });
      return world.meetings;
    },
  },
  review: {
    aggregate: async (args: any) => {
      world.queries.push({ model: "review.aggregate", args });
      return { _avg: { rate: world.review.avg }, _count: { _all: world.review.count } };
    },
  },
};

stubModule("@/lib/database/db", { __esModule: true, default: db });
stubModule("@/lib/rate-limit", { rateLimit: async () => !world.blocked, getClientIp: async () => "1.2.3.4" });

const { getConsultantMonthDues, getConsultantMonthStats, riyadhMonthRange } = require("@/data/ai-agent/consultant-summary");
const { getOwnerDues, sumShare } = require("@/data/mobile/owner-dues");
const { monthLabel, previousMonth, todaySummary } = require("@/lib/ai-agent/consultant");
const { createAgentTools, toolsForMode } = require("@/lib/ai-agent/tools");
const { AGENT_MODE_TOOLS } = require("@/lib/ai-agent/schemas");
const { SUMMARY_CARD } = require("@/constants/ai-agent/consultant");
const { timeZone } = require("@/utils/date");

// ---------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------
const MY_CID = 7;
const CONSULTANT = { mode: "consultant", userId: "owner-1", name: null, phone: null, guestKey: null, ip: "1.2.3.4", cid: MY_CID };

// a paid order as getOwnerDues reads it
const due = (oid: number, dueAt: string, total: number, commission = 20) => ({
  oid,
  type: "SCHEDULED",
  programId: null,
  created_at: new Date(dueAt),
  due_at: new Date(dueAt),
  payment: { total, originalTotal: total, commission, usedCoupon: null },
  meeting: [{ done: true, participants: [] }],
});

// the in-memory source the tool reads
const calls: { name: string; cid: number; arg: string }[] = [];
const source = (day: any[] = []) => ({
  slots: async () => [],
  day: async (cid: number, date: string) => {
    calls.push({ name: "day", cid, arg: date });
    return day;
  },
  order: async () => null,
  month: async (cid: number, month: string) => {
    calls.push({ name: "month", cid, arg: month });
    return { paidBookings: 3, completedSessions: 2, reviews: 1, averageRating: 5 };
  },
  dues: async (cid: number, month: string) => {
    calls.push({ name: "dues", cid, arg: month });
    return { orders: 3, share: 840.75 };
  },
});

const run = (tools: any, input: unknown) => tools.getConsultantSummary.execute(input, { toolCallId: "t1", messages: [] });
const view = (tools: any, output: unknown) => tools.getConsultantSummary.toModelOutput({ toolCallId: "t1", input: {}, output });

beforeEach(() => {
  world.queries = [];
  world.orderCount = 0;
  world.meetings = [];
  world.review = { avg: null, count: 0 };
  world.dueOrders = [];
  world.blocked = false;
  calls.length = 0;
});

// ---------------------------------------------------------------------------------------------
// the month's numbers
// ---------------------------------------------------------------------------------------------
describe("the month's numbers", () => {
  test("riyadh month bounds, december into january", () => {
    const { start, end } = riyadhMonthRange("2026-12");
    assert.equal(start.toISOString(), "2026-11-30T21:00:00.000Z");
    assert.equal(end.toISOString(), "2026-12-31T21:00:00.000Z");
    assert.equal(previousMonth("2027-01"), "2026-12");
    assert.equal(previousMonth("2026-12"), "2026-11");
    assert.equal(monthLabel("2026-12"), "ديسمبر 2026");
  });

  test("paid orders like the dues page, completed sessions, published reviews; his cid only", async () => {
    world.orderCount = 6;
    world.meetings = [
      { done: true, participants: [] },
      { done: false, participants: [{ attended: true }, { attended: true }] },
      { done: false, participants: [{ attended: true }, { attended: false }] },
      { done: false, participants: [] },
    ];
    world.review = { avg: 4.666, count: 3 };
    const stats = await getConsultantMonthStats(MY_CID, "2026-12");
    assert.deepEqual(stats, { paidBookings: 6, completedSessions: 2, reviews: 3, averageRating: 4.7 });

    const order = world.queries.find((q) => q.model === "order.count")!.args.where;
    assert.deepEqual(
      { cid: order.consultantId, center: order.centerId, paid: order.payment.payment },
      { cid: MY_CID, center: null, paid: "PAID" },
    );
    assert.equal(order.created_at.gte.toISOString(), "2026-11-30T21:00:00.000Z");
    const meeting = world.queries.find((q) => q.model === "meeting.findMany")!.args.where;
    assert.deepEqual(meeting.date, { startsWith: "2026-12-" });
    assert.equal(meeting.orders.consultantId, MY_CID);
    const review = world.queries.find((q) => q.model === "review.aggregate")!.args.where;
    assert.deepEqual({ cid: review.consultantId, status: review.status }, { cid: MY_CID, status: "PUBLISHED" });
  });

  test("no review: no average", async () => {
    assert.equal((await getConsultantMonthStats(MY_CID, "2026-12")).averageRating, null);
  });

  test("the month's dues are the dues page's own rows and share, for that month only", async () => {
    world.dueOrders = [
      due(1, "2026-12-03T10:00:00Z", 300),
      due(2, "2026-12-31T22:30:00Z", 200), // january in riyadh
      due(3, "2026-11-30T22:00:00Z", 150), // december in riyadh
      due(4, "2026-11-20T10:00:00Z", 500),
    ];
    const rows = (await getOwnerDues(MY_CID)).filter((r: any) => r.month === "2026-12");
    const dues = await getConsultantMonthDues(MY_CID, "2026-12");
    assert.deepEqual(dues, { orders: 2, share: sumShare(rows) });
    assert.deepEqual(rows.map((r: any) => r.due.oid).sort(), [1, 3]);
    assert.ok(dues.share > 0);
  });
});

// ---------------------------------------------------------------------------------------------
// the tool
// ---------------------------------------------------------------------------------------------
describe("getConsultantSummary", () => {
  test("the consultant mode's only", () => {
    assert.ok(AGENT_MODE_TOOLS.consultant.includes("getConsultantSummary"));
    for (const mode of ["guest", "client", "other"]) {
      assert.ok(!AGENT_MODE_TOOLS[mode].includes("getConsultantSummary"), mode);
      assert.ok(!("getConsultantSummary" in toolsForMode(createAgentTools(CONSULTANT), mode)), mode);
    }
  });

  test("today: the session cid's sessions today by state and this month's dues", async (t) => {
    // noon in riyadh: at 00:00–00:45 the 00:00 session would still be running
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-15T09:00:00Z") });
    const now = timeZone();
    const day = [
      { oid: 1, clientName: "سارة العتيبي", multiple: false, sessionCount: 1, meetings: [{ mid: "a", session: 1, date: now.date, time: "00:00", duration: 45, done: true, attended: true }] },
      { oid: 2, clientName: "محمد", multiple: false, sessionCount: 1, meetings: [{ mid: "b", session: 1, date: now.date, time: "23:55", duration: 45, done: false, attended: false }] },
    ];
    const tools = createAgentTools(CONSULTANT, { consultant: source(day) });
    const out = await run(tools, { kind: "today" });
    assert.equal(out.note, null);
    assert.equal(out.performance, null);
    assert.equal(out.today.sessions, 2);
    assert.equal(out.today.upcoming, 1);
    assert.equal(out.today.next.clientFirstName, "محمد");
    assert.deepEqual(out.today.dues, { monthLabel: monthLabel(now.date.slice(0, 7)), orders: 3, share: 840.75 });
    assert.deepEqual(
      calls.map((c) => [c.name, c.cid]),
      [
        ["day", MY_CID],
        ["dues", MY_CID],
      ],
    );
  });

  test("performance: this month and last month, from the session cid", async () => {
    const now = timeZone();
    const month = now.date.slice(0, 7);
    const out = await run(createAgentTools(CONSULTANT, { consultant: source() }), { kind: "performance" });
    assert.equal(out.performance.current.label, monthLabel(month));
    assert.equal(out.performance.previous.label, monthLabel(previousMonth(month)));
    assert.equal(out.performance.current.paidBookings, 3);
    assert.deepEqual(calls.map((c) => c.arg).sort(), [month, previousMonth(month)].sort());
    assert.ok(calls.every((c) => c.cid === MY_CID));
  });

  test("the model reads no number: the kind's fixed line only", async () => {
    const tools = createAgentTools(CONSULTANT, { consultant: source() });
    for (const kind of ["today", "performance"]) {
      const value = view(tools, await run(tools, { kind })).value;
      assert.ok(value.instruction.includes(SUMMARY_CARD.line[kind]));
      assert.doesNotMatch(JSON.stringify({ ...value, instruction: "" }), /\d/);
      assert.doesNotMatch(value.instruction.replace(SUMMARY_CARD.line[kind], ""), /\d/);
    }
  });

  test("the daily reads, and no consultant on the session", async () => {
    world.blocked = true;
    const tools = createAgentTools(CONSULTANT, { consultant: source() });
    const out = await run(tools, { kind: "today" });
    assert.equal(out.note, "limit");
    assert.equal(calls.length, 0);
    world.blocked = false;
    const client = await run(createAgentTools({ ...CONSULTANT, mode: "client", cid: null }, { consultant: source() }), { kind: "today" });
    assert.equal(client.today, null);
    assert.equal(calls.length, 0);
  });

  test("today's card counts: missed, completed, and the next one not ended", () => {
    const now = { date: "2026-12-29", time: "15:00" };
    const s = (time: string, status: string) => ({ oid: 1, session: 1, sessionCount: 1, dateLabel: "اليوم", time, timeLabel: time, duration: 45, clientFirstName: `c${time}`, status, actions: [] });
    const t = todaySummary([s("10:00", "completed"), s("12:00", "missed"), s("14:50", "now"), s("18:00", "upcoming")], { orders: 0, share: 0 }, now);
    assert.deepEqual(
      { sessions: t.sessions, completed: t.completed, missed: t.missed, upcoming: t.upcoming, next: t.next.clientFirstName },
      { sessions: 4, completed: 1, missed: 1, upcoming: 2, next: "c14:50" },
    );
  });
});
