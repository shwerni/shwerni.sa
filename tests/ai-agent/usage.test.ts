/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: the usage log and the spend caps. the riyadh day, the cost estimate, the ip's
// hmac, the budget setting, the spend check (the day's budget and one requester's share), the chat
// route's gate before any model call (the fixed replies and their rows, never message text), the
// confirm and change rows, and the fallback that replaces a failed model call. the database is an
// in-memory usage table; the session, the rate limiter and the agent are stubbed
import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";

// ---------------------------------------------------------------------------------------------
// the in-memory usage table and settings
// ---------------------------------------------------------------------------------------------
type Row = Record<string, any>;

const store = {
  rows: [] as Row[],
  setting: undefined as unknown,
  // the guests' share setting (ai_agent/daily_budget_guest_sar)
  guestSetting: undefined as unknown,
  aggregates: [] as any[],
  // the current terms accepted
  consent: true,
};

const inScope = (row: Row, where: any) =>
  row.createdAt >= where.createdAt.gte &&
  Object.entries(where).every(([key, value]) => key === "createdAt" || row[key] === value);

const db: any = {
  aiAgentUsageLog: {
    create: async ({ data }: any) => {
      store.rows.push({ createdAt: new Date(), ...data });
      return { id: `r${store.rows.length}` };
    },
    aggregate: async ({ where }: any) => {
      store.aggregates.push(where);
      const rows = store.rows.filter((row) => inScope(row, where));
      return { _sum: { costSar: rows.length ? rows.reduce((sum, row) => sum + row.costSar, 0) : null } };
    },
  },
  setting: {
    findUnique: async ({ where }: any) => {
      const value = where.category_subKey.subKey === "daily_budget_guest_sar" ? store.guestSetting : store.setting;
      return value === undefined ? null : { value };
    },
  },
  // the consent (accepted) and the saved chat (tests/ai-agent/saved-chats.test.ts covers both)
  aiAgentConsent: { findUnique: async () => (store.consent ? { id: "k1" } : null) },
  aiAgentConversation: {
    create: async () => ({ id: "c1" }),
    updateMany: async () => ({ count: 1 }),
  },
  aiAgentMessage: { create: async () => ({ id: "m1" }) },
  $transaction: async (arg: any) => (typeof arg === "function" ? arg(db) : Promise.all(arg)),
};
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });

// ---------------------------------------------------------------------------------------------
// the world (reset before each test)
// ---------------------------------------------------------------------------------------------
type Session = { id: string; name: string; phone: string; role: string };

const world = {
  session: null as Session | null,
  blocked: [] as string[],
  // the agent's runs, and what the stand-in does
  turns: 0,
  agent: "ok" as "ok" | "throw",
  cookie: undefined as string | undefined,
};

stubModule("@/lib/auth/guards", { sessionUser: async () => world.session });
stubModule("@/data/ai-agent/identity", { getAgentConsultantCid: async () => null });
stubModule("@/lib/rate-limit", {
  rateLimit: async (key: string) => !world.blocked.some((prefix) => key.startsWith(prefix)),
  getClientIp: async () => "1.2.3.4",
});
stubModule("@/lib/ai-agent/preview", { hasAgentAccess: () => true });
// botid says human, no alert goes out (tests/ai-agent/bot-protection.test.ts covers both)
stubModule("@/lib/bot-protection", { checkHuman: async () => true });
stubModule("@/lib/api/telegram/telegram", { telegramAdmin: async () => true });
stubModule("next/headers", {
  cookies: async () => ({
    get: () => (world.cookie ? { value: world.cookie } : undefined),
    set: (_name: string, value: string) => (world.cookie = value),
  }),
});
// the agent: its tokens on the meter, then the end (the real one does both through the stream)
stubModule("@/lib/ai-agent/agent", {
  agentTurn: async (_messages: unknown, _tools: unknown, _signal: unknown, _mode: string, options: any) => {
    world.turns += 1;
    if (world.agent === "throw") throw new Error("boom");
    const { meter } = options;
    meter.agent = { model: "gpt-4.1-mini", input: 10_000, cached: 8_000, output: 500 };
    meter.safety = { ...meter.safety, model: "gpt-4.1-mini", input: 600, cached: 0, output: 5, level: "none" };
    meter.steps = 2;
    meter.tools = ["searchConsultants"];
    meter.settle();
    usage.endMeter(meter, false);
    return new Response("ok");
  },
});

