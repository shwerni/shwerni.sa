/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: the booking tools and the confirm endpoint's logic with the database, the
// quote and Pay stubbed. Pay itself runs as a stand-in that throws next's real redirect(), so the
// payment link capture breaks this test if next changes how a redirect carries its url
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the world (reset before each test)
// ---------------------------------------------------------------------------------------------
type Draft = {
  id: string;
  userId: string | null;
  guestKey: string | null;
  cid: number;
  date: string;
  time: string;
  duration: number;
  method: "visaMoyasar" | "tabby";
  couponCode: string | null;
  base: number;
  cost: number;
  total: number;
  state: "OPEN" | "CONFIRMING" | "LINKED" | "FAILED";
  paymentUrl: string | null;
  expiresAt: Date;
  linkedAt: Date | null;
  name?: string;
  phone?: string;
  failure?: string;
};

const world = {
  consultants: new Map<number, string>(),
  // free times by "cid|date"
  times: new Map<string, string[]>(),
  // slots taken right now ("cid|date|time")
  taken: new Set<string>(),
  ownOrders: [] as number[],
  lastExcept: [] as number[],
  quote: null as any,
  quoteCalls: [] as any[],
  payments: ["visaMoyasar", "tabby"] as string[],
  allowed: true,
  rateKeys: [] as string[],
  // the limiter's counter can't answer, even after its retry: rateLimit answers as the real one
  // does (open unless failClosed), moneyRateLimit "unavailable"
  limiterDown: false,
  rateOptions: [] as { key: string; failClosed: boolean; money: boolean }[],
  drafts: new Map<string, Draft>(),
  created: [] as any[],
  pay: (form: any): any => {
    void form;
    return undefined;
  },
  payForms: [] as any[],
  session: null as null | Session,
  // platform consultant ids by user id
  consultantOf: new Map<string, number>(),
  // the order read back after Pay: what it finds, and how it was asked
  orderIds: [] as number[] | Error,
  orderReads: [] as any[],
};

type Session = { id: string; name: string; phone: string; role: string };

// the signed-in client every booking test starts with
const SIGNED_IN: Session = { id: "u1", name: "نورة", phone: "966551234567", role: "USER" };

const { redirect } = require("next/navigation");

const okQuote = (over: any = {}) => ({
  state: true,
  finance: { payments: world.payments, commission: 60, couponEnabled: true, tax: 15 },
  base: 200,
  campaign: null,
  discountPercent: 0,
  coupon: null,
  couponError: null,
  couponReason: null,
  cost: 200,
  total: 230,
  ...over,
});

