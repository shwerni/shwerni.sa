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
  drafts: new Map<string, Draft>(),
  created: [] as any[],
  pay: (form: any): any => {
    void form;
    return undefined;
  },
  payForms: [] as any[],
  session: null as null | { id: string; name: string; phone: string },
};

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
  linkAgentDraft: async (id: string, url: string) => {
    Object.assign(world.drafts.get(id)!, { state: "LINKED", paymentUrl: url, linkedAt: new Date() });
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
  rateLimit: async (key: string) => {
    world.rateKeys.push(key);
    return world.allowed;
  },
  getClientIp: async () => "1.2.3.4",
});
stubModule("@/lib/auth/guards", { sessionUser: async () => world.session });

const { bookingDays, prepareAgentBooking, agentAvailableTimes } = require("@/lib/ai-agent/booking");
const { confirmAgentBooking, isGatewayUrl } = require("@/lib/ai-agent/confirm");
const { getAgentClient, guestKeyOf } = require("@/lib/ai-agent/client");
const { createAgentTools } = require("@/lib/ai-agent/tools");
const { prepareBookingOutput, getAvailableTimesOutput } = require("@/lib/ai-agent/schemas");

const GUEST_ID = "a".repeat(32);
const guest = () => getAgentClient(GUEST_ID);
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
  world.drafts = new Map();
  world.created = [];
  world.pay = () => redirect("https://checkout.moyasar.com/invoices/abc");
  world.payForms = [];
  world.session = null;
});

const booking = (over: any = {}) => ({
  cid: 7,
  date: day(),
  time: "19:30",
  duration: 30,
  paymentMethod: "visaMoyasar",
  ...over,
});

// a prepared draft (the guest's), returned with its id
async function prepared(over: any = {}) {
  const out = await prepareAgentBooking(booking(over), await guest());
  assert.ok(out.draft, `prepare failed: ${out.reason}`);
  return out.draft.draftId as string;
}

