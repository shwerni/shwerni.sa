/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: the tools with the database reads stubbed: searchConsultants' call cap,
// budget, window and ranking, the public-fields whitelist, what the model reads, showSafety, and
// the last step without tools
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the world (reset before each test)
// ---------------------------------------------------------------------------------------------
type Row = {
  cid: number;
  name: string;
  title: string;
  image: string | null;
  gender: "MALE" | "FEMALE";
  category: "FAMILY" | "PSYCHIC" | "LAW" | "PERSONAL";
  rate: number | null;
  years: number;
  reviews: number;
  specialties: string[];
  audience: "BOTH" | "MEN_ONLY" | "WOMEN_ONLY";
};

const world = {
  rows: [] as Row[],
  // the rows by the filters, when a test needs it (else rows)
  rowsFor: null as ((filters: any) => Row[]) | null,
  filters: [] as any[],
  consultant: null as any,
  slots: [] as { cid: number; date: string | null; time: string | null }[],
  costs: {} as Record<number, number>,
  candidateReads: 0,
  // every matching coupon (the stand-in returns the first `limit` and the count), and the reads
  coupons: [] as { code: string; discount: number; expires_at: Date | null; consultantId: number | null; consultant: { name: string } | null }[],
  couponReads: [] as { limit: number; filters: any }[],
};

const coupon = (i: number, consultantId: number | null = null) => ({
  code: `CODE${String(i).padStart(2, "0")}`,
  discount: 10,
  expires_at: null,
  consultantId,
  consultant: consultantId ? { name: `مستشار ${consultantId}` } : null,
});

const row = (cid: number, over: Partial<Row> = {}): Row => ({
  cid,
  name: `مستشار ${cid}`,
  title: "مستشار نفسي",
  image: null,
  gender: "MALE",
  category: "PSYCHIC",
  rate: 4.5,
  years: 3,
  reviews: 10,
  specialties: [],
  audience: "BOTH",
  ...over,
});

// ---------------------------------------------------------------------------------------------
// stand-ins
// ---------------------------------------------------------------------------------------------
stubModule("@/data/ai-agent/consultants", {
  getAgentCandidates: async (filters: any) => {
    world.candidateReads++;
    world.filters.push(filters);
    return world.rowsFor ? world.rowsFor(filters) : world.rows;
  },
  getAgentNextSlots: async () => world.slots,
  getAgentRecentShows: async () => [],
});
stubModule("@/data/event", {
  resolveConsultantPricing: async (cid: number) => {
    const cost = world.costs[cid];
    if (cost === undefined) return null;
    return { durations: [30], cost: { "30": cost }, original: { "30": cost }, discount: null };
  },
  getActiveCampaignFor: async () => null,
});
stubModule("@/data/admin/settings/finance", { getFinanceConfig: async () => ({ tax: 15 }) });
stubModule("@/data/consultant", { getConsultant: async () => world.consultant });
stubModule("@/data/mobile/next-slots", { getNextSlots: async () => [] });
stubModule("@/data/ai-agent/articles", { searchAgentArticles: async () => [] });
stubModule("@/data/ai-agent/offers", {
  getAgentCoupons: async (limit: number, filters: any) => {
    world.couponReads.push({ limit, filters });
    return { coupons: world.coupons.slice(0, limit), total: world.coupons.length };
  },
  getAgentActiveDiscounts: async () => [],
});
stubModule("@/constants/ai-agent/services", { getAvailableServices: async () => [] });

const { createAgentTools, toolsForMode } = require("@/lib/ai-agent/tools");
const { prepareAgentStep } = require("@/lib/ai-agent/agent");
const {
  AGENT_MODE_TOOLS,
  getActiveOffersOutput,
  searchConsultantsOutput,
  showSignInOutput,
} = require("@/lib/ai-agent/schemas");
const { MAX_OFFER_COUPONS, MAX_TOOL_STEPS } = require("@/constants/ai-agent/limits");

// a tool's execute, as the sdk calls it. a search gets a topic unless the test gives its own (no
// topic, name or soon is the ask_topic note, tested on its own)
const run = (tools: any, name: string, input: any) =>
  tools[name].execute(name === "searchConsultants" ? { need: "قلق", ...input } : input, { toolCallId: "t1", messages: [] });

