/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: botid on the endpoints that write or reach the model. a bot verdict comes right
// after the burst limit and gets the limit's answer: the chat's fixed reply (a guest's with the
// sign-in card), the confirm's and the change's rate_limited, the consent's and a delete's
// rate_limited. it never reaches the model, the session's database read or any other database
// call; the one write is its usage row (LIMIT, limitType "bot") on the endpoints the usage log has.
// then the telegram alerts: past 50 bot verdicts in an hour, the day's spend past half the budget
// before noon, the budget reached; each once a riyadh day, numbers only. every database call is
// recorded (the usage row is the only one allowed); the rate limiter is an in-memory counter
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// ---------------------------------------------------------------------------------------------
// the world (reset before each test)
// ---------------------------------------------------------------------------------------------
type Session = { id: string; name: string; phone: string; role: string };

const world = {
  human: false,
  session: null as Session | null,
  guestCookie: true,
  // what ran
  db: [] as string[],
  rows: [] as any[],
  counts: new Map<string, number>(),
  blocked: [] as string[],
  counterDown: false,
  botChecks: [] as string[],
  sessionReads: 0,
  bodyReads: 0,
  turns: 0,
  alerts: [] as string[],
};

// every database call, by model and method; only the usage row is written, the rest throws
const db: any = new Proxy(
  {},
  {
    get: (_target, model) => {
      if (model === "__esModule") return false;
      return new Proxy(
        {},
        {
          get: (_inner, method) => async (args: any) => {
            world.db.push(`${String(model)}.${String(method)}`);
            if (model === "aiAgentUsageLog" && method === "create") {
              world.rows.push(args.data);
              return { id: `r${world.rows.length}` };
            }
            // a human's turn reads the consent (accepted) before the agent
            if (model === "aiAgentConsent" && method === "findUnique") return { id: "k1" };
            throw new Error(`db.${String(model)}.${String(method)}`);
          },
        },
      );
    },
  },
);
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });

stubModule("@/lib/bot-protection", {
  checkHuman: async (action: string) => {
    world.botChecks.push(action);
    return world.human;
  },
});
stubModule("@/lib/auth/guards", {
  // the session's database read (the revocation check): never on a bot verdict
  sessionUser: async () => {
    world.sessionReads += 1;
    return world.session;
  },
  sessionTokenUser: async () => world.session,
});
// a counter per key (windows aside); a counter that can't count answers like lib/rate-limit
stubModule("@/lib/rate-limit", {
  rateLimit: async (key: string, config: { limit: number }, options: { failClosed?: boolean } = {}) => {
    if (world.counterDown) return !options.failClosed;
    if (world.blocked.some((prefix) => key.startsWith(prefix))) return false;
    const count = (world.counts.get(key) ?? 0) + 1;
    world.counts.set(key, count);
    return count <= config.limit;
  },
  getClientIp: async () => "1.2.3.4",
});
stubModule("@/lib/ai-agent/preview", { hasAgentAccess: () => true });
stubModule("@/lib/ai-agent/agent", {
  agentTurn: async () => {
    world.turns += 1;
    return new Response("ok");
  },
});
stubModule("@/lib/api/telegram/telegram", {
  telegramAdmin: async (text: string) => {
    world.alerts.push(text);
    return true;
  },
});
stubModule("next/headers", {
  cookies: async () => ({ get: () => undefined, set: () => {} }),
  headers: async () => new Headers(),
});

const realAi = require("ai");
const { POST: chatPost } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/chat/route");
const { POST: confirmPost } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/confirm/route");
const { POST: changePost } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/change/route");
const { POST: consentPost } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/consent/route");
const { GET: listGet } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/chats/route");
const chatRoute = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/chats/[id]/route");
const alerts = require("@/lib/ai-agent/alerts");
const { BOT_PROTECTED_DELETE_PATHS, BOT_PROTECTED_PATHS } = require("@/utils/bot-protection");
const { MESSAGE_LIMIT_LINE } = require("@/constants/ai-agent/copy");
const { GUEST_COOKIE, PREVIEW_COOKIE } = require("@/constants/ai-agent/limits");

const GUEST_ID = "a".repeat(32);
const GUEST_KEY = createHash("sha256").update(GUEST_ID).digest("hex");
const CLIENT: Session = { id: "u1", name: "نورة", phone: "966551234567", role: "USER" };
const CONVERSATION_ID = "c".repeat(25);

// a request as the routes read it
const request = (method: string, body: unknown = {}) =>
  ({
    method,
    cookies: {
      get: (name: string) =>
        name === PREVIEW_COOKIE ? { value: "preview" } : name === GUEST_COOKIE && world.guestCookie ? { value: GUEST_ID } : undefined,
    },
    json: async () => {
      world.bodyReads += 1;
      return body;
    },
    signal: new AbortController().signal,
    nextUrl: new URL("https://www.shwerni.sa/shwerni-ai-agent/chats"),
  }) as any;

