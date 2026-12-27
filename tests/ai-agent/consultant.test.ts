/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: the consultant mode, read-only. the database reads scoped to the session cid
// (a fake prisma that answers by its where clause), the tools (another consultant's order answers
// exactly like a missing one; no link, token or phone in any output; the day range and the daily
// reads), the timeline's states, the buttons (one rule for the card and the link checker) and the
// link checker's consultant buttons (cjoin, cchat: his login only, never the link alone)
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the world (reset before each test)
// ---------------------------------------------------------------------------------------------
type StoredMeeting = { mid: string; session: number; date: string; time: string; duration: string; done: boolean; participants: { attended: boolean }[] };
type StoredOrder = { cid: number; oid: number; name: string; phone: string; session: "ONCE" | "MULTIPLE"; sessionCount: number; paid: string; meetings: StoredMeeting[] };

const world = {
  orders: [] as StoredOrder[],
  // what the weekly times query answers
  slotRows: [] as { time: string; booked: boolean; held: boolean }[],
  // every database call: the model and its where (or the raw query's values)
  queries: [] as { model: string; where?: any; values?: unknown[] }[],
  client: null as any,
  preview: true,
  blocked: [] as string[],
  rateKeys: [] as string[],
};

// the fake prisma: answers by the where clause the data functions send
const db = {
  meeting: {
    findMany: async ({ where }: any) => {
      world.queries.push({ model: "meeting", where });
      return world.orders
        .filter((o) => o.cid === where.orders.consultantId && o.paid === where.orders.payment.payment)
        .flatMap((o) =>
          o.meetings
            .filter((m) => m.date === where.date)
            .map((m) => ({ ...m, orders: { oid: o.oid, name: o.name, session: o.session, sessionCount: o.sessionCount } })),
        );
    },
  },
  order: {
    findFirst: async ({ where }: any) => {
      world.queries.push({ model: "order", where });
      const o = world.orders.find(
        (x) => x.oid === where.oid && x.cid === where.consultantId && x.paid === where.payment.payment,
      );
      return o ? { oid: o.oid, name: o.name, session: o.session, sessionCount: o.sessionCount, meeting: o.meetings } : null;
    },
  },
  // one date's own times: the timeline tells the model when the date has them (none here)
  consultantDayOverride: {
    findUnique: async ({ where }: any) => {
      world.queries.push({ model: "dayOverride", where });
      return null;
    },
  },
  $queryRaw: async (_strings: TemplateStringsArray, ...values: unknown[]) => {
    world.queries.push({ model: "raw", values });
    return world.slotRows;
  },
};

// ---------------------------------------------------------------------------------------------
// stand-ins
// ---------------------------------------------------------------------------------------------
stubModule("@/lib/database/db", { __esModule: true, default: db });
stubModule("@/lib/rate-limit", {
  rateLimit: async (key: string) => {
    world.rateKeys.push(key);
    return !world.blocked.some((prefix) => key.startsWith(prefix));
  },
  getClientIp: async () => "1.2.3.4",
});
stubModule("@/lib/ai-agent/preview", { hasPreviewAccess: () => world.preview });
stubModule("@/lib/ai-agent/client", { getAgentClient: async () => world.client });

const { consultantLink, daySlots, daySessions, dbConsultantSource, inConsultantRange, clientFirstName } = require("@/lib/ai-agent/consultant");
const { createAgentTools, toolsForMode } = require("@/lib/ai-agent/tools");
const { AGENT_MODE_TOOLS, AGENT_TOOL_SCHEMAS } = require("@/lib/ai-agent/schemas");
const { CONSULTANT_HELP, DASHBOARD_LINKS } = require("@/constants/ai-agent/consultant");
const { timeZone } = require("@/utils/date");
const { addDays, format, parseISO } = require("date-fns");
const { NextRequest } = require("next/server");
const { GET } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/go/[action]/[oid]/[session]/route");

// ---------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------
const ME = "owner-1";
const MY_CID = 12;
const OTHER_CID = 34;
const CONSULTANT = { mode: "consultant", userId: ME, name: null, phone: null, guestKey: null, ip: "1.2.3.4", cid: MY_CID };