// ---------------------------------------------------------------------------------------------
// stand-ins
// ---------------------------------------------------------------------------------------------
stubModule("@/data/ai-agent/consultants", {
  getAgentBookableConsultant: async (cid: number) =>
    world.consultants.has(cid) ? { cid, name: world.consultants.get(cid) } : null,
});
stubModule("@/data/consultant", {
  getConsultantAvailableTimes: async (cid: number, date: string) => {
    const times = (world.times.get(`${cid}|${date}`) ?? []).filter((t) => !world.taken.has(`${cid}|${date}|${t}`));
    return { night: times };
  },
});
stubModule("@/data/booking/slots", {
  isBookableSlot: async (cid: number, date: string, time: string, except: number[] = []) => {
    world.lastExcept = except;
    return (world.times.get(`${cid}|${date}`) ?? []).includes(time) && !world.taken.has(`${cid}|${date}|${time}`);
  },
});
stubModule("@/data/event", {
  resolveConsultantPricing: async () => ({ durations: [30, 60], cost: { "30": 200, "60": 350 } }),
});
stubModule("@/data/admin/settings/finance", {
  getFinanceConfig: async () => ({ payments: world.payments, tax: 15 }),
});
stubModule("@/data/ai-agent/drafts", {
  ownUnpaidOrders: async () => world.ownOrders,
  createAgentDraft: async (data: any) => {
    world.created.push(data);
    const id = `d${world.created.length}`;
    world.drafts.set(id, { id, state: "OPEN", paymentUrl: null, linkedAt: null, ...data });
    return { id };
  },
  getAgentDraft: async (id: string) => world.drafts.get(id) ?? null,
  claimAgentDraft: async (id: string, contact: { name: string; phone: string }) => {
    const d = world.drafts.get(id);
    if (!d || d.state !== "OPEN" || d.expiresAt.getTime() <= Date.now()) return false;
    Object.assign(d, { state: "CONFIRMING", ...contact });
    return true;
  },
  linkAgentDraft: async (id: string, url: string, orderId: number | null = null) => {
    Object.assign(world.drafts.get(id)!, { state: "LINKED", paymentUrl: url, linkedAt: new Date(), orderId });
  },
  agentOrdersSince: async (draft: any, author: string, since: Date) => {
    world.orderReads.push({ cid: draft.cid, date: draft.date, time: draft.time, author, since });
    if (world.orderIds instanceof Error) throw world.orderIds;
    return world.orderIds;
  },
  failAgentDraft: async (id: string, failure: string) => {
    Object.assign(world.drafts.get(id)!, { state: "FAILED", failure });
  },
});
stubModule("@/handlers/admin/order/booking-quote", {
  quoteBooking: async (data: any) => {
    world.quoteCalls.push(data);
    return world.quote;
  },
});
stubModule("@/handlers/admin/order/payment", {
  Pay: async (form: any) => {
    world.payForms.push(form);
    return world.pay(form);
  },
});
stubModule("@/lib/rate-limit", {
  rateLimit: async (key: string, _config: unknown, options: { failClosed?: boolean } = {}) => {
    world.rateKeys.push(key);
    world.rateOptions.push({ key, failClosed: options.failClosed === true, money: false });
    if (world.limiterDown) return options.failClosed !== true;
    return world.allowed;
  },
  moneyRateLimit: async (key: string) => {
    world.rateKeys.push(key);
    world.rateOptions.push({ key, failClosed: false, money: true });
    if (world.limiterDown) return "unavailable";
    return world.allowed ? "allowed" : "limited";
  },
  getClientIp: async () => "1.2.3.4",
});
stubModule("@/lib/auth/guards", { sessionUser: async () => world.session });
stubModule("@/data/ai-agent/identity", {
  getAgentConsultantCid: async (userId: string) => world.consultantOf.get(userId) ?? null,
});

const { bookingDays, prepareAgentBooking, agentAvailableTimes } = require("@/lib/ai-agent/booking");
const { confirmAgentBooking, isGatewayUrl, linkLimitKey } = require("@/lib/ai-agent/confirm");
const { createHash, createHmac } = require("node:crypto");
const { getAgentClient } = require("@/lib/ai-agent/client");
const { createAgentTools } = require("@/lib/ai-agent/tools");
const { prepareBookingOutput, getAvailableTimesOutput } = require("@/lib/ai-agent/schemas");
const { CONFIRM_ERRORS, LIMITER_UNAVAILABLE_LINE, LIMIT_REASONS, limitLine } = require("@/constants/ai-agent/copy");

const GUEST_ID = "a".repeat(32);
// the request's client, from world.session (the guest cookie is sent too: it never books)
const client = () => getAgentClient(GUEST_ID);
const as = async (session: Session | null) => {
  world.session = session;
  return client();
};
const run = (tools: any, name: string, input: unknown) => tools[name].execute(input, { toolCallId: "t1", messages: [] });

// a bookable day (the second one, so "today"'s lead time never matters)
const day = () => bookingDays()[1];