// a guest's chat is saved: the saved body (its save fails here, and the turn goes on unsaved)
const chat = () => chatPost(request("POST", { message: { id: "1", role: "user", parts: [{ type: "text", text: "مرحبا" }] } }));
const idParams = { params: Promise.resolve({ id: CONVERSATION_ID }) };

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
  return message.parts.filter((p: any) => p.type !== "step-start");
}

// the rows written after the answer (the write runs after the response)
async function rowsAfter(count: number) {
  for (let i = 0; i < 100 && world.rows.length < count; i++) await new Promise((resolve) => setTimeout(resolve, 5));
  return world.rows;
}

// the route's own error lines, kept out of the test output
const quiet = async <T>(run: () => Promise<T>): Promise<T> => {
  const error = console.error;
  console.error = () => {};
  try {
    return await run();
  } finally {
    console.error = error;
  }
};

beforeEach(() => {
  world.human = false;
  world.session = null;
  world.guestCookie = true;
  world.db = [];
  world.rows = [];
  world.counts = new Map();
  world.blocked = [];
  world.counterDown = false;
  world.botChecks = [];
  world.sessionReads = 0;
  world.bodyReads = 0;
  world.turns = 0;
  world.alerts = [];
});

// ---------------------------------------------------------------------------------------------
// a bot verdict
// ---------------------------------------------------------------------------------------------
describe("a bot verdict never reaches the model or the database", () => {
  test("chat, a guest: the limit reply with the sign-in card, one LIMIT bot row, nothing else", async () => {
    const parts = await replyOf(await chat());
    assert.deepEqual(parts.map((p: any) => p.type), ["tool-showSignIn", "text", "tool-getSupport"]);
    assert.equal(parts[1].text, MESSAGE_LIMIT_LINE);

    const [row] = await rowsAfter(1);
    assert.equal(world.turns, 0);
    assert.equal(world.sessionReads, 0);
    assert.equal(world.bodyReads, 0);
    assert.deepEqual(world.db, ["aiAgentUsageLog.create"]);
    assert.deepEqual(world.botChecks, ["AiAgentChat"]);
    assert.deepEqual(
      [row.endpoint, row.mode, row.outcome, row.limitType, row.errorCode],
      ["CHAT", "GUEST", "LIMIT", "bot", "bot"],
    );
    assert.deepEqual([row.guestKey, row.userId, row.costSar, row.inputTokens, row.steps], [GUEST_KEY, null, 0, 0, 0]);
  });

  test("chat, signed in (the session token): the limit reply without the sign-in card, the row's account", async () => {
    world.session = CLIENT;
    const parts = await replyOf(await chat());
    assert.deepEqual(parts.map((p: any) => p.type), ["text", "tool-getSupport"]);
    assert.equal(parts[0].text, MESSAGE_LIMIT_LINE);

    const [row] = await rowsAfter(1);
    assert.equal(world.turns, 0);
    assert.equal(world.sessionReads, 0);
    assert.deepEqual(world.db, ["aiAgentUsageLog.create"]);
    assert.deepEqual([row.mode, row.userId, row.guestKey, row.limitType], ["CLIENT", "u1", null, "bot"]);
  });

  test("chat: botid comes after the burst limit; a human goes on to the agent", async () => {
    world.blocked = ["ai-agent:1.2.3.4"];
    await replyOf(await chat());
    assert.deepEqual(world.botChecks, []);
    assert.deepEqual(world.db, []);

    world.blocked = [];
    world.human = true;
    await quiet(async () => {
      const response = await chat();
      assert.equal(await response.text(), "ok");
    });
    assert.equal(world.turns, 1);
    assert.deepEqual(world.botChecks, ["AiAgentChat"]);
  });

  for (const [name, post, endpoint, action] of [
    ["confirm", () => confirmPost, "CONFIRM", "AiAgentConfirm"],
    ["change", () => changePost, "CHANGE", "AiAgentChange"],
  ] as const) {
    test(`${name}: rate_limited (429), one LIMIT bot row on its endpoint, nothing else`, async () => {
      world.session = CLIENT;
      const response = await post()(request("POST", { draftId: "d1", changeId: "c1", acceptTerms: true }));
      assert.equal(response.status, 429);
      const body = await response.json();
      assert.deepEqual([body.ok, body.reason], [false, "rate_limited"]);

      const [row] = await rowsAfter(1);
      assert.equal(world.sessionReads, 0);
      assert.equal(world.bodyReads, 0);
      assert.deepEqual(world.db, ["aiAgentUsageLog.create"]);
      assert.deepEqual(world.botChecks, [action]);
      assert.deepEqual([row.endpoint, row.outcome, row.limitType, row.userId], [endpoint, "LIMIT", "bot", "u1"]);
    });
  }

  test("consent and a delete: rate_limited (429) before the session; no database call at all", async () => {
    world.session = CLIENT;
    for (const [run, action] of [
      [() => consentPost(request("POST")), "AiAgentConsent"],
      [() => chatRoute.DELETE(request("DELETE"), idParams), "AiAgentChatDelete"],
    ] as const) {
      world.botChecks = [];
      const response = await run();
      assert.equal(response.status, 429);
      assert.deepEqual(await response.json(), { ok: false, error: "rate_limited" });
      assert.deepEqual(world.botChecks, [action]);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(world.sessionReads, 0);
    assert.deepEqual(world.db, []);
  });

  test("the saved chats' reads (the list, reopening) are GETs: botid isn't asked", async () => {
    world.session = CLIENT;
    await quiet(() => listGet(request("GET")));
    await quiet(() => chatRoute.GET(request("GET"), idParams));
    assert.deepEqual(world.botChecks, []);
    assert.equal(world.sessionReads, 2);
  });

  test("the browser side: botid's headers go on every same-origin POST and on the agent's DELETE", () => {
    assert.deepEqual([...BOT_PROTECTED_PATHS], ["/*"]);
    assert.deepEqual([...BOT_PROTECTED_DELETE_PATHS], ["/shwerni-ai-agent/*"]);
    const { readFileSync } = require("node:fs");
    const path = require("node:path");
    const source: string = readFileSync(path.join(process.cwd(), "instrumentation-client.ts"), "utf8");
    assert.match(source, /BOT_PROTECTED_PATHS\.map\(\(path\) => \(\{ path, method: "POST" \}\)\)/);
    assert.match(source, /BOT_PROTECTED_DELETE_PATHS\.map\(\(path\) => \(\{ path, method: "DELETE" \}\)\)/);
  });
});

// ---------------------------------------------------------------------------------------------
// the telegram alerts
// ---------------------------------------------------------------------------------------------
// a riyadh time as a utc instant (riyadh is utc+3)
const riyadh = (day: string, hour: number) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00+03:00`);

// nothing personal: no ip, account, guest, name or phone
const assertNumbersOnly = (text: string) => {
  assert.match(text, /^shwerni ai agent: /);
  for (const secret of ["1.2.3.4", "u1", GUEST_KEY, "نورة", "966551234567"]) assert.ok(!text.includes(secret), text);
};

describe("telegram alerts", () => {
  test("bot verdicts: the 51st in the hour sends one alert, never again that day; the next day can", async () => {
    const day = riyadh("2027-01-01", 10);
    for (let i = 0; i < 50; i++) await alerts.botAlert(day);
    assert.deepEqual(world.alerts, []);
    await alerts.botAlert(day);
    assert.equal(world.alerts.length, 1);
    assert.match(world.alerts[0], /more than 50 requests were refused as bots/);
    assertNumbersOnly(world.alerts[0]);
    for (let i = 0; i < 20; i++) await alerts.botAlert(day);
    assert.equal(world.alerts.length, 1);
    await alerts.botAlert(riyadh("2027-01-02", 10));
    assert.equal(world.alerts.length, 2);
  });

  test("a bot verdict on the chat counts toward the alert", async () => {
    await replyOf(await chat());
    assert.equal(world.counts.get("ai-agent:alert:bot-count"), 1);
  });

  test("the spend past half the budget before 12:00 riyadh: one alert a day", async () => {
    await alerts.spendAlerts(10.5, 20, riyadh("2027-01-03", 9));
    assert.equal(world.alerts.length, 1);
    assert.match(world.alerts[0], /passed 50% of the daily budget before 12:00 riyadh \(10\.50 of 20\.00 SAR\)/);
    assertNumbersOnly(world.alerts[0]);
    await alerts.spendAlerts(12, 20, riyadh("2027-01-03", 11));
    assert.equal(world.alerts.length, 1);
  });

  test("past half after noon, or at half or under: no alert", async () => {
    await alerts.spendAlerts(15, 20, riyadh("2027-01-04", 12));
    await alerts.spendAlerts(10, 20, riyadh("2027-01-05", 8));
    await alerts.spendAlerts(3, 20, riyadh("2027-01-05", 9));
    assert.deepEqual(world.alerts, []);
  });

  test("the budget reached: one alert that day (any hour), the half alert then doesn't come", async () => {
    await alerts.spendAlerts(20, 20, riyadh("2027-01-06", 18));
    assert.equal(world.alerts.length, 1);
    assert.match(world.alerts[0], /the daily budget is used up \(20\.00 of 20\.00 SAR\)/);
    assertNumbersOnly(world.alerts[0]);
    await alerts.spendAlerts(21, 20, riyadh("2027-01-06", 19));
    assert.equal(world.alerts.length, 1);
  });

  test("a counter that can't count sends nothing", async () => {
    world.counterDown = true;
    await alerts.spendAlerts(20, 20, riyadh("2027-01-07", 9));
    await alerts.spendAlerts(11, 20, riyadh("2027-01-08", 9));
    for (let i = 0; i < 60; i++) await alerts.botAlert(riyadh("2027-01-09", 9));
    assert.deepEqual(world.alerts, []);
  });
});