// a riyadh day relative to today
const day = (offset: number, from = timeZone().date) => format(addDays(parseISO(from), offset), "yyyy-MM-dd");

const meeting = (over: Partial<StoredMeeting> = {}): StoredMeeting => ({
  mid: "m1",
  session: 1,
  date: day(1),
  time: "20:00",
  duration: "45",
  done: false,
  participants: [],
  ...over,
});

const order = (over: Partial<StoredOrder> = {}): StoredOrder => ({
  cid: MY_CID,
  oid: 500,
  name: "سارة العتيبي",
  phone: "966551234567",
  session: "ONCE",
  sessionCount: 1,
  paid: "PAID",
  meetings: [meeting()],
  ...over,
});

const run = (tools: any, name: string, input: unknown) => tools[name].execute(input, { toolCallId: "t1", messages: [] });
const view = (tools: any, name: string, input: unknown, output: unknown) =>
  tools[name].toModelOutput({ toolCallId: "t1", input, output });

// no link, token, meeting id, phone or full name anywhere in a value
const SECRET = /https?:|\/meetings|\/dashboard\/chats|participant|"m1"|966551234567|العتيبي/;

const tools = () => createAgentTools(CONSULTANT);

beforeEach(() => {
  world.orders = [];
  world.slotRows = [];
  world.queries = [];
  world.client = CONSULTANT;
  world.preview = true;
  world.blocked = [];
  world.rateKeys = [];
});

// ---------------------------------------------------------------------------------------------
// the database reads
// ---------------------------------------------------------------------------------------------
describe("consultant reads", () => {
  test("every query is scoped to the cid it is given, paid orders only", async () => {
    world.orders = [order(), order({ cid: OTHER_CID, oid: 501, meetings: [meeting({ mid: "m2" })] })];

    const dayRows = await dbConsultantSource.day(MY_CID, day(1));
    assert.deepEqual(dayRows.map((r: any) => r.oid), [500]);
    assert.equal(world.queries[0].where.orders.consultantId, MY_CID);
    assert.equal(world.queries[0].where.orders.payment.payment, "PAID");

    assert.equal(await dbConsultantSource.order(MY_CID, 501), null);
    assert.deepEqual(world.queries[1].where, { oid: 501, consultantId: MY_CID, payment: { payment: "PAID" } });
    assert.equal((await dbConsultantSource.order(MY_CID, 500)).oid, 500);

    // the times come from dayTimes (a nested sql fragment): his cid is in it
    await dbConsultantSource.slots(MY_CID, day(1));
    const values = world.queries[3].values!.flatMap((v: any) => (v && typeof v === "object" && "values" in v ? v.values : [v]));
    assert.ok(values.includes(MY_CID));
    assert.ok(!values.includes(OTHER_CID));
  });

  test("an unpaid order of his is never read", async () => {
    world.orders = [order({ paid: "NEW" })];
    assert.equal(await dbConsultantSource.order(MY_CID, 500), null);
    assert.deepEqual(await dbConsultantSource.day(MY_CID, day(1)), []);
  });
});