const realAi = require("ai");
const usage = require("@/lib/ai-agent/usage");
const budget = require("@/lib/ai-agent/budget");
const usageLog = require("@/lib/ai-agent/usage-log");
const { withFallback } = require("@/lib/ai-agent/reply-stream");
const { POST } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/chat/route");
const { LIMIT_REASONS, MESSAGE_LIMIT_LINE, SUPPORT_WHATSAPP, UNAVAILABLE_LINE } = require("@/constants/ai-agent/copy");
const {
  AI_AGENT_DAILY_BUDGET_GUEST_SAR,
  AI_AGENT_DAILY_BUDGET_SAR,
  AI_AGENT_USER_COST_SAR_DAY,
} = require("@/constants/ai-agent/limits");

const GUEST_ID = "a".repeat(32);
const GUEST_KEY = createHash("sha256").update(GUEST_ID).digest("hex");
const CLIENT: Session = { id: "u1", name: "نورة", phone: "966551234567", role: "USER" };
const SECRET = "test-secret";
const IP_HASH = createHmac("sha256", SECRET).update("1.2.3.4").digest("hex");
const TEXT = "أبغى أحجز جلسة بكرة";

// a row already spent today
const spent = (over: Row) =>
  store.rows.push({ createdAt: new Date(), costSar: 0, userId: null, guestKey: null, ipHash: null, ...over });

// the streamed reply, read the way the page reads it
async function replyOf(response: Response) {
  const chunks = realAi.parseJsonEventStream({ stream: response.body, schema: realAi.uiMessageChunkSchema }).pipeThrough(
    new TransformStream({
      transform(result: any, controller) {
        if (!result.success) throw result.error;
        controller.enqueue(result.value);
      },
    }),
  );
  let message: any = null;
  for await (const snapshot of realAi.readUIMessageStream({ stream: chunks })) message = snapshot;
  return message;
}

const partsOf = (message: any) => message.parts.filter((p: any) => p.type !== "step-start");

const chat = () =>
  POST({
    cookies: { get: () => ({ value: "preview" }) },
    // a guest's and a client's chats are saved: the saved body
    json: async () => ({ message: { id: "1", role: "user", parts: [{ type: "text", text: TEXT }] } }),
    signal: new AbortController().signal,
  } as any);

// the rows written after the reply ended (the write runs after the response)
async function rowsAfter(count: number) {
  for (let i = 0; i < 100 && store.rows.length < count; i++) await new Promise((resolve) => setTimeout(resolve, 5));
  return store.rows;
}

const secretBefore = process.env.AI_AGENT_IP_HASH_SECRET;

beforeEach(() => {
  store.rows = [];
  store.setting = undefined;
  store.guestSetting = undefined;
  store.aggregates = [];
  store.consent = true;
  world.session = null;
  world.blocked = [];
  world.turns = 0;
  world.agent = "ok";
  world.cookie = GUEST_ID;
  process.env.AI_AGENT_IP_HASH_SECRET = SECRET;
  budget.resetBudgetCache();
});

afterEach(() => {
  if (secretBefore === undefined) delete process.env.AI_AGENT_IP_HASH_SECRET;
  else process.env.AI_AGENT_IP_HASH_SECRET = secretBefore;
});

// ---------------------------------------------------------------------------------------------
// the pieces
// ---------------------------------------------------------------------------------------------
describe("riyadh day", () => {
  test("starts at 21:00 utc the day before, and turns over at riyadh midnight", () => {
    assert.equal(budget.riyadhDayStart(new Date("2026-12-28T20:59:59Z")).toISOString(), "2026-12-27T21:00:00.000Z");
    assert.equal(budget.riyadhDayStart(new Date("2026-12-28T21:00:00Z")).toISOString(), "2026-12-28T21:00:00.000Z");
    assert.equal(budget.riyadhDayStart(new Date("2026-12-28T00:30:00Z")).toISOString(), "2026-12-27T21:00:00.000Z");
  });
});