beforeEach(() => {
  world.rows = [row(1), row(2)];
  world.slots = [
    { cid: 1, date: "2026-12-18", time: "10:00" },
    { cid: 2, date: "2026-12-18", time: "11:00" },
  ];
  world.costs = { 1: 300, 2: 100 };
  world.candidateReads = 0;
  world.rowsFor = null;
  world.filters = [];
  world.consultant = null;
  world.coupons = [];
  world.couponReads = [];
});

describe("searchConsultants", () => {
  test("runs at most twice per request; the third call answers with search_limit", async () => {
    const tools = createAgentTools();
    await run(tools, "searchConsultants", {});
    await run(tools, "searchConsultants", {});
    const third = await run(tools, "searchConsultants", {});
    assert.deepEqual(third, { consultants: [], note: "search_limit" });
    assert.equal(world.candidateReads, 2);
  });

  test("a new request has its own count", async () => {
    await run(createAgentTools(), "searchConsultants", {});
    await run(createAgentTools(), "searchConsultants", {});
    const fresh = createAgentTools();
    await run(fresh, "searchConsultants", {});
    const second = await run(fresh, "searchConsultants", {});
    assert.equal(second.note, null);
  });

  test("the budget is compared with the price with tax", async () => {
    // 300 → 345 with tax, 100 → 115
    const within = await run(createAgentTools(), "searchConsultants", { maxPrice: 200 });
    assert.deepEqual(within.consultants.map((c: any) => c.cid), [2]);
    assert.equal(within.consultants[0].price.withTax, 115);

    const none = await run(createAgentTools(), "searchConsultants", { maxPrice: 50 });
    assert.deepEqual(none, { consultants: [], note: "over_budget" });
  });

  test("asked days or hours with no free slot: no_slot_in_window", async () => {
    world.slots = [{ cid: 1, date: null, time: null }, { cid: 2, date: null, time: null }];
    const result = await run(createAgentTools(), "searchConsultants", { timeWindow: "night" });
    assert.deepEqual(result, { consultants: [], note: "no_slot_in_window" });
  });

  test("no candidates: no_match", async () => {
    world.rows = [];
    const result = await run(createAgentTools(), "searchConsultants", { category: "LAW" });
    assert.deepEqual(result, { consultants: [], note: "no_match" });
  });

  test("a specialty match ranks first", async () => {
    world.rows = [row(1), row(2, { specialties: ["القلق والتوتر"] })];
    world.costs = { 1: 100, 2: 100 };
    const result = await run(createAgentTools(), "searchConsultants", { need: "قلق" });
    assert.equal(result.consultants[0].cid, 2);
  });

  test("no topic, name or soon: ask_topic, no database read, and the model asks the topic", async () => {
    const tools = createAgentTools();
    const exec = (input: any) => tools.searchConsultants.execute(input, { toolCallId: "t1", messages: [] });
    const output = await exec({ category: "FAMILY", need: "مستشارة أسرية", gender: "FEMALE" });
    assert.deepEqual(output, { consultants: [], note: "ask_topic" });
    assert.equal(world.candidateReads, 0);
    const view = await tools.searchConsultants.toModelOutput({ toolCallId: "t1", input: {}, output });
    assert.ok(view.value.instruction.includes("وش الموضوع باختصار؟"));

    // "now / anyone" or a name searches without a topic
    assert.notEqual((await exec({ category: "FAMILY", soon: true })).note, "ask_topic");
    assert.notEqual((await createAgentTools().searchConsultants.execute({ name: "مستشار 1" }, { toolCallId: "t1", messages: [] })).note, "ask_topic");
  });

  test("a consultant this conversation already showed is never shown again; none left: no_more", async () => {
    world.rows = [row(1), row(2), row(3)];
    world.costs = { 1: 100, 2: 100, 3: 100 };
    const earlier = {
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: "t0",
          toolName: "searchConsultants",
          output: { type: "json", value: { consultants: [{ cid: 1 }], more: [{ cid: 2 }] } },
        },
      ],
    };
    const tools = createAgentTools();
    const result = await tools.searchConsultants.execute({ need: "قلق" }, { toolCallId: "t1", messages: [earlier] });
    assert.deepEqual(result.consultants.map((c: any) => c.cid), [3]);

    world.rows = [row(1), row(2)];
    const none = await createAgentTools().searchConsultants.execute({ need: "قلق" }, { toolCallId: "t1", messages: [earlier] });
    assert.deepEqual(none, { consultants: [], note: "no_more" });

    // a name search still finds the one asked for
    const named = await createAgentTools().searchConsultants.execute({ name: "مستشار 1" }, { toolCallId: "t1", messages: [earlier] });
    assert.ok(named.consultants.some((c: any) => c.cid === 1));
  });

  test("returns public fields only, in the schema's shape, at most six", async () => {
    world.rows = Array.from({ length: 8 }, (_, i) => ({ ...row(i + 1), phone: "0500000000", commission: 60 }) as any);
    world.costs = Object.fromEntries(world.rows.map((r) => [r.cid, 150]));
    const result = await run(createAgentTools(), "searchConsultants", {});
    assert.equal(result.consultants.length, 6);
    assert.equal(searchConsultantsOutput.safeParse(result).success, true);
    for (const c of result.consultants) {
      assert.equal("phone" in c, false);
      assert.equal("commission" in c, false);
      assert.equal(c.profileUrl, `/consultants/${c.cid}`);
    }
  });

  test("the model's view has no price, image or link", async () => {
    const tools = createAgentTools();
    const input = { maxPrice: 400 };
    const output = await run(tools, "searchConsultants", input);
    const view = await tools.searchConsultants.toModelOutput({ toolCallId: "t1", input, output });
    const text = JSON.stringify(view);
    assert.equal(view.type, "json");
    assert.ok(!text.includes("price"));
    assert.ok(!text.includes("profileUrl"));
    assert.ok(!text.includes("image"));
    assert.ok(text.includes('"cid":'));
  });

  test("a name search ignores the category the model guessed", async () => {
    await run(createAgentTools(), "searchConsultants", { name: "سحر", category: "LAW" });
    assert.equal(world.filters[0].name, "سحر");
    assert.equal(world.filters[0].category, undefined);

    await run(createAgentTools(), "searchConsultants", { category: "LAW" });
    assert.equal(world.filters[1].category, "LAW");
  });

  test("the client's gender reaches the database filter; UNKNOWN filters nothing", async () => {
    await run(createAgentTools(), "searchConsultants", { category: "FAMILY", clientGender: "FEMALE" });
    assert.equal(world.filters[0].clientGender, "FEMALE");
    await run(createAgentTools(), "searchConsultants", { category: "FAMILY", clientGender: "UNKNOWN" });
    assert.equal(world.filters[1].clientGender, undefined);
  });

  test("UNKNOWN: every mode that searches keeps the neutral-wording rule in its prompt", () => {
    const { buildInstructions } = require("@/lib/ai-agent/prompt");
    for (const mode of ["guest", "client", "other"]) {
      const prompt = buildInstructions(mode);
      assert.ok(prompt.includes("only when they made it clear"), mode);
      assert.ok(prompt.includes("Otherwise use neutral wording that fits both"), mode);
      assert.ok(prompt.includes("otherwise UNKNOWN. Never guess it from a name"), mode);
    }
  });

  test("a skipped clientGender searches as UNKNOWN, while the model's schema still requires it", async () => {
    const schema = createAgentTools().searchConsultants.inputSchema;
    const parsed = await schema.validate({ category: "FAMILY", need: "خلافات زوجية" });
    assert.equal(parsed.success, true);
    assert.equal(parsed.value.clientGender, "UNKNOWN");
    assert.equal((await schema.validate({ category: "FAMILY", clientGender: "OTHER" })).success, false);
    assert.ok((await schema.jsonSchema).required.includes("clientGender"));

    // "no preference" written as a consultant gender is no filter, never a failed search
    for (const gender of ["UNKNOWN", "ANY", "BOTH", null]) {
      const loose = await schema.validate({ category: "FAMILY", clientGender: "UNKNOWN", gender });
      assert.equal(loose.success, true, String(gender));
      assert.equal(loose.value.gender, undefined);
    }
    assert.equal((await schema.validate({ category: "FAMILY", clientGender: "UNKNOWN", gender: "OTHER" })).success, false);

    // the validated input runs the search like an explicit UNKNOWN
    await run(createAgentTools(), "searchConsultants", parsed.value);
    assert.equal(world.filters[0].clientGender, undefined);
    assert.equal(world.filters[0].category, "FAMILY");
  });

  test("a name search keeps a consultant who doesn't serve the client, and tells the model", async () => {
    world.rows = [row(1, { name: "خلود الفارس", audience: "WOMEN_ONLY" })];
    const tools = createAgentTools();
    const input = { name: "خلود الفارس", clientGender: "MALE" };
    const output = await run(tools, "searchConsultants", input);
    assert.equal(world.filters[0].clientGender, undefined);
    assert.deepEqual(output.consultants.map((c: any) => c.cid), [1]);
    const view = await tools.searchConsultants.toModelOutput({ toolCallId: "t1", input, output });
    assert.deepEqual(view.value.audienceMismatch, [1]);
    assert.ok(view.value.audience.includes("Never prepare a booking with them"));

    // the same consultant for a woman, or an unknown client: no mismatch
    for (const clientGender of ["FEMALE", "UNKNOWN"]) {
      const v = await tools.searchConsultants.toModelOutput({ toolCallId: "t1", input: { ...input, clientGender }, output });
      assert.equal(v.value.audienceMismatch, undefined, clientGender);
    }
  });

  test("no one has the whole name: the closest by its words, said as name_close", async () => {
    world.rowsFor = (f) => (f.name === "سحر" ? [row(1, { name: "سحر الأحمري" })] : []);
    const result = await run(createAgentTools(), "searchConsultants", { name: "د. سحر العتيبي" });
    // the whole name, then its words of 3 letters or more, the title dropped
    assert.deepEqual(world.filters.map((f) => f.name), ["د. سحر العتيبي", "سحر", "العتيبي"]);
    assert.equal(result.note, "name_close");
    assert.deepEqual(result.consultants.map((c: any) => c.cid), [1]);
  });

  test("no one close either: name_not_found, and the model is told never to search again", async () => {
    world.rowsFor = () => [];
    const tools = createAgentTools();
    const input = { name: "زيد الفلاني" };
    const output = await run(tools, "searchConsultants", input);
    assert.deepEqual(output, { consultants: [], note: "name_not_found" });
    const view = await tools.searchConsultants.toModelOutput({ toolCallId: "t1", input, output });
    assert.ok(view.value.instruction.includes("Never search that name again"));
  });

  test("several cards: the model is told not to list the names", async () => {
    const tools = createAgentTools();
    const output = await run(tools, "searchConsultants", {});
    const view = await tools.searchConsultants.toModelOutput({ toolCallId: "t1", input: {}, output });
    assert.ok(view.value.instruction.includes("Don't list or repeat the names"));
  });

  test("the audience is on the card and in the model's view", async () => {
    world.rows = [row(1, { audience: "WOMEN_ONLY" }), row(2)];
    const tools = createAgentTools();
    const output = await run(tools, "searchConsultants", {});
    assert.equal(output.consultants.find((c: any) => c.cid === 1).audience, "WOMEN_ONLY");
    const view = await tools.searchConsultants.toModelOutput({ toolCallId: "t1", input: {}, output });
    assert.equal(view.value.consultants.find((c: any) => c.cid === 1).audience, "WOMEN_ONLY");
  });
});