// ---------------------------------------------------------------------------------------------
// the tools
// ---------------------------------------------------------------------------------------------
describe("consultant tools", () => {
  test("the consultant mode gets the five reads and no booking or client tool", () => {
    const names = Object.keys(toolsForMode(tools(), "consultant")).sort();
    assert.deepEqual(names, [...AGENT_MODE_TOOLS.consultant].sort());
    for (const name of ["getDayTimings", "getDayOrders", "getOrderLinks", "getDashboardLinks", "consultantHelp"])
      assert.ok(names.includes(name), name);
    for (const name of ["prepareBooking", "searchConsultants", "getMyOrder", "showSignIn"]) assert.ok(!names.includes(name), name);
    for (const mode of ["guest", "client", "other"])
      for (const name of ["getDayTimings", "getDayOrders", "getOrderLinks"])
        assert.ok(!(AGENT_MODE_TOOLS as any)[mode].includes(name), `${mode} ${name}`);
  });

  test("another consultant's order answers exactly like a missing one", async () => {
    world.orders = [order({ cid: OTHER_CID, oid: 501 })];
    const other = await run(tools(), "getOrderLinks", { oid: 501 });
    const missing = await run(tools(), "getOrderLinks", { oid: 999 });
    assert.deepEqual(other, { found: false, reason: "not_found" });
    assert.deepEqual(other, missing);
    assert.deepEqual(view(tools(), "getOrderLinks", { oid: 501 }, other), view(tools(), "getOrderLinks", { oid: 999 }, missing));
  });

  test("his own order: the sessions and buttons, the first name only, never a link, token or phone", async () => {
    world.orders = [
      order({
        session: "MULTIPLE",
        sessionCount: 4,
        meetings: [meeting({ mid: "m0", session: 1, date: day(-7), done: true }), meeting({ session: 2 })],
      }),
    ];
    const output = await run(tools(), "getOrderLinks", { oid: 500 });
    assert.equal(output.found, true);
    assert.equal(output.clientFirstName, "سارة");
    assert.deepEqual(output.sessions.map((s: any) => [s.session, s.status, s.actions]), [
      [1, "completed", ["cchat"]],
      [2, "upcoming", ["cjoin", "cchat"]],
    ]);
    assert.ok(AGENT_TOOL_SCHEMAS.getOrderLinks.output.safeParse(output).success);
    assert.ok(!SECRET.test(JSON.stringify(output)));
    assert.ok(!SECRET.test(JSON.stringify(view(tools(), "getOrderLinks", { oid: 500 }, output))));
  });

  test("a day's sessions and timeline: his own, by time, valid outputs without secrets", async () => {
    world.orders = [
      order({ oid: 500, meetings: [meeting({ time: "20:00" })] }),
      order({ oid: 502, name: "محمد", meetings: [meeting({ mid: "m3", time: "18:00" })] }),
      order({ cid: OTHER_CID, oid: 501, meetings: [meeting({ mid: "m2", time: "19:00" })] }),
    ];
    world.slotRows = [
      { time: "18:00", booked: true, held: false },
      { time: "19:00", booked: false, held: false },
      { time: "20:00", booked: true, held: false },
    ];
    const orders = await run(tools(), "getDayOrders", { date: day(1) });
    assert.deepEqual(orders.orders.map((o: any) => o.oid), [502, 500]);
    assert.ok(AGENT_TOOL_SCHEMAS.getDayOrders.output.safeParse(orders).success);
    assert.ok(!SECRET.test(JSON.stringify(orders)));

    const timings = await run(tools(), "getDayTimings", { date: day(1) });
    assert.deepEqual(timings.slots.map((s: any) => [s.time, s.state]), [
      ["18:00", "booked"],
      ["19:00", "free"],
      ["20:00", "booked"],
    ]);
    // whether the date has its own times: his row of that date only
    assert.equal(timings.ownTimes, false);
    assert.deepEqual(world.queries.find((q) => q.model === "dayOverride")!.where, {
      consultantId_date: { consultantId: MY_CID, date: day(1) },
    });
    assert.ok(AGENT_TOOL_SCHEMAS.getDayTimings.output.safeParse(timings).success);
    assert.ok(!SECRET.test(JSON.stringify(view(tools(), "getDayTimings", { date: day(1) }, timings))));
  });

  test("only today up to 30 days ahead; outside it (or no such day) nothing is read", async () => {
    for (const date of [day(-1), day(31), "2026-02-30"]) {
      assert.equal((await run(tools(), "getDayTimings", { date })).note, "out_of_range", date);
      assert.equal((await run(tools(), "getDayOrders", { date })).note, "out_of_range", date);
    }
    assert.equal(world.queries.length, 0);
    assert.equal((await run(tools(), "getDayOrders", { date: day(30) })).note, null);
    assert.equal((await run(tools(), "getDayOrders", { date: day(0) })).note, null);
  });

  test("not the consultant mode, or no cid: nothing is read", async () => {
    world.orders = [order()];
    for (const client of [
      { ...CONSULTANT, mode: "client" },
      { ...CONSULTANT, cid: null },
      { ...CONSULTANT, userId: null },
      null,
    ]) {
      const t = createAgentTools(client);
      assert.equal((await run(t, "getOrderLinks", { oid: 500 })).found, false);
      assert.equal((await run(t, "getDayOrders", { date: day(1) })).orders.length, 0);
      assert.equal((await run(t, "getDayTimings", { date: day(1) })).slots.length, 0);
    }
    assert.equal(world.queries.length, 0);
  });

  test("the daily reads: counted per account, over them nothing is read", async () => {
    world.orders = [order()];
    await run(tools(), "getOrderLinks", { oid: 500 });
    assert.ok(world.rateKeys.includes(`ai-agent:consultant:${ME}`));
    world.blocked = ["ai-agent:consultant:"];
    world.queries = [];
    assert.deepEqual(await run(tools(), "getOrderLinks", { oid: 500 }), { found: false, reason: "limit" });
    assert.equal((await run(tools(), "getDayOrders", { date: day(1) })).note, "limit");
    assert.equal((await run(tools(), "getDayTimings", { date: day(1) })).note, "limit");
    assert.equal(world.queries.length, 0);
  });

  test("dashboard links and help: every page and topic resolves to a dashboard path", async () => {
    const all = await run(tools(), "getDashboardLinks", { keys: Object.keys(DASHBOARD_LINKS).slice(0, 4) });
    assert.ok(AGENT_TOOL_SCHEMAS.getDashboardLinks.output.safeParse(all).success);
    for (const link of Object.values(DASHBOARD_LINKS) as { url: string }[]) assert.match(link.url, /^\/dashboard(\/[a-z]+)?$/);
    for (const topic of Object.keys(CONSULTANT_HELP)) {
      const help = await run(tools(), "consultantHelp", { topic });
      assert.ok(AGENT_TOOL_SCHEMAS.consultantHelp.output.safeParse(help).success, topic);
      assert.ok(help.link.url.startsWith("/dashboard"), topic);
    }
    // the profile is a link only: no tool writes it
    const profile = await run(tools(), "getDashboardLinks", { keys: ["profile"] });
    assert.deepEqual(profile.links, [{ key: "profile", label: "ملفك الشخصي", url: "/dashboard" }]);
  });
});