describe("cost", () => {
  test("uncached input, cached input and output at the model's prices; the safety check counts too", () => {
    const meter = usage.newTurnMeter();
    meter.agent = { model: "gpt-4.1-mini", input: 10_000, cached: 8_000, output: 500 };
    // 2,000 × 0.40 + 8,000 × 0.10 + 500 × 1.60 = 2,400 per million
    assert.ok(Math.abs(usage.costOf(meter).usd - 0.0024) < 1e-12);
    meter.safety = { ...meter.safety, model: "gpt-4.1-mini", input: 1_000, cached: 0, output: 0 };
    const { usd, sar } = usage.costOf(meter);
    assert.ok(Math.abs(usd - 0.0028) < 1e-12);
    assert.ok(Math.abs(sar - 0.0028 * 3.75) < 1e-12);
  });

  test("no model (a fixed reply) or an unknown one costs nothing", () => {
    const meter = usage.newTurnMeter();
    assert.deepEqual(usage.costOf(meter), { usd: 0, sar: 0 });
    meter.agent = { model: "some-model", input: 1_000, cached: 0, output: 1_000 };
    assert.deepEqual(usage.costOf(meter), { usd: 0, sar: 0 });
  });

  test("the sdk's usage adds up per step", () => {
    const tokens = { model: "gpt-4.1-mini", input: 0, cached: 0, output: 0 };
    usage.addTokens(tokens, { inputTokens: 100, outputTokens: 10, inputTokenDetails: { cacheReadTokens: 60 } });
    usage.addTokens(tokens, { inputTokens: 50 });
    usage.addTokens(tokens, undefined);
    assert.deepEqual(tokens, { model: "gpt-4.1-mini", input: 150, cached: 60, output: 10 });
  });

  test("error codes: the provider's status class, the timeout, anything else", () => {
    assert.equal(usage.errorCodeOf({ statusCode: 429 }, false), "openai_429");
    assert.equal(usage.errorCodeOf({ statusCode: 503 }, false), "openai_5xx");
    assert.equal(usage.errorCodeOf({ statusCode: 401 }, false), "openai_4xx");
    assert.equal(usage.errorCodeOf(new Error("x"), false), "server_error");
    assert.equal(usage.errorCodeOf({ statusCode: 429 }, true), "timeout");
  });

  // a provider error as the sdk builds it: the request's body (prompt, messages, tool inputs) and
  // the response ride on the error
  const providerError = () => {
    const error: any = new Error("Rate limit reached for gpt-4.1 in organization org-abc on tokens: نورة 0551234567");
    error.name = "AI_APICallError";
    error.statusCode = 429;
    error.url = "https://api.openai.com/v1/responses";
    error.requestBodyValues = {
      instructions: "You are Shwerni's booking assistant…",
      input: [{ role: "user", content: "اسمي نورة ورقمي 0551234567 أبغى مستشار" }],
      tools: [{ name: "prepareBooking", arguments: '{"name":"نورة","phone":"0551234567"}' }],
    };
    error.responseBody = '{"error":{"message":"…"}}';
    return error;
  };
  const SECRETS = ["نورة", "0551234567", "Shwerni's booking assistant", "prepareBooking", "org-abc", "api.openai.com", "Rate limit"];

  test("an error's log line: the code, the status and a short name only", () => {
    assert.equal(usage.errorLineOf(providerError(), false), "code=openai_429 status=429 name=AI_APICallError");
    assert.equal(usage.errorLineOf(providerError(), true), "code=timeout status=429 name=AI_APICallError");
    assert.equal(usage.errorLineOf(new TypeError("cannot read 0551234567"), false), "code=server_error name=TypeError");
    // a name that isn't a plain identifier, and a thrown non-error, print nothing of their own
    const odd = new Error("x");
    odd.name = "Error: اسمي نورة 0551234567";
    assert.equal(usage.errorLineOf(odd, false), "code=server_error name=unknown");
    assert.equal(usage.errorLineOf("اسمي نورة 0551234567", false), "code=server_error name=string");
    for (const line of [usage.errorLineOf(providerError(), false), usage.errorLineOf(odd, false)])
      for (const secret of SECRETS) assert.ok(!line.includes(secret), `${secret} leaked: ${line}`);
  });

  test("a database error's line: its code, never the query's values", () => {
    // prisma's message holds the call with its arguments (the message parts, a name, a phone)
    const prisma: any = new Error(
      'Invalid `prisma.aiAgentMessage.create()` invocation:\n{ data: { parts: [{ type: "text", text: "اسمي نورة 0551234567" }] } }\nUnique constraint failed',
    );
    prisma.name = "PrismaClientKnownRequestError";
    prisma.code = "P2002";
    prisma.meta = { target: ["phone"], modelName: "AiAgentMessage" };
    const line = usage.errorLineOf(prisma);
    assert.equal(line, "code=server_error name=PrismaClientKnownRequestError detail=P2002");
    for (const secret of ["نورة", "0551234567", "invocation", "parts"]) assert.ok(!line.includes(secret));

    // a system code is kept; a code that isn't a plain identifier isn't printed
    assert.equal(usage.errorLineOf(Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" })), "code=server_error name=Error detail=ECONNRESET");
    assert.equal(usage.errorLineOf(Object.assign(new Error("x"), { code: "phone 0551234567" })), "code=server_error name=Error");
  });

  test("the agent's run never hands an error object to the console", () => {
    const { readFileSync } = require("node:fs");
    const path = require("node:path");
    const source: string = readFileSync(path.join(process.cwd(), "lib/ai-agent/agent.ts"), "utf8");
    const calls = [...source.matchAll(/console\.(?:error|warn|log|info|debug)\(([\s\S]*?)\);/g)].map((m) => m[1]);
    assert.ok(calls.length > 0);
    for (const args of calls) {
      assert.ok(!/(^|,)\s*(error|err|e)\s*($|,)/.test(args), `an error object is logged: console(${args})`);
      assert.ok(args.includes("errorLineOf(") || !args.includes("error"), `not through errorLineOf: console(${args})`);
    }
  });
});

describe("ip hash", () => {
  test("an hmac-sha256 with the server secret, never a plain hash of the ip", () => {
    assert.equal(usage.ipHashOf("1.2.3.4"), IP_HASH);
    assert.notEqual(usage.ipHashOf("1.2.3.4"), createHash("sha256").update("1.2.3.4").digest("hex"));
    process.env.AI_AGENT_IP_HASH_SECRET = "another";
    assert.notEqual(usage.ipHashOf("1.2.3.4"), IP_HASH);
  });

  test("without the secret: no hash", () => {
    delete process.env.AI_AGENT_IP_HASH_SECRET;
    assert.equal(usage.ipHashOf("1.2.3.4"), null);
  });
});

describe("budget setting", () => {
  test("missing: the default", async () => {
    assert.equal(await budget.dailyBudgetSar(), AI_AGENT_DAILY_BUDGET_SAR);
  });

  test("a positive number, or a numeric string", async () => {
    store.setting = 35;
    assert.equal(await budget.dailyBudgetSar(), 35);
    budget.resetBudgetCache();
    store.setting = "12.5";
    assert.equal(await budget.dailyBudgetSar(), 12.5);
  });

  test("zero, negative, text or an object: the default", async () => {
    for (const value of [0, -1, "abc", "", { sar: 5 }, null]) {
      budget.resetBudgetCache();
      store.setting = value;
      assert.equal(await budget.dailyBudgetSar(), AI_AGENT_DAILY_BUDGET_SAR, JSON.stringify(value));
    }
  });

  test("read once a minute: a change shows after the cache", async () => {
    store.setting = 30;
    assert.equal(await budget.dailyBudgetSar(), 30);
    store.setting = 40;
    assert.equal(await budget.dailyBudgetSar(), 30);
    budget.resetBudgetCache();
    assert.equal(await budget.dailyBudgetSar(), 40);
  });
});

describe("spend check", () => {
  const guest = { userId: null, guestKey: GUEST_KEY };
  const client = { userId: "u1", guestKey: GUEST_KEY };

  test("under everything: ok; the reads are since riyadh midnight", async () => {
    spent({ costSar: 5 });
    assert.equal(await budget.spendCheck(guest, IP_HASH), "ok");
    for (const where of store.aggregates) assert.equal(where.createdAt.gte.getTime(), budget.riyadhDayStart().getTime());
  });

  test("the day's spend at or over the budget: budget_cap, before any share", async () => {
    spent({ costSar: AI_AGENT_DAILY_BUDGET_SAR - AI_AGENT_USER_COST_SAR_DAY });
    spent({ costSar: AI_AGENT_USER_COST_SAR_DAY, userId: "u1" });
    assert.equal(await budget.spendCheck(client, null), "budget_cap");
    store.setting = 25;
    budget.resetBudgetCache();
    assert.equal(await budget.spendCheck(client, null), "user_cost");
  });

  test("yesterday's spend doesn't count", async () => {
    store.rows.push({ createdAt: new Date(budget.riyadhDayStart().getTime() - 1), costSar: 50, userId: "u1" });
    assert.equal(await budget.spendCheck(client, null), "ok");
  });

  test("a signed-in account: its own share only (the guest cookie and the ip don't count)", async () => {
    spent({ costSar: AI_AGENT_USER_COST_SAR_DAY, guestKey: GUEST_KEY });
    spent({ costSar: AI_AGENT_USER_COST_SAR_DAY, ipHash: IP_HASH });
    assert.equal(await budget.spendCheck(client, IP_HASH), "ok");
    spent({ costSar: AI_AGENT_USER_COST_SAR_DAY - 0.01, userId: "u1" });
    assert.equal(await budget.spendCheck(client, IP_HASH), "ok");
    spent({ costSar: 0.01, userId: "u1" });
    assert.equal(await budget.spendCheck(client, IP_HASH), "user_cost");
  });

  test("a guest: the guest cookie's share, and the ip's", async () => {
    spent({ costSar: AI_AGENT_USER_COST_SAR_DAY, guestKey: GUEST_KEY });
    assert.equal(await budget.spendCheck(guest, IP_HASH), "user_cost");
    store.rows = [];
    spent({ costSar: AI_AGENT_USER_COST_SAR_DAY, ipHash: IP_HASH, guestKey: "another" });
    assert.equal(await budget.spendCheck(guest, IP_HASH), "user_cost");
  });

  test("no ip hash (no secret): the ip's share isn't read", async () => {
    spent({ costSar: AI_AGENT_USER_COST_SAR_DAY, ipHash: IP_HASH, guestKey: "another" });
    assert.equal(await budget.spendCheck(guest, null), "ok");
    assert.ok(!store.aggregates.some((where) => "ipHash" in where));
  });

  test("the guests' share (all guests together): a guest stops at it, a signed-in account goes on to the full budget", async () => {
    assert.equal(AI_AGENT_DAILY_BUDGET_GUEST_SAR, 8);
    // many guests, each under its own share, together at the guests' share
    for (let i = 0; i < 16; i++) spent({ costSar: AI_AGENT_DAILY_BUDGET_GUEST_SAR / 16, mode: "GUEST", guestKey: `g${i}` });
    assert.equal(await budget.spendCheck(guest, IP_HASH), "guest_cap");
    assert.equal(await budget.spendCheck(client, IP_HASH), "ok");
    // signed-in spend up to the full budget: everyone stops
    spent({ costSar: AI_AGENT_DAILY_BUDGET_SAR - AI_AGENT_DAILY_BUDGET_GUEST_SAR, mode: "CLIENT", userId: "u2" });
    assert.equal(await budget.spendCheck(client, IP_HASH), "budget_cap");
    assert.equal(await budget.spendCheck(guest, IP_HASH), "budget_cap");
  });

  test("the guests' share: just under it is ok; signed-in spend doesn't count toward it", async () => {
    spent({ costSar: AI_AGENT_DAILY_BUDGET_GUEST_SAR - 0.01, mode: "GUEST", guestKey: "another" });
    spent({ costSar: 5, mode: "CLIENT", userId: "u2" });
    assert.equal(await budget.spendCheck(guest, IP_HASH), "ok");
    assert.ok(store.aggregates.some((where) => where.mode === "GUEST"));
  });

  test("the guests' share comes from its own setting (a positive number, else 8); a signed-in check doesn't read it", async () => {
    store.guestSetting = 3;
    spent({ costSar: 3, mode: "GUEST", guestKey: "another" });
    assert.equal(await budget.guestBudgetSar(), 3);
    assert.equal(await budget.spendCheck(guest, null), "guest_cap");
    budget.resetBudgetCache();
    store.guestSetting = "5";
    assert.equal(await budget.spendCheck(guest, null), "ok");
    for (const value of [0, -2, "abc", null]) {
      budget.resetBudgetCache();
      store.guestSetting = value;
      assert.equal(await budget.guestBudgetSar(), AI_AGENT_DAILY_BUDGET_GUEST_SAR, JSON.stringify(value));
    }
    // the day's budget keeps its own setting
    assert.equal(await budget.dailyBudgetSar(), AI_AGENT_DAILY_BUDGET_SAR);
    store.aggregates = [];
    await budget.spendCheck(client, null);
    assert.ok(!store.aggregates.some((where) => "mode" in where));
  });
});

// ---------------------------------------------------------------------------------------------
// the chat route
// ---------------------------------------------------------------------------------------------
describe("chat route: usage rows and the caps", () => {
  test("no consent: one REFUSED consent_required row, no tokens, no agent; a guest's and a client's", async () => {
    store.consent = false;
    await replyOf(await chat());
    world.session = CLIENT;
    await replyOf(await chat());
    const rows = await rowsAfter(2);
    assert.equal(world.turns, 0);
    assert.deepEqual(
      rows.map((r) => [r.mode, r.outcome, r.errorCode, r.inputTokens, r.costSar, r.guestKey, r.userId]),
      [
        ["GUEST", "REFUSED", "consent_required", 0, 0, GUEST_KEY, null],
        ["CLIENT", "REFUSED", "consent_required", 0, 0, null, "u1"],
      ],
    );
  });

  test("a turn: one row with the tokens, the cost and the tools, never the text; guest key and ip hash", async () => {
    await replyOf(await chat());
    const [row] = await rowsAfter(1);
    assert.equal(world.turns, 1);
    assert.equal(row.endpoint, "CHAT");
    assert.equal(row.mode, "GUEST");
    assert.equal(row.outcome, "OK");
    assert.equal(row.guestKey, GUEST_KEY);
    assert.equal(row.ipHash, IP_HASH);
    assert.equal(row.userId, null);
    assert.deepEqual([row.inputTokens, row.cachedTokens, row.outputTokens], [10_000, 8_000, 500]);
    assert.deepEqual([row.safetyInputTokens, row.safetyOutputTokens, row.safetyLevel], [600, 5, "none"]);
    assert.deepEqual(row.tools, ["searchConsultants"]);
    assert.ok(row.costSar > 0);
    assert.ok(!JSON.stringify(row).includes(TEXT));
    assert.ok(!JSON.stringify(row).includes("1.2.3.4"));
  });

  test("a signed-in client's row: the user, no guest key", async () => {
    world.session = CLIENT;
    await replyOf(await chat());
    const [row] = await rowsAfter(1);
    assert.equal(row.mode, "CLIENT");
    assert.equal(row.userId, "u1");
    assert.equal(row.guestKey, null);
  });

  test("no secret: the row has no ip hash, and the turn still runs", async () => {
    delete process.env.AI_AGENT_IP_HASH_SECRET;
    await replyOf(await chat());
    const [row] = await rowsAfter(1);
    assert.equal(row.ipHash, null);
    assert.equal(world.turns, 1);
  });

  test("the day's budget used up: no model call, the unavailable line and the support card, a BUDGET_CAP row", async () => {
    spent({ costSar: AI_AGENT_DAILY_BUDGET_SAR });
    const message = await replyOf(await chat());
    assert.equal(world.turns, 0);
    const parts = partsOf(message);
    assert.deepEqual(parts.map((p: any) => p.type), ["text", "tool-getSupport"]);
    assert.equal(parts[0].text, UNAVAILABLE_LINE);
    assert.equal(parts[1].output.url, SUPPORT_WHATSAPP);
    const rows = await rowsAfter(2);
    assert.equal(rows[1].outcome, "BUDGET_CAP");
    assert.equal(rows[1].costSar, 0);
    assert.equal(rows[1].inputTokens, 0);
  });

  test("a guest's share used up: no model call, the sign-in card, the limit line and the support card", async () => {
    spent({ costSar: AI_AGENT_USER_COST_SAR_DAY, guestKey: GUEST_KEY });
    const message = await replyOf(await chat());
    assert.equal(world.turns, 0);
    const parts = partsOf(message);
    assert.deepEqual(parts.map((p: any) => p.type), ["tool-showSignIn", "text", "tool-getSupport"]);
    assert.equal(parts[0].output.reason, "limit");
    assert.equal(parts[1].text, MESSAGE_LIMIT_LINE);
    const rows = await rowsAfter(2);
    assert.deepEqual([rows[1].outcome, rows[1].limitType], ["LIMIT", "user_cost"]);
  });

  test("the guests' share used up: a guest gets the sign-in card and the support line, a LIMIT guest_budget row, no model call", async () => {
    spent({ costSar: AI_AGENT_DAILY_BUDGET_GUEST_SAR, mode: "GUEST", guestKey: "another" });
    const message = await replyOf(await chat());
    assert.equal(world.turns, 0);
    const parts = partsOf(message);
    assert.deepEqual(parts.map((p: any) => p.type), ["tool-showSignIn", "text", "tool-getSupport"]);
    assert.equal(parts[1].text, MESSAGE_LIMIT_LINE);
    const rows = await rowsAfter(2);
    assert.deepEqual([rows[1].outcome, rows[1].limitType, rows[1].costSar], ["LIMIT", "guest_budget", 0]);
  });

  test("the guests' share used up: a signed-in client's turn still runs", async () => {
    world.session = CLIENT;
    spent({ costSar: AI_AGENT_DAILY_BUDGET_GUEST_SAR, mode: "GUEST", guestKey: "another" });
    await replyOf(await chat());
    assert.equal(world.turns, 1);
    const rows = await rowsAfter(2);
    assert.equal(rows[1].outcome, "OK");
  });

  test("a signed-in account's share used up: the limit line and the support card, no sign-in card", async () => {
    world.session = CLIENT;
    spent({ costSar: AI_AGENT_USER_COST_SAR_DAY, userId: "u1" });
    const message = await replyOf(await chat());
    assert.equal(world.turns, 0);
    assert.deepEqual(partsOf(message).map((p: any) => p.type), ["text", "tool-getSupport"]);
    assert.equal(partsOf(message)[0].text, `${LIMIT_REASONS.messages}\n${MESSAGE_LIMIT_LINE}`);
    const rows = await rowsAfter(2);
    assert.deepEqual([rows[1].outcome, rows[1].limitType], ["LIMIT", "user_cost"]);
  });

  test("a daily message cap: a LIMIT row with its type, and the spend isn't read", async () => {
    world.blocked = ["ai-agent:msg:guest:"];
    await replyOf(await chat());
    const [row] = await rowsAfter(1);
    assert.deepEqual([row.outcome, row.limitType], ["LIMIT", "guest_daily"]);
    assert.equal(store.aggregates.length, 0);
  });

  test("the agent throws: the unavailable reply (never the error), an ERROR row", async () => {
    world.agent = "throw";
    const message = await replyOf(await chat());
    assert.equal(partsOf(message)[0].text, UNAVAILABLE_LINE);
    const [row] = await rowsAfter(1);
    assert.deepEqual([row.outcome, row.errorCode], ["ERROR", "server_error"]);
  });

  test("a failed spend read lets the turn run", async () => {
    const aggregate = db.aiAgentUsageLog.aggregate;
    db.aiAgentUsageLog.aggregate = async () => {
      throw new Error("db down");
    };
    try {
      await replyOf(await chat());
      assert.equal(world.turns, 1);
    } finally {
      db.aiAgentUsageLog.aggregate = aggregate;
    }
  });
});

// ---------------------------------------------------------------------------------------------
// outcomes and the confirm and change rows
// ---------------------------------------------------------------------------------------------
describe("outcomes", () => {
  test("a model turn: safety, an error, the client leaving, ok", () => {
    const meter = usage.newTurnMeter();
    assert.deepEqual(usageLog.turnOutcome(meter), { outcome: "OK" });
    meter.aborted = true;
    assert.deepEqual(usageLog.turnOutcome(meter), { outcome: "OK", errorCode: "aborted" });
    meter.errorCode = "openai_429";
    assert.deepEqual(usageLog.turnOutcome(meter), { outcome: "ERROR", errorCode: "openai_429" });
    meter.safety.level = "crisis";
    assert.deepEqual(usageLog.turnOutcome(meter), { outcome: "SAFETY" });
  });

  test("a confirm or a change: ok, its limit, a server failure, a refusal with its reason", () => {
    const limits = { limit: "payment_links" };
    assert.deepEqual(usageLog.endpointOutcome({ ok: true }, limits), { outcome: "OK" });
    assert.deepEqual(usageLog.endpointOutcome({ ok: false, reason: "limit" }, limits), {
      outcome: "LIMIT",
      limitType: "payment_links",
      errorCode: "limit",
    });
    assert.deepEqual(usageLog.endpointOutcome({ ok: false, reason: "server_error" }, limits), {
      outcome: "ERROR",
      errorCode: "server_error",
    });
    for (const reason of ["slot_taken", "price_changed", "expired", "changed"])
      assert.deepEqual(usageLog.endpointOutcome({ ok: false, reason }, limits), { outcome: "REFUSED", errorCode: reason });
  });

  test("a money limit's counter that couldn't answer: ERROR limiter_unavailable (a health problem), never a LIMIT", async () => {
    const limits = { limit: "payment_links" };
    assert.deepEqual(usageLog.endpointOutcome({ ok: false, reason: "limiter_unavailable" }, limits), {
      outcome: "ERROR",
      errorCode: "limiter_unavailable",
    });
    // the confirm's row
    const client = { mode: "client", userId: "u1", guestKey: GUEST_KEY, ip: "1.2.3.4" };
    await usageLog.logEndpointUsage("CONFIRM", client, Date.now() - 50, { ok: false, reason: "limiter_unavailable" }, limits);
    const [row] = store.rows;
    assert.equal(row.outcome, "ERROR");
    assert.equal(row.errorCode, "limiter_unavailable");
    assert.equal(row.limitType, null);
    // a chat turn whose tool hit it: the meter's error code (lib/ai-agent/agent.ts onStepEnd)
    const meter = usage.newTurnMeter();
    meter.errorCode = "limiter_unavailable";
    assert.deepEqual(usageLog.turnOutcome(meter), { outcome: "ERROR", errorCode: "limiter_unavailable" });
  });

  test("a confirm's row: no tokens, no cost, the requester and the outcome", async () => {
    const client = { mode: "client", userId: "u1", guestKey: GUEST_KEY, ip: "1.2.3.4" };
    await usageLog.logEndpointUsage("CONFIRM", client, Date.now() - 50, { ok: false, reason: "slot_taken" }, {});
    const [row] = store.rows;
    assert.equal(row.endpoint, "CONFIRM");
    assert.deepEqual([row.outcome, row.errorCode], ["REFUSED", "slot_taken"]);
    assert.deepEqual([row.inputTokens, row.outputTokens, row.costSar], [0, 0, 0]);
    assert.equal(row.userId, "u1");
    assert.equal(row.guestKey, null);
    assert.equal(row.ipHash, IP_HASH);
    assert.ok(row.totalMs >= 50);
  });

  test("a failed write never throws", async () => {
    const create = db.aiAgentUsageLog.create;
    db.aiAgentUsageLog.create = async () => {
      throw new Error("db down");
    };
    try {
      const client = { mode: "guest", userId: null, guestKey: GUEST_KEY, ip: "1.2.3.4" };
      await usageLog.logEndpointUsage("CHANGE", client, Date.now(), { ok: true }, {});
    } finally {
      db.aiAgentUsageLog.create = create;
    }
  });
});

// ---------------------------------------------------------------------------------------------
// the fallback
// ---------------------------------------------------------------------------------------------
describe("withFallback", () => {
  const streamOf = (chunks: any[], end: "close" | Error = "close") =>
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        if (end === "close") controller.close();
        else controller.error(end);
      },
    });

  async function read(stream: ReadableStream) {
    const chunks: any[] = [];
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return chunks;
      chunks.push(value);
    }
  }

  // what the page builds from the chunks (the reader refuses a broken stream)
  async function messageOf(chunks: any[]) {
    let message: any = null;
    for await (const snapshot of realAi.readUIMessageStream({ stream: streamOf(chunks), terminateOnError: true })) message = snapshot;
    return message;
  }

  const opening = [
    { type: "start" },
    { type: "start-step" },
    { type: "text-start", id: "t1" },
    { type: "text-delta", id: "t1", delta: "لحظة" },
  ];

  test("an error part: what was open is closed, then the unavailable reply; no error reaches the page", async () => {
    const failures: unknown[] = [];
    const chunks = await read(
      withFallback(
        streamOf([...opening, { type: "tool-input-available", toolCallId: "c1", toolName: "getSupport", input: {} }, { type: "error", errorText: "429" }, { type: "text-delta", id: "t1", delta: "x" }]),
        { onFailure: (error: unknown) => failures.push(error), timedOut: () => false },
      ),
    );
    assert.equal(failures.length, 1);
    assert.ok(!chunks.some((c) => c.type === "error"));
    assert.ok(chunks.some((c) => c.type === "text-end" && c.id === "t1"));
    assert.ok(chunks.some((c) => c.type === "tool-output-error" && c.toolCallId === "c1"));
    assert.equal(chunks.at(-1).type, "finish");
    // nothing of the failed run after the fixed reply
    assert.equal(chunks.filter((c) => c.type === "text-delta" && c.delta === "x").length, 0);
    const message = await messageOf(chunks);
    const texts = message.parts.filter((p: any) => p.type === "text").map((p: any) => p.text);
    assert.deepEqual(texts, ["لحظة", UNAVAILABLE_LINE]);
  });

  test("a thrown read before anything: the unavailable reply on its own", async () => {
    const failures: unknown[] = [];
    const chunks = await read(
      withFallback(streamOf([], new Error("network")), { onFailure: (e: unknown) => failures.push(e), timedOut: () => false }),
    );
    assert.equal(failures.length, 1);
    const message = await messageOf(chunks);
    assert.deepEqual(
      message.parts.filter((p: any) => p.type !== "step-start").map((p: any) => p.type),
      ["text", "tool-getSupport"],
    );
  });

  test("an abort: the run's own timeout is a failure; the client leaving passes through", async () => {
    const timedOut = await read(
      withFallback(streamOf([...opening, { type: "abort" }]), { onFailure: () => {}, timedOut: () => true }),
    );
    assert.ok(!timedOut.some((c) => c.type === "abort"));
    assert.equal(timedOut.at(-1).type, "finish");

    const failures: unknown[] = [];
    const left = await read(
      withFallback(streamOf([...opening, { type: "abort" }]), { onFailure: (e: unknown) => failures.push(e), timedOut: () => false }),
    );
    assert.equal(left.at(-1).type, "abort");
    assert.equal(failures.length, 0);
  });

  test("a run that ends well passes through unchanged", async () => {
    const chunks = [...opening, { type: "text-end", id: "t1" }, { type: "finish-step" }, { type: "finish" }];
    assert.deepEqual(await read(withFallback(streamOf(chunks), { onFailure: () => assert.fail(), timedOut: () => false })), chunks);
  });
});