describe("getConsultant", () => {
  const consultant = (preference: string) => ({
    cid: 1,
    name: "سحر الأحمري",
    title: "مستشارة أسرية",
    image: null,
    gender: "FEMALE",
    preference,
    category: "FAMILY",
    rate: 4.8,
    reviews: 12,
    years: 5,
    specialties: [],
    nabout: "",
  });

  test("a one-gender consultant: the audience and the instruction to say it before booking", async () => {
    world.consultant = consultant("WOMEN_ONLY");
    const tools = createAgentTools();
    const output = await run(tools, "getConsultant", { cid: 1 });
    assert.equal(output.consultant.audience, "WOMEN_ONLY");
    const view = await tools.getConsultant.toModelOutput({ toolCallId: "t1", input: { cid: 1 }, output });
    assert.equal(view.value.audience, "WOMEN_ONLY");
    assert.ok(view.value.instruction.includes("never prepare that booking"));
  });

  test("a consultant for both: no audience instruction", async () => {
    world.consultant = consultant("BOTH");
    const tools = createAgentTools();
    const output = await run(tools, "getConsultant", { cid: 1 });
    const view = await tools.getConsultant.toModelOutput({ toolCallId: "t1", input: { cid: 1 }, output });
    assert.equal(view.value.instruction, undefined);
  });

  test("the bio and the title reach the card and the model without contact details", async () => {
    world.consultant = {
      ...consultant("BOTH"),
      title: "مستشارة أسرية، واتساب 0551234567",
      nabout: "<p>خبرة 8 سنوات. تواصل معي خارج المنصة على sara@mail.com. أقدّم جلسات زوجية.</p>",
    };
    const tools = createAgentTools();
    const output = await run(tools, "getConsultant", { cid: 1 });
    const view = await tools.getConsultant.toModelOutput({ toolCallId: "t1", input: { cid: 1 }, output });
    for (const shown of [JSON.stringify(output), JSON.stringify(view)]) {
      for (const bit of ["0551234567", "واتساب", "sara@mail.com", "خارج المنصة"]) assert.ok(!shown.includes(bit), bit);
      assert.ok(shown.includes("أقدّم جلسات زوجية"));
    }
    assert.equal(output.consultant.title, "مستشارة أسرية");
  });

  test("searchConsultants' cards: the title without contact details", async () => {
    world.rows = [row(1, { title: "مستشار نفسي @coach_ali" })];
    const output = await run(createAgentTools(), "searchConsultants", {});
    assert.equal(output.consultants[0].title, "مستشار نفسي");
  });
});