// ---------------------------------------------------------------------------------------------
// the timeline's states and the buttons (pure, at a fixed riyadh now)
// ---------------------------------------------------------------------------------------------
describe("states and buttons", () => {
  const NOW = { date: "2026-12-27", time: "12:04" };
  const row = (over: any = {}) => ({
    oid: 500,
    clientName: "سارة العتيبي",
    multiple: false,
    sessionCount: 1,
    meetings: [{ mid: "m1", session: 1, date: NOW.date, time: "12:00", duration: 45, done: false, attended: false }],
    ...over,
  });

  test("passed earlier today, the running session current, booked, held, free; a session off the weekly times shows too", () => {
    const sessions = daySessions(
      [row(), row({ oid: 501, meetings: [{ mid: "m2", session: 1, date: NOW.date, time: "15:15", duration: 45, done: false, attended: false }] })],
      NOW.date,
      NOW,
    );
    const slots = daySlots(
      [
        { time: "10:00", booked: false, held: false },
        { time: "12:00", booked: true, held: false },
        { time: "16:00", booked: false, held: true },
        { time: "18:00", booked: false, held: false },
      ],
      sessions,
      NOW.date,
      NOW,
    );
    assert.deepEqual(slots.map((s: any) => [s.time, s.state, s.current]), [
      ["10:00", "passed", false],
      ["12:00", "booked", true],
      ["15:15", "booked", false],
      ["16:00", "held", false],
      ["18:00", "free", false],
    ]);
    assert.equal(slots[1].label, "12:00 مساءً");
  });

  test("cjoin while upcoming or running, cchat for any of his sessions, nothing for another session", () => {
    const now = row();
    assert.equal(consultantLink(now, "cjoin", 1, NOW), "/meetings/m1");
    assert.equal(consultantLink(now, "cchat", 1, NOW), "/dashboard/chats/m1");
    assert.equal(consultantLink(now, "cjoin", 1, { date: NOW.date, time: "13:00" }), null);
    assert.equal(consultantLink(now, "cchat", 1, { date: NOW.date, time: "13:00" }), "/dashboard/chats/m1");
    assert.equal(consultantLink(now, "cjoin", 2, NOW), null);
    assert.equal(consultantLink(now, "cchat", 2, NOW), null);
  });

  test("the range and the first name", () => {
    assert.equal(inConsultantRange("2026-12-27", NOW), true);
    assert.equal(inConsultantRange("2027-01-26", NOW), true);
    assert.equal(inConsultantRange("2027-01-27", NOW), false);
    assert.equal(inConsultantRange("2026-12-26", NOW), false);
    assert.equal(clientFirstName("  سارة   العتيبي "), "سارة");
    assert.equal(clientFirstName(" "), "العميل");
  });
});

