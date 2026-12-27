/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: a client's own orders. ownership (the where clause and its in-memory twin), the
// gift payer, the buttons an order allows (one rule for the card and the link checker), the order
// tools (a non-owned order answers exactly like a missing one; no link or token in any output) and
// the link checker route (/shwerni-ai-agent/go/…)
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the world (reset before each test)
// ---------------------------------------------------------------------------------------------
type Stored = { author: string; phone: string; gift: boolean; row: any };

const world = {
  stored: [] as Stored[],
  // the account's verified phone as the database gives it (null: none or unverified)
  ownerPhone: null as string | null,
  client: null as any,
  preview: true,
  blocked: [] as string[],
  rateKeys: [] as string[],
  reads: 0,
};

const realData = require("@/data/ai-agent/orders");
const { timeZone } = require("@/utils/date");
const { addDays, format, parseISO } = require("date-fns");

// the database read: the stored rows through the real ownership rule
const read = (userId: string, oid: number) => {
  world.reads++;
  const owner = { userId, phone: world.ownerPhone };
  const s = world.stored.find((o) => o.row.oid === oid);
  return s && realData.ownsOrder(owner, s) ? { ...s.row, payerOnly: realData.isPayerOnly(owner, s) } : null;
};

// ---------------------------------------------------------------------------------------------
// stand-ins
// ---------------------------------------------------------------------------------------------
stubModule("@/data/ai-agent/orders", {
  ...realData,
  getAgentOrder: async (userId: string, oid: number) => read(userId, oid),
  getAgentOrders: async (userId: string) =>
    world.stored.map((s) => read(userId, s.row.oid)).filter((o) => o && o.paid === "PAID"),
});
stubModule("@/lib/rate-limit", {
  rateLimit: async (key: string) => {
    world.rateKeys.push(key);
    return !world.blocked.some((prefix) => key.startsWith(prefix));
  },
  getClientIp: async () => "1.2.3.4",
});
stubModule("@/lib/ai-agent/preview", { hasPreviewAccess: () => world.preview });
stubModule("@/lib/ai-agent/client", { getAgentClient: async () => world.client });

const { orderActions, orderCards, orderDetails, orderLink, sessionStatus } = require("@/lib/ai-agent/orders");
const { createAgentTools } = require("@/lib/ai-agent/tools");
const { dencryptionDigitsToUrl } = require("@/utils/admin/encryption");
const { NextRequest } = require("next/server");
const { GET } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/go/[action]/[oid]/[session]/route");

// ---------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------
const ME = "user-1";
const MY_PHONE = "966551234567";
const NOW = { date: "2026-12-27", time: "12:00" };

const day = (offset: number, from = NOW.date) => format(addDays(parseISO(from), offset), "yyyy-MM-dd");

const meeting = (over: Partial<any> = {}) => ({
  mid: "m1",
  session: 1,
  date: day(1),
  time: "20:00",
  duration: 60,
  done: false,
  attended: false,
  token: "tok-1",
  ...over,
});

const order = (over: Partial<any> = {}) => ({
  oid: 100,
  gift: false,
  multiple: false,
  sessionCount: 1,
  paid: "PAID",
  payerOnly: false,
  consultant: { cid: 7, name: "أ. نورة", platform: true },
  meetings: [meeting()],
  ...over,
});

const CLIENT = { mode: "client", userId: ME, name: "نورة", phone: MY_PHONE, guestKey: null, ip: "1.2.3.4" };

const run = (tools: any, name: string, input: unknown) => tools[name].execute(input, { toolCallId: "t1", messages: [] });
const view = (tools: any, name: string, input: unknown, output: unknown) =>
  tools[name].toModelOutput({ toolCallId: "t1", input, output });

// no link, token or meeting id anywhere in a value
const SECRET = /tok-|participant|\/meetings|\/sessions\/|https?:|"m1"/;

beforeEach(() => {
  world.stored = [];
  world.ownerPhone = MY_PHONE;
  world.client = CLIENT;
  world.preview = true;
  world.blocked = [];
  world.rateKeys = [];
  world.reads = 0;
});