describe("nameKey", () => {
  const { nameKey } = require("@/lib/ai-agent/arabic");

  test("folds the letter forms and spaces, and drops leading titles", () => {
    assert.equal(nameKey("د. سحر  الأحمري"), nameKey("سحر الاحمري"));
    assert.equal(nameKey("الدكتورة سارة"), nameKey("ساره"));
    assert.equal(nameKey("الأستاذ علي"), nameKey("علي"));
    assert.equal(nameKey("أ. منى"), nameKey("منى"));
  });

  test("a title alone stays (it is the whole query); other letters still differ", () => {
    assert.notEqual(nameKey("الدكتور"), "");
    assert.notEqual(nameKey("سحر"), nameKey("سمر"));
  });
});

describe("showSafety", () => {
  test("crisis: the card's kind with 911 and 937", async () => {
    const result = await run(createAgentTools(), "showSafety", { kind: "crisis" });
    assert.equal(result.kind, "crisis");
    assert.deepEqual(result.numbers.map((n: any) => n.number), ["911", "937"]);
  });

  test("abuse: the card's kind with 1919 and 911", async () => {
    const result = await run(createAgentTools(), "showSafety", { kind: "abuse" });
    assert.equal(result.kind, "abuse");
    assert.deepEqual(result.numbers.map((n: any) => n.number), ["1919", "911"]);
  });

  test("the model reads no safety text, only that the card is shown and to write nothing", async () => {
    const tools = createAgentTools();
    const output = await run(tools, "showSafety", { kind: "crisis" });
    const view = tools.showSafety.toModelOutput({ toolCallId: "t1", input: { kind: "crisis" }, output });
    const text = JSON.stringify(view);
    assert.ok(!text.includes("911") && !text.includes("سلامتك"));
    assert.ok(text.includes("Write nothing"));
  });
});