// ---------------------------------------------------------------------------------------------
// the link checker: the consultant's buttons
// ---------------------------------------------------------------------------------------------
describe("link checker: cjoin and cchat", () => {
  const go = (action: string, oid: string, session = "1") =>
    GET(new NextRequest(`https://shwerni.sa/shwerni-ai-agent/go/${action}/${oid}/${session}`), {
      params: Promise.resolve({ action, oid, session }),
    });

  test("his own order: the meeting page (no token) and the chat, no-store and no-referrer", async () => {
    world.orders = [order()];
    const join = await go("cjoin", "500");
    assert.equal(join.status, 303);
    assert.equal(join.headers.get("location"), "https://shwerni.sa/meetings/m1");
    assert.equal(join.headers.get("cache-control"), "no-store");
    assert.equal(join.headers.get("referrer-policy"), "no-referrer");
    const chat = await go("cchat", "500");
    assert.equal(chat.headers.get("location"), "https://shwerni.sa/dashboard/chats/m1");
    assert.ok(world.rateKeys.includes(`ai-agent:consultant:${ME}`));
  });

  test("another consultant's order, a missing one, a passed join: the same 404", async () => {
    world.orders = [
      order({ cid: OTHER_CID, oid: 501 }),
      order({ oid: 502, meetings: [meeting({ date: day(-2) })] }),
    ];
    for (const [action, oid] of [["cjoin", "501"], ["cchat", "501"], ["cjoin", "999"], ["cjoin", "502"]]) {
      const res = await go(action, oid);
      assert.equal(res.status, 404, `${action} ${oid}`);
      assert.equal(res.headers.get("location"), null);
    }
    // the read used his own cid, never one from the link
    assert.ok(world.queries.filter((q) => q.model === "order").every((q) => q.where.consultantId === MY_CID));
  });

  test("a link alone is never consultant access: a client, another account or no cid get 404 without reading", async () => {
    world.orders = [order()];
    for (const client of [
      { ...CONSULTANT, mode: "client", cid: null },
      { ...CONSULTANT, mode: "other", cid: null },
      { ...CONSULTANT, cid: null },
    ]) {
      world.client = client;
      assert.equal((await go("cjoin", "500")).status, 404, client.mode);
    }
    // and the consultant can't use a client's button
    world.client = CONSULTANT;
    assert.equal((await go("join", "500")).status, 404);
    assert.equal(world.queries.length, 0);
  });

  test("signed out: to the sign in without reading; over the daily reads: 429 without reading", async () => {
    world.orders = [order()];
    world.client = { mode: "guest", userId: null, name: null, phone: null, guestKey: null, ip: "1.2.3.4", cid: null };
    const res = await go("cjoin", "500");
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "https://shwerni.sa/login?callbackUrl=%2Fshwerni-ai-agent");
    world.client = CONSULTANT;
    world.blocked = ["ai-agent:consultant:"];
    assert.equal((await go("cjoin", "500")).status, 429);
    assert.equal(world.queries.length, 0);
  });
});