// ---------------------------------------------------------------------------------------------
// ownership
// ---------------------------------------------------------------------------------------------
describe("ownership", () => {
  test("phoneVariants: every stored format of a saudi mobile, nothing for an invalid one", () => {
    assert.deepEqual(realData.phoneVariants("966551234567").sort(), [
      "+966551234567",
      "00966551234567",
      "0551234567",
      "551234567",
      "966551234567",
    ]);
    assert.deepEqual(realData.phoneVariants("0551234567"), realData.phoneVariants("+966 55 123 4567"));
    assert.deepEqual(realData.phoneVariants("000000000000"), []);
    assert.deepEqual(realData.phoneVariants("971501234567").sort(), ["+971501234567", "00971501234567", "971501234567"]);
  });

  test("the where clause: the user's own orders, plus guest orders and gifts on the verified phone", () => {
    const where = realData.ownedOrderWhere({ userId: ME, phone: MY_PHONE });
    assert.equal(where.OR.length, 3);
    assert.deepEqual(where.OR[0], { author: ME });
    assert.deepEqual(where.OR[1].author, { in: ["temp", ""] });
    assert.ok(where.OR[1].phone.in.includes("+966551234567"));
    assert.equal(where.OR[2].gift, true);
    assert.ok(where.OR[2].phone.in.includes("0551234567"));
  });

  test("the where clause without a verified phone: the user's own orders only", () => {
    assert.deepEqual(realData.ownedOrderWhere({ userId: ME, phone: null }), { OR: [{ author: ME }] });
  });

  test("ownsOrder follows the same rule", () => {
    const owner = { userId: ME, phone: MY_PHONE };
    const own = realData.ownsOrder.bind(null, owner);
    assert.equal(own({ author: ME, phone: "966500000000", gift: false }), true);
    assert.equal(own({ author: "temp", phone: "+966551234567", gift: false }), true);
    assert.equal(own({ author: "", phone: "0551234567", gift: false }), true);
    assert.equal(own({ author: "temp", phone: "+966500000000", gift: false }), false);
    // another account's order on my phone: only a gift for me
    assert.equal(own({ author: "user-2", phone: "+966551234567", gift: false }), false);
    assert.equal(own({ author: "user-2", phone: "+966551234567", gift: true }), true);
    // no verified phone: never a guest order or a gift
    const unverified = { userId: ME, phone: null };
    assert.equal(realData.ownsOrder(unverified, { author: "temp", phone: "+966551234567", gift: false }), false);
    assert.equal(realData.ownsOrder(unverified, { author: "user-2", phone: "+966551234567", gift: true }), false);
  });

  test("isPayerOnly: a gift I paid for someone else, never one for me", () => {
    const owner = { userId: ME, phone: MY_PHONE };
    assert.equal(realData.isPayerOnly(owner, { author: ME, phone: "+966500000000", gift: true }), true);
    assert.equal(realData.isPayerOnly(owner, { author: ME, phone: "+966551234567", gift: true }), false);
    assert.equal(realData.isPayerOnly(owner, { author: ME, phone: "+966500000000", gift: false }), false);
    assert.equal(realData.isPayerOnly(owner, { author: "user-2", phone: "+966551234567", gift: true }), false);
  });
});