const confirmBody = (draftId: string, over: any = {}) => ({
  draftId,
  name: "ريم",
  phone: "+966 55 123 4567",
  acceptTerms: true,
  ...over,
});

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
  test("saves a draft with the server's price and asks a guest for name and phone", async () => {
    world.quote = okQuote({ base: 200, cost: 180, total: 207, coupon: { code: "ABC123", percent: 10 } });
    const out = await prepareAgentBooking(booking({ coupon: " abc123 " }), await guest());
    assert.equal(prepareBookingOutput.safeParse(out).success, true);
    assert.equal(out.draft.contact, "both");
    // price before the coupon (withTax(200) = 230), the coupon's part, the charge
    assert.deepEqual(
      { price: out.draft.prices.price, discount: out.draft.prices.discount, total: out.draft.prices.total },
      { price: 230, discount: 23, total: 207 },
    );
    assert.equal(world.quoteCalls[0].couponCode, "ABC123");
    assert.equal(world.created[0].total, 207);
    assert.equal(world.created[0].guestKey, guestKeyOf(GUEST_ID));
    assert.equal(world.created[0].userId, null);
  });

  test("a signed-in client: the session is the owner, no contact fields", async () => {
    world.session = { id: "u1", name: "نورة", phone: "+966551234567" };
    const out = await prepareAgentBooking(booking(), await getAgentClient(undefined));
    assert.equal(out.draft.contact, "none");
    assert.equal(world.created[0].userId, "u1");
    // the account's phone for the block check, the account for the coupon
    assert.equal(world.quoteCalls[0].phone, "966551234567");
    assert.equal(world.quoteCalls[0].user, "u1");
  });

  test("an account name that doesn't fit the booking asks for the name only", async () => {
    world.session = { id: "u1", name: "اسم طويل جداً أكثر من خمسة عشر حرفاً", phone: "966551234567" };
    const out = await prepareAgentBooking(booking(), await getAgentClient(undefined));
    assert.equal(out.draft.contact, "name");
  });

  test("a taken slot: no draft, the nearest free slots", async () => {
    world.taken.add(`7|${day()}|19:30`);
    const out = await prepareAgentBooking(booking(), await guest());
    assert.equal(out.reason, "slot_taken");
    assert.equal(out.alternatives.length, 3);
    assert.equal(world.created.length, 0);
  });

  test("the client's own unpaid orders don't hold the slot", async () => {
    world.ownOrders = [501];
    await prepareAgentBooking(booking(), await guest());
    assert.deepEqual(world.lastExcept, [501]);
  });

  test("refusals: consultant, window, length, coupon, method, caps", async () => {
    const client = await guest();
    assert.equal((await prepareAgentBooking(booking({ cid: 99 }), client)).reason, "not_found");
    assert.equal((await prepareAgentBooking(booking({ date: "2020-01-01" }), client)).reason, "outside_window");
    assert.equal((await prepareAgentBooking(booking({ coupon: "AB" }), client)).reason, "coupon");

    world.quote = { state: false, step: "duration", message: "مدة الجلسة غير متاحة لهذا المستشار" };
    assert.equal((await prepareAgentBooking(booking({ duration: 45 }), client)).reason, "duration");
    world.quote = { state: false, step: "coupon", message: "لا يمكن استخدام الكوبون مع سعر عليه خصم بالفعل" };
    const coupon = await prepareAgentBooking(booking({ coupon: "ABC123" }), client);
    assert.equal(coupon.reason, "coupon");
    assert.match(coupon.message, /خصم بالفعل/);

    world.quote = okQuote();
    world.payments = ["visaMoyasar"];
    world.quote = okQuote();
    assert.equal((await prepareAgentBooking(booking({ paymentMethod: "tabby" }), client)).reason, "method");

    world.allowed = false;
    assert.equal((await prepareAgentBooking(booking(), client)).reason, "limit");
    assert.equal(world.created.length, 0);
  });

  test("no owner (no session, no guest cookie): no draft", async () => {
    const out = await prepareAgentBooking(booking(), await getAgentClient(undefined));
    assert.equal(out.reason, "unavailable");
  });

  test("the tool: at most 2 per request, and the model never sees the price or the draft id", async () => {
    const tools = createAgentTools(await guest());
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

  test("the tool without a client prepares nothing", async () => {
    const out = await run(createAgentTools(), "prepareBooking", booking());
    assert.equal(out.reason, "unavailable");
  });
});