beforeEach(() => {
  world.consultants = new Map([[7, "د. سارة"]]);
  world.times = new Map([[`7|${day()}`, ["19:00", "19:30", "20:00", "21:00"]]]);
  world.taken = new Set();
  world.ownOrders = [];
  world.lastExcept = [];
  world.quote = okQuote();
  world.quoteCalls = [];
  world.payments = ["visaMoyasar", "tabby"];
  world.allowed = true;
  world.rateKeys = [];
  world.limiterDown = false;
  world.rateOptions = [];
  world.drafts = new Map();
  world.created = [];
  world.pay = () => redirect("https://checkout.moyasar.com/invoices/abc");
  world.payForms = [];
  world.session = SIGNED_IN;
  world.consultantOf = new Map();
  world.orderIds = [501];
  world.orderReads = [];
});

const booking = (over: any = {}) => ({
  cid: 7,
  date: day(),
  time: "19:30",
  duration: 30,
  paymentMethod: "visaMoyasar",
  ...over,
});

// a prepared draft (the signed-in client's), returned with its id
async function prepared(over: any = {}) {
  const out = await prepareAgentBooking(booking(over), await client());
  assert.ok(out.draft, `prepare failed: ${out.reason}`);
  return out.draft.draftId as string;
}

const confirmBody = (draftId: string, over: any = {}) => ({ draftId, acceptTerms: true, ...over });

// ---------------------------------------------------------------------------------------------
// getAvailableTimes
// ---------------------------------------------------------------------------------------------
describe("getAvailableTimes", () => {
  test("a day's free times by period, the lengths and the allowed methods", async () => {
    const out = await agentAvailableTimes({ cid: 7, date: day() });
    assert.equal(getAvailableTimesOutput.safeParse(out).success, true);
    assert.deepEqual(out.periods.night.map((t: any) => t.time), ["19:00", "19:30", "20:00", "21:00"]);
    assert.deepEqual(out.durations, [30, 60]);
    assert.deepEqual(out.methods, ["visaMoyasar", "tabby"]);
    assert.equal(out.note, null);
  });

  test("a taken time gives up to 3 nearest free slots with the same consultant", async () => {
    world.taken.add(`7|${day()}|19:30`);
    const out = await agentAvailableTimes({ cid: 7, date: day(), time: "19:30" });
    assert.deepEqual(out.requested, { time: "19:30", free: false });
    assert.deepEqual(out.alternatives.map((s: any) => s.time), ["19:00", "20:00", "21:00"]);
  });

  test("not a bookable consultant, and a day outside the window", async () => {
    assert.equal((await agentAvailableTimes({ cid: 99, date: day() })).note, "not_found");
    assert.equal((await agentAvailableTimes({ cid: 7, date: "2020-01-01" })).note, "outside_window");
  });

  test("only methods the finance config allows", async () => {
    world.payments = ["visaMoyasar", "wallet"];
    assert.deepEqual((await agentAvailableTimes({ cid: 7, date: day() })).methods, ["visaMoyasar"]);
  });
});