describe("showSignIn", () => {
  test("the card's links are fixed, whatever the reason", async () => {
    for (const reason of ["booking", "orders"]) {
      const result = await run(createAgentTools(), "showSignIn", { reason });
      assert.deepEqual(result, {
        reason,
        loginUrl: "/login?callbackUrl=%2Fshwerni-ai-agent",
        registerUrl: "/register?callbackUrl=%2Fshwerni-ai-agent",
      });
      assert.equal(showSignInOutput.safeParse(result).success, true);
    }
  });

  test("a forged link fails the output schema", () => {
    const forged = { reason: "booking", loginUrl: "https://evil.example/login", registerUrl: "/register" };
    assert.equal(showSignInOutput.safeParse(forged).success, false);
  });

  test("the model reads no link and is told not to ask for contact details", async () => {
    const tools = createAgentTools();
    const output = await run(tools, "showSignIn", { reason: "orders" });
    const view = tools.showSignIn.toModelOutput({ toolCallId: "t1", input: { reason: "orders" }, output });
    const text = JSON.stringify(view);
    assert.ok(!text.includes("/login") && !text.includes("/register"));
    assert.ok(text.includes("Never ask for their name, phone or order number"));
  });
});

describe("toolsForMode", () => {
  const names = (mode: string) => Object.keys(toolsForMode(createAgentTools(), mode)).sort();

  test("each mode gets exactly its listed tools", () => {
    for (const mode of ["guest", "client", "consultant", "other"]) {
      assert.deepEqual(names(mode), [...AGENT_MODE_TOOLS[mode]].sort(), mode);
    }
  });

  test("a guest can't book; a client gets no sign-in card", () => {
    assert.ok(!names("guest").includes("prepareBooking"));
    assert.ok(names("guest").includes("showSignIn"));
    assert.ok(names("client").includes("prepareBooking"));
    assert.ok(!names("client").includes("showSignIn"));
  });

  test("a consultant gets no booking, recommendation or availability tools", () => {
    for (const name of ["prepareBooking", "searchConsultants", "getConsultant", "getAvailableTimes", "showSignIn"]) {
      assert.ok(!names("consultant").includes(name), name);
    }
  });

  test("other roles can browse but not book", () => {
    assert.ok(!names("other").includes("prepareBooking"));
    assert.ok(!names("other").includes("showSignIn"));
    assert.ok(names("other").includes("searchConsultants"));
  });
});