// ---------------------------------------------------------------------------------------------
// the buttons (orderLink)
// ---------------------------------------------------------------------------------------------
describe("buttons", () => {
  test("an upcoming paid session: join and the consultant's page", () => {
    const o = order();
    assert.deepEqual(orderActions(o, 1, NOW), ["join", "consultant"]);
    assert.equal(orderLink(o, "join", 1, NOW), "/meetings/m1?participant=tok-1");
    assert.equal(orderLink(o, "consultant", 1, NOW), "/consultants/7");
  });

  test("a session running now can be joined; a passed one can't", () => {
    // 5 minutes before the start to 35 after it
    const running = order({ meetings: [meeting({ date: NOW.date, time: "11:30" })] });
    assert.equal(sessionStatus(running.meetings[0], NOW), "now");
    assert.ok(orderActions(running, 1, NOW).includes("join"));
    assert.equal(sessionStatus(meeting({ date: NOW.date, time: "12:04" }), NOW), "now");
    assert.equal(sessionStatus(meeting({ date: NOW.date, time: "12:06" }), NOW), "upcoming");
    const passed = order({ meetings: [meeting({ date: day(-1), done: true })] });
    assert.equal(orderLink(passed, "join", 1, NOW), null);
  });

  test("a missed session: no join and no review", () => {
    const missed = order({ meetings: [meeting({ date: day(-1), done: false, attended: false })] });
    assert.equal(sessionStatus(missed.meetings[0], NOW), "missed");
    assert.deepEqual(orderActions(missed, 1, NOW), ["consultant"]);
  });

  test("review: a completed session within 10 days only", () => {
    const recent = order({ meetings: [meeting({ date: day(-10), done: true })] });
    assert.ok(orderActions(recent, 1, NOW).includes("review"));
    assert.equal(orderLink(recent, "review", 1, NOW), "/consultants/7#add-review");
    const attended = order({ meetings: [meeting({ date: day(-2), attended: true })] });
    assert.ok(orderActions(attended, 1, NOW).includes("review"));
    const old = order({ meetings: [meeting({ date: day(-11), done: true })] });
    assert.equal(orderLink(old, "review", 1, NOW), null);
  });

  test("a refunded order and a gift the client only paid for have no buttons", () => {
    assert.deepEqual(orderActions(order({ paid: "REFUND" }), 1, NOW), []);
    const payer = order({ gift: true, payerOnly: true, meetings: [meeting({ date: day(-1), done: true })] });
    assert.deepEqual(orderActions(payer, 1, NOW), []);
    assert.deepEqual(orderActions(order({ gift: true, payerOnly: true }), 1, NOW), []);
  });

  test("a center's consultant: no page and no review", () => {
    const o = order({ consultant: { cid: 7, name: "x", platform: false }, meetings: [meeting({ date: day(-1), done: true })] });
    assert.deepEqual(orderActions(o, 1, NOW), []);
  });

  test("join needs the client's token", () => {
    assert.equal(orderLink(order({ meetings: [meeting({ token: null })] }), "join", 1, NOW), null);
  });

  test("nextSession: a package with sessions not booked yet, the sessions page's url", () => {
    const pack = order({ multiple: true, sessionCount: 4, meetings: [meeting({ date: day(-3), done: true })] });
    assert.ok(orderActions(pack, 1, NOW).includes("nextSession"));
    // the sessions page's own token (salted, so read back rather than compared)
    const link = orderLink(pack, "nextSession", 1, NOW);
    const [, token, next] = /^\/sessions\/([^?]+)\?session=(\d+)$/.exec(link) ?? [];
    assert.equal(dencryptionDigitsToUrl(token), 100);
    assert.equal(next, "2");
    const full = order({
      multiple: true,
      sessionCount: 2,
      meetings: [meeting({ date: day(-3), done: true }), meeting({ mid: "m2", session: 2 })],
    });
    assert.equal(orderLink(full, "nextSession", 2, NOW), null);
  });

  test("a button of another session checks that session", () => {
    const pack = order({
      multiple: true,
      sessionCount: 3,
      meetings: [meeting({ date: day(-3), done: true }), meeting({ mid: "m2", session: 2 })],
    });
    assert.equal(orderLink(pack, "join", 1, NOW), null);
    assert.equal(orderLink(pack, "join", 2, NOW), "/meetings/m2?participant=tok-1");
    assert.equal(orderLink(pack, "join", 3, NOW), null);
  });

  test("the cards: upcoming first (soonest first), then the latest, at most 3", () => {
    const cards = orderCards(
      [
        order({ oid: 1, meetings: [meeting({ date: day(-30), done: true })] }),
        order({ oid: 2, meetings: [meeting({ date: day(5) })] }),
        order({ oid: 3, meetings: [meeting({ date: day(-2), done: true })] }),
        order({ oid: 4, meetings: [meeting({ date: day(1) })] }),
        order({ oid: 5, meetings: [] }),
      ],
      NOW,
    );
    assert.deepEqual(cards.map((c: any) => c.oid), [4, 2, 3]);
    assert.equal(cards[0].dateLabel, "بكرة");
  });

  test("a package's brief is about its next session, with the sessions left", () => {
    const pack = order({
      multiple: true,
      sessionCount: 4,
      meetings: [meeting({ date: day(-3), done: true }), meeting({ mid: "m2", session: 2, date: day(2) })],
    });
    const details = orderDetails(pack, NOW);
    assert.equal(details.found, true);
    assert.equal(details.order.session, 2);
    assert.equal(details.order.status, "upcoming");
    assert.equal(details.order.sessionsLeft, 3);
  });
});