// ---------------------------------------------------------------------------------------------
// prepareBooking
// ---------------------------------------------------------------------------------------------
describe("prepareBooking", () => {
  test("saves the account's draft with the server's price, no contact fields", async () => {
    world.session = { ...SIGNED_IN, phone: "+966551234567" };
    world.quote = okQuote({ base: 200, cost: 180, total: 207, coupon: { code: "ABC123", percent: 10 } });
    const out = await prepareAgentBooking(booking({ coupon: " abc123 " }), await client());
    assert.equal(prepareBookingOutput.safeParse(out).success, true);
    assert.equal(out.draft.contact, "none");
    // price before the coupon (withTax(200) = 230), the coupon's part, the charge
    assert.deepEqual(
      { price: out.draft.prices.price, discount: out.draft.prices.discount, total: out.draft.prices.total },
      { price: 230, discount: 23, total: 207 },
    );
    assert.equal(world.quoteCalls[0].couponCode, "ABC123");
    assert.equal(world.created[0].total, 207);
    // the session is the owner; the guest cookie sent along is never used
    assert.equal(world.created[0].userId, "u1");
    assert.equal(world.created[0].guestKey, null);
    // the account's phone for the block check, the account for the coupon
    assert.equal(world.quoteCalls[0].phone, "966551234567");
    assert.equal(world.quoteCalls[0].user, "u1");
    assert.ok(world.rateKeys.includes("ai-agent:draft:user:u1"));
  });

  test("an account name that doesn't fit the booking asks for the name only", async () => {
    const out = await prepareAgentBooking(booking(), await as({ ...SIGNED_IN, name: "اسم طويل جداً أكثر من خمسة عشر حرفاً" }));
    assert.equal(out.draft.contact, "name");
  });

  test("an account without a valid phone: no draft, the support card's reason", async () => {
    for (const phone of ["", "12"]) {
      const out = await prepareAgentBooking(booking(), await as({ ...SIGNED_IN, phone }));
      assert.equal(out.reason, "phone");
    }
    assert.equal(world.created.length, 0);
  });

  test("a guest, a consultant and another role: sign_in, nothing read or saved", async () => {
    world.consultantOf.set("c1", 12);
    const sessions = [null, { ...SIGNED_IN, id: "c1", role: "OWNER" }, { ...SIGNED_IN, id: "a1", role: "ADMIN" }];
    for (const session of sessions) {
      const out = await prepareAgentBooking(booking(), await as(session));
      assert.equal(out.reason, "sign_in", session?.role ?? "guest");
    }
    assert.equal(world.created.length, 0);
    assert.equal(world.quoteCalls.length, 0);
    assert.equal(world.rateKeys.length, 0);
  });

  test("a taken slot: no draft, the nearest free slots", async () => {
    world.taken.add(`7|${day()}|19:30`);
    const out = await prepareAgentBooking(booking(), await client());
    assert.equal(out.reason, "slot_taken");
    assert.equal(out.alternatives.length, 3);
    assert.equal(world.created.length, 0);
  });

  test("the client's own unpaid orders don't hold the slot", async () => {
    world.ownOrders = [501];
    await prepareAgentBooking(booking(), await client());
    assert.deepEqual(world.lastExcept, [501]);
  });

  test("refusals: consultant, window, length, coupon, method, caps", async () => {
    const signedIn = await client();
    assert.equal((await prepareAgentBooking(booking({ cid: 99 }), signedIn)).reason, "not_found");
    assert.equal((await prepareAgentBooking(booking({ date: "2020-01-01" }), signedIn)).reason, "outside_window");
    assert.equal((await prepareAgentBooking(booking({ coupon: "AB" }), signedIn)).reason, "coupon");

    world.quote = { state: false, step: "duration", message: "مدة الجلسة غير متاحة لهذا المستشار" };
    assert.equal((await prepareAgentBooking(booking({ duration: 45 }), signedIn)).reason, "duration");
    world.quote = { state: false, step: "coupon", message: "لا يمكن استخدام الكوبون مع سعر عليه خصم بالفعل" };
    const coupon = await prepareAgentBooking(booking({ coupon: "ABC123" }), signedIn);
    assert.equal(coupon.reason, "coupon");
    assert.match(coupon.message, /خصم بالفعل/);

    world.quote = okQuote();
    world.payments = ["visaMoyasar"];
    world.quote = okQuote();
    assert.equal((await prepareAgentBooking(booking({ paymentMethod: "tabby" }), signedIn)).reason, "method");

    world.allowed = false;
    assert.equal((await prepareAgentBooking(booking(), signedIn)).reason, "limit");
    assert.equal(world.created.length, 0);
  });

  test("the draft limits fail closed: a counter that can't answer refuses with limiter_unavailable (not limit), no draft", async () => {
    world.limiterDown = true;
    const out = await prepareAgentBooking(booking(), await client());
    assert.equal(out.reason, "limiter_unavailable");
    assert.equal(out.draft, null);
    assert.equal(world.created.length, 0);
    // both the client's and the ip's caps are money limits (the longer timeout and the retry)
    const drafts = world.rateOptions.filter((o) => o.key.startsWith("ai-agent:draft"));
    assert.equal(drafts.length, 2);
    assert.ok(drafts.every((o) => o.money));
  });

  test("the model's instruction for limiter_unavailable: the honest busy line, never the limit's", async () => {
    world.limiterDown = true;
    const tools = createAgentTools(await client());
    const output = await run(tools, "prepareBooking", booking());
    const model = await tools.prepareBooking.toModelOutput({ toolCallId: "t", input: booking(), output });
    assert.ok(model.value.instruction.includes(LIMITER_UNAVAILABLE_LINE));
    assert.ok(!model.value.instruction.includes(limitLine(LIMIT_REASONS.bookings)));
  });

  test("the tool: at most 2 per request, and the model never sees the price or the draft id", async () => {
    const tools = createAgentTools(await client());
    const first = await run(tools, "prepareBooking", booking());
    const view = tools.prepareBooking.toModelOutput({ toolCallId: "t1", input: booking(), output: first });
    const text = JSON.stringify(view);
    assert.equal(text.includes(first.draft.draftId), false);
    assert.equal(/230|207/.test(text), false);
    await run(tools, "prepareBooking", booking());
    const third = await run(tools, "prepareBooking", booking());
    assert.equal(third.reason, "call_limit");
    assert.equal(world.created.length, 2);
  });

  test("getAvailableTimes reminds the model to show the sign-in card for a guest only", async () => {
    const view = async (session: Session | null) => {
      const tools = createAgentTools(await as(session));
      const input = { cid: 7, date: day() };
      const output = await run(tools, "getAvailableTimes", input);
      return tools.getAvailableTimes.toModelOutput({ toolCallId: "t1", input, output }).value;
    };
    assert.match((await view(null)).signIn, /showSignIn with reason "booking"/);
    assert.equal("signIn" in (await view(SIGNED_IN)), false);
  });

  test("the tool without a client prepares nothing; a guest's tool answers sign_in", async () => {
    const out = await run(createAgentTools(), "prepareBooking", booking());
    assert.equal(out.reason, "unavailable");
    const guest = await run(createAgentTools(await as(null)), "prepareBooking", booking());
    assert.equal(guest.reason, "sign_in");
    assert.equal(world.created.length, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// confirm
// ---------------------------------------------------------------------------------------------
describe("confirm", () => {
  test("Pay's redirect becomes the payment link (next's real redirect error)", async () => {
    const id = await prepared();
    const out = await confirmAgentBooking(confirmBody(id), await client());
    assert.deepEqual(out, {
      ok: true,
      url: "https://checkout.moyasar.com/invoices/abc",
      method: "visaMoyasar",
      total: 230,
      holdMinutes: 15,
    });
    assert.equal(world.drafts.get(id)!.state, "LINKED");
  });

  test("the order Pay made is read back and kept on the draft: the account's, the draft's slot, since the confirm", async () => {
    const id = await prepared();
    const before = Date.now();
    await confirmAgentBooking(confirmBody(id), await client());
    assert.equal((world.drafts.get(id) as any).orderId, 501);
    assert.equal(world.orderReads.length, 1);
    const read = world.orderReads[0];
    assert.deepEqual({ ...read, since: undefined }, { cid: 7, date: day(), time: "19:30", author: "u1", since: undefined });
    // from a little before Pay ran (the database's clock), never later
    assert.ok(read.since.getTime() <= before && before - read.since.getTime() <= 61_000);
  });

  test("no order, two orders or a failed read: the link is still given, the order id stays empty", async () => {
    for (const found of [[], [501, 502], new Error("db down")]) {
      world.orderIds = found;
      const id = await prepared();
      const out = await confirmAgentBooking(confirmBody(id), await client());
      assert.equal(out.ok, true, String(found));
      assert.equal(world.drafts.get(id)!.state, "LINKED");
      assert.equal((world.drafts.get(id) as any).orderId, null, String(found));
    }
  });

  test("a failed Pay reads no order back", async () => {
    world.pay = () => ({ step: "conflict" });
    const id = await prepared();
    await confirmAgentBooking(confirmBody(id), await client());
    assert.equal(world.orderReads.length, 0);
  });

  test("the booking Pay gets: built on the server, the account's id, name and phone", async () => {
    const id = await prepared();
    await confirmAgentBooking(confirmBody(id), await client());
    const form = world.payForms[0];
    assert.equal(form.order, "consultant");
    assert.equal(form.user, "u1");
    assert.equal(form.cid, 7);
    assert.equal(form.time, "19:30");
    assert.equal(form.duration, "30");
    assert.equal(form.name, "نورة");
    assert.equal(form.phone, "966551234567");
    assert.equal(form.acceptTerms, true);
    assert.equal(form.hasCoupon, false);
    assert.equal(form.method, "visaMoyasar");
  });

  // the payment-link limit's key, with and without AI_AGENT_IP_HASH_SECRET
  const withSecret = async (secret: string | undefined, run: () => Promise<void>) => {
    const before = process.env.AI_AGENT_IP_HASH_SECRET;
    const warn = console.warn;
    const warnings: string[] = [];
    console.warn = (line: string) => warnings.push(line);
    if (secret === undefined) delete process.env.AI_AGENT_IP_HASH_SECRET;
    else process.env.AI_AGENT_IP_HASH_SECRET = secret;
    try {
      await run();
    } finally {
      console.warn = warn;
      if (before === undefined) delete process.env.AI_AGENT_IP_HASH_SECRET;
      else process.env.AI_AGENT_IP_HASH_SECRET = before;
    }
    return warnings;
  };
  const PHONE = "966551234567";
  const plainKey = `ai-agent:link:${createHash("sha256").update(PHONE).digest("hex").slice(0, 32)}`;

  test("the payment-link limit's key: an hmac of the phone with the secret, never the phone or its plain hash", async () => {
    const warnings = await withSecret("test-secret", async () => {
      const id = await prepared();
      await confirmAgentBooking(confirmBody(id), await client());
      const key = `ai-agent:link:${createHmac("sha256", "test-secret").update(PHONE).digest("hex").slice(0, 32)}`;
      assert.equal(linkLimitKey(PHONE), key);
      assert.notEqual(key, plainKey);
      assert.equal(world.rateKeys.includes(key), true);
      assert.ok(!world.rateKeys.includes(plainKey));
      assert.ok(!world.rateKeys.some((k) => k.includes(PHONE) || k.includes("551234567")));
      // another secret, another key
      process.env.AI_AGENT_IP_HASH_SECRET = "another";
      assert.notEqual(linkLimitKey(PHONE), key);
    });
    assert.deepEqual(warnings, []);
  });

  test("the payment-link limit's key without the secret: the plain sha256, and a warning", async () => {
    const warnings = await withSecret(undefined, async () => {
      assert.equal(linkLimitKey(PHONE), plainKey);
      assert.equal(linkLimitKey(PHONE), plainKey);
    });
    assert.ok(warnings.length <= 1);
    assert.ok(warnings.every((line) => line.includes("AI_AGENT_IP_HASH_SECRET") && !line.includes(PHONE)));
  });

  test("the session's name and phone, whatever the body says", async () => {
    const id = await prepared();
    await confirmAgentBooking(confirmBody(id, { name: "غيره", phone: "966500000000" }), await client());
    assert.equal(world.payForms[0].user, "u1");
    assert.equal(world.payForms[0].name, "نورة");
    assert.equal(world.payForms[0].phone, "966551234567");
  });

  test("the card's name only when the account's doesn't fit, checked by the schema", async () => {
    const signedIn = await as({ ...SIGNED_IN, name: "اسم طويل جداً أكثر من خمسة عشر حرفاً" });
    const out = await prepareAgentBooking(booking(), signedIn);
    const id = out.draft.draftId;
    assert.equal((await confirmAgentBooking(confirmBody(id), signedIn)).reason, "name");
    assert.equal((await confirmAgentBooking(confirmBody(id, { name: "ر" }), signedIn)).reason, "name");
    assert.equal(world.drafts.get(id)!.state, "OPEN");
    await confirmAgentBooking(confirmBody(id, { name: "ريم" }), signedIn);
    assert.equal(world.payForms[0].name, "ريم");
    assert.equal(world.payForms[0].phone, "966551234567");
  });

  test("a 20-character account name: the card's valid name is used, and confirm succeeds", async () => {
    const long = "عبدالرحمن بن عبدالعزيز".slice(0, 20);
    assert.equal(long.length, 20);
    const signedIn = await as({ ...SIGNED_IN, name: long });
    const out = await prepareAgentBooking(booking(), signedIn);
    assert.equal(out.draft.contact, "name");
    const confirmed = await confirmAgentBooking(confirmBody(out.draft.draftId, { name: "ريم" }), signedIn);
    assert.equal(confirmed.ok, true);
    assert.equal(world.payForms[0].name, "ريم");
  });

  test("a session name that fails the schema never blocks the card's name (checked in confirm itself)", async () => {
    const id = await prepared();
    // a client whose name wasn't checked on the way in
    const signedIn = { ...(await client()), name: "ا".repeat(20) };
    const out = await confirmAgentBooking(confirmBody(id, { name: "ريم" }), signedIn);
    assert.equal(out.ok, true);
    assert.equal(world.payForms[0].name, "ريم");
  });

  test("a valid account name and a different card name: the account's is used", async () => {
    const id = await prepared();
    const out = await confirmAgentBooking(confirmBody(id, { name: "سلمى" }), await client());
    assert.equal(out.ok, true);
    assert.equal(world.payForms[0].name, "نورة");
  });

  test("terms and body are checked before the draft is claimed", async () => {
    const id = await prepared();
    const signedIn = await client();
    assert.equal((await confirmAgentBooking(confirmBody(id, { acceptTerms: false }), signedIn)).reason, "terms");
    assert.equal((await confirmAgentBooking({ draftId: "../x", acceptTerms: true }, signedIn)).reason, "invalid_input");
    assert.equal(world.drafts.get(id)!.state, "OPEN");
  });

  test("a guest, a consultant and another role: sign_in, the draft untouched", async () => {
    const id = await prepared();
    world.consultantOf.set("u1", 12);
    const sessions = [null, { ...SIGNED_IN, role: "OWNER" }, { ...SIGNED_IN, role: "ADMIN" }];
    for (const session of sessions) {
      const out = await confirmAgentBooking(confirmBody(id), await as(session));
      assert.equal(out.reason, "sign_in", session?.role ?? "guest");
    }
    assert.equal(world.drafts.get(id)!.state, "OPEN");
    assert.equal(world.payForms.length, 0);
  });

  test("an account without a valid phone can't confirm", async () => {
    const id = await prepared();
    const out = await confirmAgentBooking(confirmBody(id), await as({ ...SIGNED_IN, phone: "12" }));
    assert.equal(out.reason, "phone");
    assert.equal(world.payForms.length, 0);
  });

  test("another account's draft, an old guest draft, an expired one, a used one", async () => {
    const id = await prepared();
    const other = await as({ ...SIGNED_IN, id: "u2" });
    assert.equal((await confirmAgentBooking(confirmBody(id), other)).reason, "expired");

    // a guest draft from before sign-in was required: no account owns it
    world.drafts.set("g1", { ...world.drafts.get(id)!, id: "g1", userId: null, guestKey: "k" });
    assert.equal((await confirmAgentBooking(confirmBody("g1"), await as(SIGNED_IN))).reason, "expired");

    world.drafts.get(id)!.expiresAt = new Date(Date.now() - 1000);
    assert.equal((await confirmAgentBooking(confirmBody(id), await client())).reason, "expired");

    const used = await prepared();
    world.drafts.get(used)!.state = "FAILED";
    assert.equal((await confirmAgentBooking(confirmBody(used), await client())).reason, "expired");
    assert.equal(world.payForms.length, 0);
  });

  test("a double click gets the same link, without a second order", async () => {
    const id = await prepared();
    const signedIn = await client();
    const first = await confirmAgentBooking(confirmBody(id), signedIn);
    const second = await confirmAgentBooking(confirmBody(id), signedIn);
    assert.deepEqual(second, first);
    assert.equal(world.payForms.length, 1);
  });

  test("the slot taken after the draft: the nearest free slots, no order", async () => {
    const id = await prepared();
    world.taken.add(`7|${day()}|19:30`);
    const out = await confirmAgentBooking(confirmBody(id), await client());
    assert.equal(out.reason, "slot_taken");
    assert.equal(out.alternatives.length, 3);
    assert.equal(world.payForms.length, 0);
    assert.equal(world.drafts.get(id)!.state, "FAILED");
  });

  test("a price that changed since the draft stops before Pay", async () => {
    const id = await prepared();
    world.quote = okQuote({ base: 250, cost: 250, total: 288 });
    assert.equal((await confirmAgentBooking(confirmBody(id), await client())).reason, "price_changed");
    assert.equal(world.payForms.length, 0);
  });

  test("payment links per phone per day", async () => {
    const id = await prepared();
    world.allowed = false;
    assert.equal((await confirmAgentBooking(confirmBody(id), await client())).reason, "limit");
    assert.equal(world.payForms.length, 0);
  });

  test("the payment-link limit fails closed: a counter that can't answer refuses with the busy line, no link", async () => {
    const id = await prepared();
    world.limiterDown = true;
    const out = await confirmAgentBooking(confirmBody(id), await client());
    assert.equal(out.reason, "limiter_unavailable");
    assert.equal(out.message, LIMITER_UNAVAILABLE_LINE);
    assert.notEqual(out.message, CONFIRM_ERRORS.limit);
    assert.equal(world.payForms.length, 0);
    assert.equal(world.drafts.get(id)!.state, "FAILED");
    assert.equal(world.drafts.get(id)!.failure, "limiter_unavailable");
    const links = world.rateOptions.filter((o) => o.key.startsWith("ai-agent:link:"));
    assert.equal(links.length, 1);
    assert.ok(links.every((o) => o.money));
  });

  test("Pay's failures: tabby's own message, a conflict as slot_taken", async () => {
    const id = await prepared({ paymentMethod: "tabby" });
    world.pay = () => ({ state: false, step: "tabby", message: "تابي غير متاح لهذا المبلغ" });
    const tabby = await confirmAgentBooking(confirmBody(id), await client());
    assert.equal(tabby.reason, "gateway");
    assert.equal(tabby.message, "تابي غير متاح لهذا المبلغ");

    const again = await prepared();
    world.pay = () => ({ state: false, step: "conflict", message: "x" });
    const conflict = await confirmAgentBooking(confirmBody(again), await client());
    assert.equal(conflict.reason, "slot_taken");
  });

  test("a redirect outside the gateways is never handed out", async () => {
    const id = await prepared();
    world.pay = () => redirect("https://evil.example/pay");
    const out = await confirmAgentBooking(confirmBody(id), await client());
    assert.equal(out.reason, "server_error");
    assert.equal(world.drafts.get(id)!.paymentUrl, null);
  });

  test("gateway hosts", () => {
    assert.equal(isGatewayUrl("https://checkout.moyasar.com/invoices/1"), true);
    assert.equal(isGatewayUrl("https://checkout.tabby.ai/?sessionId=1"), true);
    assert.equal(isGatewayUrl("http://checkout.moyasar.com/x"), false);
    assert.equal(isGatewayUrl("https://moyasar.com.evil.example/x"), false);
    assert.equal(isGatewayUrl("/consultants"), false);
  });
});