describe("getActiveOffers", () => {
  test("more coupons than the cards: the top ones, the real total and hasMore", async () => {
    world.coupons = Array.from({ length: 12 }, (_, i) => coupon(i + 1, i === 0 ? null : 100 + i));
    const output = await run(createAgentTools(), "getActiveOffers", {});
    assert.equal(output.coupons.length, MAX_OFFER_COUPONS);
    assert.equal(output.total, 12);
    assert.equal(output.hasMore, true);
    assert.equal(output.coupons[0].scope, "platform");
    assert.ok(getActiveOffersOutput.safeParse(output).success);
  });

  test("all of them fit: no hasMore", async () => {
    world.coupons = [coupon(1), coupon(2, 7)];
    const output = await run(createAgentTools(), "getActiveOffers", {});
    assert.equal(output.total, 2);
    assert.equal(output.hasMore, false);
  });

  test("the model reads the shown count and the total apart, never the shown count as `coupons`", async () => {
    world.coupons = Array.from({ length: 9 }, (_, i) => coupon(i + 1, 200 + i));
    const tools = createAgentTools();
    const output = await run(tools, "getActiveOffers", {});
    const view = await tools.getActiveOffers.toModelOutput({ toolCallId: "t1", input: {}, output });
    assert.equal(view.value.shownCoupons, MAX_OFFER_COUPONS);
    assert.equal(view.value.totalCoupons, 9);
    assert.equal(view.value.hasMore, true);
    assert.match(view.value.note, /Never give a total unless it is totalCoupons/);
    assert.equal(view.value.coupons, undefined);
    // no codes or percents in the model's view
    assert.ok(!JSON.stringify(view).includes("CODE0"));
  });

  test("no more to show: no note", async () => {
    world.coupons = [coupon(1)];
    const tools = createAgentTools();
    const output = await run(tools, "getActiveOffers", {});
    const view = await tools.getActiveOffers.toModelOutput({ toolCallId: "t1", input: {}, output });
    assert.equal(view.value.hasMore, false);
    assert.equal(view.value.note, undefined);
  });

  test("a consultant's name or a category reaches the coupon read", async () => {
    await run(createAgentTools(), "getActiveOffers", { consultantName: "سارة", category: "FAMILY" });
    assert.deepEqual(world.couponReads.at(-1), {
      limit: MAX_OFFER_COUPONS,
      filters: { consultantName: "سارة", category: "FAMILY" },
    });
  });

  test("a part saved before total and hasMore still reads, as unknown total and no more", () => {
    const old = { coupons: [], discounts: [], campaign: null };
    const parsed = getActiveOffersOutput.safeParse(old);
    assert.ok(parsed.success);
    assert.equal(parsed.data.total, null);
    assert.equal(parsed.data.hasMore, false);
  });

  test("the prompt forbids a count that isn't the total, and asking whether to show them", () => {
    const { buildInstructions } = require("@/lib/ai-agent/prompt");
    for (const mode of ["guest", "client", "other"]) {
      const text = buildInstructions(mode);
      assert.match(text, /never say how many coupons there are unless the number is getActiveOffers' totalCoupons/);
      assert.match(text, /تحب أشوفهم/);
      assert.match(text, /صفحة الكوبونات/);
    }
  });
});

describe("prepareAgentStep", () => {
  test("tools are off on the last allowed step only", () => {
    assert.deepEqual(prepareAgentStep({ stepNumber: 0 }), {});
    assert.deepEqual(prepareAgentStep({ stepNumber: MAX_TOOL_STEPS - 2 }), {});
    assert.deepEqual(prepareAgentStep({ stepNumber: MAX_TOOL_STEPS - 1 }), { toolChoice: "none" });
  });
});