// ---------------------------------------------------------------------------------------------
// the tools
// ---------------------------------------------------------------------------------------------
describe("order tools", () => {
  const mine = (row: any): Stored => ({ author: ME, phone: MY_PHONE, gift: row.gift, row });
  const source = {
    list: async (userId: string) => world.stored.map((s) => read(userId, s.row.oid)).filter(Boolean),
    one: async (userId: string, oid: number) => read(userId, oid),
  };
  const today = () => timeZone().date;

  test("another account's order answers exactly like a missing one", async () => {
    world.stored = [
      { author: "user-2", phone: "+966500000000", gift: false, row: order({ oid: 200, meetings: [meeting({ date: day(1, today()) })] }) },
    ];
    const tools = createAgentTools(CLIENT, { orders: source });
    const other = await run(tools, "getMyOrder", { oid: 200 });
    const missing = await run(tools, "getMyOrder", { oid: 999 });
    assert.deepEqual(other, { found: false, reason: "not_found" });
    assert.deepEqual(other, missing);
    assert.deepEqual(
      await view(tools, "getMyOrder", { oid: 200 }, other),
      await view(tools, "getMyOrder", { oid: 999 }, missing),
    );
  });

  test("an own order: the brief and its buttons, never a link or a token", async () => {
    world.stored = [mine(order({ oid: 300, meetings: [meeting({ date: day(1, today()) })] }))];
    const tools = createAgentTools(CLIENT, { orders: source });
    const out = await run(tools, "getMyOrder", { oid: 300 });
    assert.equal(out.found, true);
    assert.deepEqual(out.actions, ["join", "consultant"]);
    assert.doesNotMatch(JSON.stringify(out), SECRET);
    const model = await view(tools, "getMyOrder", { oid: 300 }, out);
    assert.doesNotMatch(JSON.stringify(model), SECRET);
    assert.deepEqual(model.value.buttons, ["دخول الجلسة", "صفحة المستشار"]);

    const list = await run(tools, "getMyOrders", {});
    assert.deepEqual(list.orders.map((o: any) => o.oid), [300]);
    assert.doesNotMatch(JSON.stringify(list), SECRET);
    assert.doesNotMatch(JSON.stringify(await view(tools, "getMyOrders", {}, list)), SECRET);
  });

  test("a gift the client paid for: the brief, no buttons", async () => {
    world.stored = [
      { author: ME, phone: "+966500000000", gift: true, row: order({ oid: 400, gift: true, meetings: [meeting({ date: day(1, today()) })] }) },
    ];
    const out = await run(createAgentTools(CLIENT, { orders: source }), "getMyOrder", { oid: 400 });
    assert.equal(out.found, true);
    assert.equal(out.order.gift, true);
    assert.deepEqual(out.actions, []);
  });

  test("a gift for the client, booked from another account: its buttons", async () => {
    world.stored = [
      { author: "user-2", phone: "0551234567", gift: true, row: order({ oid: 401, gift: true, meetings: [meeting({ date: day(1, today()) })] }) },
    ];
    const out = await run(createAgentTools(CLIENT, { orders: source }), "getMyOrder", { oid: 401 });
    assert.ok(out.actions.includes("join"));
  });

  test("not a signed-in client: nothing is read", async () => {
    world.stored = [mine(order({ oid: 300 }))];
    for (const mode of ["guest", "consultant", "other"]) {
      const tools = createAgentTools({ ...CLIENT, mode, userId: mode === "guest" ? null : ME }, { orders: source });
      assert.deepEqual(await run(tools, "getMyOrder", { oid: 300 }), { found: false, reason: "not_found" });
      assert.deepEqual(await run(tools, "getMyOrders", {}), { orders: [], note: null });
    }
    assert.equal(world.reads, 0);
  });

  test("the daily lookups: counted per user, over them nothing is read", async () => {
    world.stored = [mine(order({ oid: 300 }))];
    const tools = createAgentTools(CLIENT, { orders: source });
    await run(tools, "getMyOrders", {});
    assert.deepEqual(world.rateKeys, [`ai-agent:orders:${ME}`]);

    world.blocked = ["ai-agent:orders:"];
    world.reads = 0;
    assert.deepEqual(await run(tools, "getMyOrder", { oid: 300 }), { found: false, reason: "limit" });
    assert.deepEqual(await run(tools, "getMyOrders", {}), { orders: [], note: "limit" });
    assert.equal(world.reads, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// the link checker
// ---------------------------------------------------------------------------------------------
describe("link checker", () => {
  const go = (action: string, oid: string, session = "1") =>
    GET(new NextRequest(`https://shwerni.sa/shwerni-ai-agent/go/${action}/${oid}/${session}`), {
      params: Promise.resolve({ action, oid, session }),
    });

  const upcoming = () => order({ oid: 500, meetings: [meeting({ date: day(1, timeZone().date) })] });

  test("an own order's allowed button: a no-store, no-referrer redirect", async () => {
    world.stored = [{ author: ME, phone: MY_PHONE, gift: false, row: upcoming() }];
    const res = await go("join", "500");
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "https://shwerni.sa/meetings/m1?participant=tok-1");
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
    assert.ok(world.rateKeys.includes(`ai-agent:orders:${ME}`));
  });

  test("another account's order, a missing one and a button not allowed now: the same 404", async () => {
    world.stored = [
      { author: "user-2", phone: "+966500000000", gift: false, row: { ...upcoming(), oid: 501 } },
      { author: ME, phone: MY_PHONE, gift: false, row: upcoming() },
    ];
    for (const [action, oid] of [["join", "501"], ["join", "999"], ["review", "500"], ["nextSession", "500"]]) {
      const res = await go(action, oid);
      assert.equal(res.status, 404, `${action} ${oid}`);
      assert.equal(res.headers.get("location"), null);
    }
  });

  test("bad params, no preview, another mode: 404 without reading", async () => {
    world.stored = [{ author: ME, phone: MY_PHONE, gift: false, row: upcoming() }];
    for (const [action, oid, session] of [["cancel", "500", "1"], ["join", "abc", "1"], ["join", "500", "0"], ["join", "0500", "1"], ["join", "1234567890", "1"]]) {
      assert.equal((await go(action, oid, session)).status, 404, `${action} ${oid} ${session}`);
    }
    world.preview = false;
    assert.equal((await go("join", "500")).status, 404);
    world.preview = true;
    world.client = { ...CLIENT, mode: "consultant" };
    assert.equal((await go("join", "500")).status, 404);
    assert.equal(world.reads, 0);
  });

  test("signed out: to the sign in, back to the agent", async () => {
    world.client = { ...CLIENT, mode: "guest", userId: null };
    const res = await go("join", "500");
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "https://shwerni.sa/login?callbackUrl=%2Fshwerni-ai-agent");
    assert.equal(world.reads, 0);
  });

  test("signed in after the redirect: the same link still checks ownership", async () => {
    world.stored = [{ author: ME, phone: MY_PHONE, gift: false, row: upcoming() }];
    world.client = { ...CLIENT, mode: "guest", userId: null };
    assert.equal((await go("join", "500")).status, 303);
    assert.equal(world.reads, 0);

    // back signed in as another account (another phone): the order is read, and it is a 404
    world.client = { ...CLIENT, userId: "user-2", phone: "966559999999" };
    world.ownerPhone = "966559999999";
    const other = await go("join", "500");
    assert.equal(other.status, 404);
    assert.equal(other.headers.get("location"), null);
    assert.equal(world.reads, 1);

    // as the owner: the redirect
    world.client = CLIENT;
    world.ownerPhone = MY_PHONE;
    assert.equal((await go("join", "500")).status, 303);
    assert.equal(world.reads, 2);
  });

  test("over the daily lookups: 429 without reading", async () => {
    world.stored = [{ author: ME, phone: MY_PHONE, gift: false, row: upcoming() }];
    world.blocked = ["ai-agent:orders:"];
    assert.equal((await go("join", "500")).status, 429);
    assert.equal(world.reads, 0);
  });
});
