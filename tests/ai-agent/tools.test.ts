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
};

const world = {
  rows: [] as Row[],
  slots: [] as { cid: number; date: string | null; time: string | null }[],
  costs: {} as Record<number, number>,
  candidateReads: 0,
};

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
  ...over,
});

// ---------------------------------------------------------------------------------------------
// stand-ins
// ---------------------------------------------------------------------------------------------
stubModule("@/data/ai-agent/consultants", {
  getAgentCandidates: async () => {
    world.candidateReads++;
    return world.rows;
  },
  getAgentNextSlots: async () => world.slots,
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
stubModule("@/data/consultant", { getConsultant: async () => null });
stubModule("@/data/mobile/next-slots", { getNextSlots: async () => [] });
stubModule("@/data/ai-agent/articles", { searchAgentArticles: async () => [] });
stubModule("@/data/ai-agent/offers", {
  getAgentCoupons: async () => [],
  getAgentActiveDiscounts: async () => [],
});
stubModule("@/constants/ai-agent/services", { getAvailableServices: async () => [] });

const { createAgentTools, toolsForMode } = require("@/lib/ai-agent/tools");
const { prepareAgentStep } = require("@/lib/ai-agent/agent");
const { AGENT_MODE_TOOLS, searchConsultantsOutput, showSignInOutput } = require("@/lib/ai-agent/schemas");
const { MAX_TOOL_STEPS } = require("@/constants/ai-agent/limits");

// a tool's execute, as the sdk calls it
const run = (tools: any, name: string, input: unknown) =>
  tools[name].execute(input, { toolCallId: "t1", messages: [] });

beforeEach(() => {
  world.rows = [row(1), row(2)];
  world.slots = [
    { cid: 1, date: "2026-12-18", time: "10:00" },
    { cid: 2, date: "2026-12-18", time: "11:00" },
  ];
  world.costs = { 1: 300, 2: 100 };
  world.candidateReads = 0;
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

  test("returns public fields only, in the schema's shape, at most five", async () => {
    world.rows = Array.from({ length: 8 }, (_, i) => ({ ...row(i + 1), phone: "0500000000", commission: 60 }) as any);
    world.costs = Object.fromEntries(world.rows.map((r) => [r.cid, 150]));
    const result = await run(createAgentTools(), "searchConsultants", {});
    assert.equal(result.consultants.length, 5);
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

describe("prepareAgentStep", () => {
  test("tools are off on the last allowed step only", () => {
    assert.deepEqual(prepareAgentStep({ stepNumber: 0 }), {});
    assert.deepEqual(prepareAgentStep({ stepNumber: MAX_TOOL_STEPS - 2 }), {});
    assert.deepEqual(prepareAgentStep({ stepNumber: MAX_TOOL_STEPS - 1 }), { toolChoice: "none" });
  });
});