// ---------------------------------------------------------------------------------------------
// confirm
// ---------------------------------------------------------------------------------------------
describe("confirm", () => {
  test("Pay's redirect becomes the payment link (next's real redirect error)", async () => {
    const id = await prepared();
    const out = await confirmAgentBooking(confirmBody(id), await guest());
    assert.deepEqual(out, {
      ok: true,
      url: "https://checkout.moyasar.com/invoices/abc",
      method: "visaMoyasar",
      total: 230,
      holdMinutes: 15,
    });
    assert.equal(world.drafts.get(id)!.state, "LINKED");
  });

  test("the booking Pay gets: built on the server, the guest's contact digits only", async () => {
    const id = await prepared();
    await confirmAgentBooking(confirmBody(id), await guest());
    const form = world.payForms[0];
    assert.equal(form.order, "consultant");
    assert.equal(form.user, "temp");
    assert.equal(form.cid, 7);
    assert.equal(form.time, "19:30");
    assert.equal(form.duration, "30");
    assert.equal(form.name, "ريم");
    assert.equal(form.phone, "966551234567");
    assert.equal(form.acceptTerms, true);
    assert.equal(form.hasCoupon, false);
    assert.equal(form.method, "visaMoyasar");
    assert.equal(world.rateKeys.includes("ai-agent:link:966551234567"), true);
  });

  test("a signed-in client: the session's name and phone, whatever the body says", async () => {
    world.session = { id: "u1", name: "نورة", phone: "966551234567" };
    const client = await getAgentClient(undefined);
    const out = await prepareAgentBooking(booking(), client);
    await confirmAgentBooking(confirmBody(out.draft.draftId, { name: "غيره", phone: "966500000000" }), client);
    assert.equal(world.payForms[0].user, "u1");
    assert.equal(world.payForms[0].name, "نورة");
    assert.equal(world.payForms[0].phone, "966551234567");
  });

  test("terms, body, name and phone are checked before the draft is claimed", async () => {
    const id = await prepared();
    const client = await guest();
    assert.equal((await confirmAgentBooking(confirmBody(id, { acceptTerms: false }), client)).reason, "terms");
    assert.equal((await confirmAgentBooking({ draftId: "../x", acceptTerms: true }, client)).reason, "invalid_input");
    assert.equal((await confirmAgentBooking(confirmBody(id, { name: "ر" }), client)).reason, "name");
    assert.equal((await confirmAgentBooking(confirmBody(id, { phone: "12" }), client)).reason, "phone");
    assert.equal(world.drafts.get(id)!.state, "OPEN");
  });

  test("another client's draft, an expired one, a used one", async () => {
    const id = await prepared();
    const other = await getAgentClient("b".repeat(32));
    assert.equal((await confirmAgentBooking(confirmBody(id), other)).reason, "expired");

    world.drafts.get(id)!.expiresAt = new Date(Date.now() - 1000);
    assert.equal((await confirmAgentBooking(confirmBody(id), await guest())).reason, "expired");

    const used = await prepared();
    world.drafts.get(used)!.state = "FAILED";
    assert.equal((await confirmAgentBooking(confirmBody(used), await guest())).reason, "expired");
    assert.equal(world.payForms.length, 0);
  });

  test("a double click gets the same link, without a second order", async () => {
    const id = await prepared();
    const client = await guest();
    const first = await confirmAgentBooking(confirmBody(id), client);
    const second = await confirmAgentBooking(confirmBody(id), client);
    assert.deepEqual(second, first);
    assert.equal(world.payForms.length, 1);
  });

  test("the slot taken after the draft: the nearest free slots, no order", async () => {
    const id = await prepared();
    world.taken.add(`7|${day()}|19:30`);
    const out = await confirmAgentBooking(confirmBody(id), await guest());
    assert.equal(out.reason, "slot_taken");
    assert.equal(out.alternatives.length, 3);
    assert.equal(world.payForms.length, 0);
    assert.equal(world.drafts.get(id)!.state, "FAILED");
  });

  test("a price that changed since the draft stops before Pay", async () => {
    const id = await prepared();
    world.quote = okQuote({ base: 250, cost: 250, total: 288 });
    assert.equal((await confirmAgentBooking(confirmBody(id), await guest())).reason, "price_changed");
    assert.equal(world.payForms.length, 0);
  });

  test("payment links per phone per day", async () => {
    const id = await prepared();
    world.allowed = false;
    assert.equal((await confirmAgentBooking(confirmBody(id), await guest())).reason, "limit");
    assert.equal(world.payForms.length, 0);
  });

  test("Pay's failures: tabby's own message, a conflict as slot_taken", async () => {
    const id = await prepared({ paymentMethod: "tabby" });
    world.pay = () => ({ state: false, step: "tabby", message: "تابي غير متاح لهذا المبلغ" });
    const tabby = await confirmAgentBooking(confirmBody(id), await guest());
    assert.equal(tabby.reason, "gateway");
    assert.equal(tabby.message, "تابي غير متاح لهذا المبلغ");

    const again = await prepared();
    world.pay = () => ({ state: false, step: "conflict", message: "x" });
    const conflict = await confirmAgentBooking(confirmBody(again), await guest());
    assert.equal(conflict.reason, "slot_taken");
  });

  test("a redirect outside the gateways is never handed out", async () => {
    const id = await prepared();
    world.pay = () => redirect("https://evil.example/pay");
    const out = await confirmAgentBooking(confirmBody(id), await guest());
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
