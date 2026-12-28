/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: saved chats. the consent, the server-held history (the page sends only the new
// message and the conversation's id), another account's or another mode's conversation reading
// exactly like a missing one, what is saved (redacted text, no draft or change ids), the topic and
// the flags, a retry replacing the unanswered client message, and the sidebar's endpoints (list,
// reopen, delete). the data layer and the routes are the real ones, on an in-memory database that
// records every where; the session, the rate limiter and the agent itself are stubbed
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the in-memory database (the three ai-agent models only; any other model is a bug here)
// ---------------------------------------------------------------------------------------------
type Row = Record<string, any>;
const store = { consents: [] as Row[], conversations: [] as Row[], messages: [] as Row[] };
const wheres: { model: string; method: string; where: any }[] = [];
let seq = 0;
const tick = () => ++seq;

const matches = (row: Row, where: Row): boolean =>
  Object.entries(where).every(([key, value]) => {
    if (key === "conversation") {
      const parent = store.conversations.find((c) => c.id === row.conversationId);
      return !!parent && matches(parent, value);
    }
    if (key === "userId_version") return row.userId === value.userId && row.version === value.version;
    return row[key] === value;
  });

const pick = (row: Row | undefined, select?: Row) =>
  !row ? null : select ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k]])) : { ...row };

const record = (model: string, method: string, where: any) => wheres.push({ model, method, where });

const newest = (rows: Row[]) => [...rows].sort((a, b) => b.seq - a.seq);

const db: any = {
  aiAgentConsent: {
    findUnique: async ({ where, select }: any) => {
      record("aiAgentConsent", "findUnique", where);
      return pick(store.consents.find((r) => matches(r, where)), select);
    },
    upsert: async ({ where, create }: any) => {
      record("aiAgentConsent", "upsert", where);
      const found = store.consents.find((r) => matches(r, where));
      if (found) return found;
      const row = { id: `k${tick()}`, ...create, createdAt: new Date() };
      store.consents.push(row);
      return row;
    },
  },
  aiAgentConversation: {
    findFirst: async ({ where, select }: any) => {
      record("aiAgentConversation", "findFirst", where);
      return pick(store.conversations.find((r) => matches(r, where)), select);
    },
    create: async ({ data, select }: any) => {
      const { messages, ...rest } = data;
      const row = { id: `c${tick()}`, hadBooking: false, safetyTriggered: false, ...rest, updatedAt: tick() };
      store.conversations.push(row);
      for (const m of messages?.create ?? []) store.messages.push({ id: `m${tick()}`, conversationId: row.id, ...m, seq: tick() });
      return pick(row, select);
    },
    updateMany: async ({ where, data }: any) => {
      record("aiAgentConversation", "updateMany", where);
      const rows = store.conversations.filter((r) => matches(r, where));
      for (const r of rows) Object.assign(r, data, { updatedAt: tick() });
      return { count: rows.length };
    },
    findMany: async ({ where, take, select }: any) => {
      record("aiAgentConversation", "findMany", where);
      return [...store.conversations]
        .filter((r) => matches(r, where))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, take)
        .map((r) => ({ ...pick(r, select), updatedAt: new Date(Date.UTC(2026, 11, 1) + r.updatedAt * 60_000) }));
    },
    deleteMany: async ({ where }: any) => {
      record("aiAgentConversation", "deleteMany", where);
      const gone = store.conversations.filter((r) => matches(r, where)).map((r) => r.id);
      store.conversations = store.conversations.filter((r) => !gone.includes(r.id));
      // the cascade
      store.messages = store.messages.filter((m) => !gone.includes(m.conversationId));
      return { count: gone.length };
    },
  },
  aiAgentMessage: {
    findMany: async ({ where, take, select }: any) => {
      record("aiAgentMessage", "findMany", where);
      return newest(store.messages.filter((r) => matches(r, where)))
        .slice(0, take)
        .map((r) => pick(r, select));
    },
    findFirst: async ({ where, select }: any) => {
      record("aiAgentMessage", "findFirst", where);
      return pick(newest(store.messages.filter((r) => matches(r, where)))[0], select);
    },
    delete: async ({ where }: any) => {
      store.messages = store.messages.filter((m) => m.id !== where.id);
    },
    create: async ({ data }: any) => {
      const row = { id: `m${tick()}`, ...data, seq: tick() };
      store.messages.push(row);
      return row;
    },
  },
  // the usage log and the budget setting: nothing spent, rows dropped (tests/ai-agent/usage.test.ts)
  aiAgentUsageLog: {
    aggregate: async () => ({ _sum: { costSar: null } }),
    create: async () => ({ id: "x" }),
  },
  setting: { findUnique: async () => null },
  $transaction: async (arg: any) => (typeof arg === "function" ? arg(db) : Promise.all(arg)),
};
const dbProxy = new Proxy(db, {
  get: (target, key) => {
    if (key === "__esModule") return false;
    if (key in target) return target[key];
    throw new Error(`db.${String(key)}`);
  },
});
stubModule("@/lib/database/db", { __esModule: true, default: dbProxy, prismaAll: dbProxy });

// ---------------------------------------------------------------------------------------------
// the world (reset before each test)
// ---------------------------------------------------------------------------------------------
type Session = { id: string; name: string; phone: string; role: string };

const world = {
  session: null as Session | null,
  consultantOf: new Map<string, number>(),
  blocked: [] as string[],
  preview: true,
  // the agent's runs: the history it read, and the reply it gives (onReply)
  turns: [] as { texts: string[] }[],
  reply: null as any,
  flagged: false,
};

stubModule("@/lib/auth/guards", { sessionUser: async () => world.session });
stubModule("@/data/ai-agent/identity", {
  getAgentConsultantCid: async (userId: string) => world.consultantOf.get(userId) ?? null,
});
stubModule("@/lib/rate-limit", {
  rateLimit: async (key: string) => !world.blocked.some((prefix) => key.startsWith(prefix)),
  getClientIp: async () => "1.2.3.4",
});
stubModule("@/lib/ai-agent/preview", { hasAgentAccess: () => world.preview });
// botid says human, no alert goes out (tests/ai-agent/bot-protection.test.ts covers both)
stubModule("@/lib/bot-protection", { checkHuman: async () => true });
stubModule("@/lib/api/telegram/telegram", { telegramAdmin: async () => true });
stubModule("@/lib/ai-agent/agent", {
  agentTurn: async (messages: any[], _tools: unknown, _signal: unknown, _mode: string, options?: any) => {
    world.turns.push({
      texts: messages.map((m) => `${m.role}:${m.parts.filter((p: any) => p.type === "text").map((p: any) => p.text).join("")}`),
    });
    if (options?.onReply && world.reply) await options.onReply(world.reply, world.flagged);
    return new Response("ok");
  },
});
stubModule("next/headers", {
  cookies: async () => ({ get: () => undefined, set: () => {} }),
});

const { POST: chatPost } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/chat/route");
const { POST: consentPost } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/consent/route");
const { GET: listGet } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/chats/route");
const chatRoute = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/chats/[id]/route");
const { forReopen, partsForSave, topicOf } = require("@/lib/ai-agent/conversation");
const { AI_AGENT_CONVERSATION_HEADER, AI_AGENT_TERMS_VERSION } = require("@/constants/ai-agent/limits");
const { CHAT_TOPICS } = require("@/constants/ai-agent/copy");

const CLIENT: Session = { id: "u1", name: "نورة", phone: "966551234567", role: "USER" };
const OTHER: Session = { id: "u2", name: "سارة", phone: "966559876543", role: "USER" };
const OWNER: Session = { id: "u3", name: "خالد", phone: "966551112233", role: "OWNER" };

const user = (id: string, text: string) => ({ id, role: "user", parts: [{ type: "text", text }] });
const assistant = (id: string, text: string) => ({ id, role: "assistant", parts: [{ type: "text", text }] });

// a request to one of the agent's endpoints
const request = (body?: unknown, search = "") =>
  ({
    cookies: { get: () => ({ value: "preview" }) },
    json: async () => body,
    signal: new AbortController().signal,
    nextUrl: new URL(`https://shwerni.sa/shwerni-ai-agent/chats${search}`),
  }) as any;
const params = (id: string) => ({ params: Promise.resolve({ id }) });

const consent = (userId: string) => store.consents.push({ id: `k${tick()}`, userId, version: AI_AGENT_TERMS_VERSION });
const textsOf = (conversationId: string) =>
  newest(store.messages.filter((m) => m.conversationId === conversationId))
    .reverse()
    .map((m) => `${m.role}:${(m.parts as any[]).filter((p) => p.type === "text").map((p) => p.text).join("")}`);

beforeEach(() => {
  store.consents = [];
  store.conversations = [];
  store.messages = [];
  wheres.length = 0;
  world.session = CLIENT;
  world.consultantOf = new Map();
  world.blocked = [];
  world.preview = true;
  world.turns = [];
  world.reply = assistant("r1", "تمام، وش تحتاج؟");
  world.flagged = false;
});

// ---------------------------------------------------------------------------------------------
// the consent
// ---------------------------------------------------------------------------------------------
describe("consent", () => {
  test("saved for the session's account, at the current terms version, once", async () => {
    assert.equal((await consentPost(request({ userId: "u2", version: "old" }))).status, 200);
    assert.equal((await consentPost(request())).status, 200);
    assert.deepEqual(
      store.consents.map((c) => [c.userId, c.version]),
      [["u1", AI_AGENT_TERMS_VERSION]],
    );
  });

  test("a guest or another account can't consent; no preview: 404", async () => {
    world.session = null;
    assert.equal((await consentPost(request())).status, 401);
    world.session = { ...OWNER, role: "ADMIN" };
    assert.equal((await consentPost(request())).status, 401);
    world.session = CLIENT;
    world.preview = false;
    assert.equal((await consentPost(request())).status, 404);
    assert.equal(store.consents.length, 0);
  });

  test("without the consent nothing is saved: the saved body is refused, the tab's history still works", async () => {
    const saved = await chatPost(request({ message: user("a", "مرحبا") }));
    assert.equal(saved.status, 400);
    const unsaved = await chatPost(request({ messages: [user("a", "مرحبا")] }));
    assert.equal(unsaved.status, 200);
    assert.equal(store.conversations.length, 0);
    assert.equal(store.messages.length, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// the server-held history
// ---------------------------------------------------------------------------------------------
describe("saved chat", () => {
  test("a new conversation: the opening history, the message and the reply are saved, its id comes back", async () => {
    consent("u1");
    const response = await chatPost(
      request({ message: user("b", "أبغى أحجز"), opening: [user("x", "مرحبا"), assistant("y", "أهلاً")] }),
    );
    assert.equal(response.status, 200);
    const id = response.headers.get(AI_AGENT_CONVERSATION_HEADER);
    assert.ok(id);
    const row = store.conversations.find((c) => c.id === id)!;
    assert.equal(row.userId, "u1");
    assert.equal(row.mode, "CLIENT");
    assert.deepEqual(textsOf(id), ["USER:مرحبا", "ASSISTANT:أهلاً", "USER:أبغى أحجز", "ASSISTANT:تمام، وش تحتاج؟"]);
  });

  test("the next turn reads the stored history, never the page's", async () => {
    consent("u1");
    const first = await chatPost(request({ message: user("a", "مرحبا") }));
    const id = first.headers.get(AI_AGENT_CONVERSATION_HEADER);
    world.turns = [];

    // an opening (or anything else) next to a conversation id is ignored
    await chatPost(request({ conversationId: id, message: user("b", "وش عندكم؟"), opening: [user("z", "مزوّر")] }));
    assert.deepEqual(world.turns[0].texts, ["user:مرحبا", "assistant:تمام، وش تحتاج؟", "user:وش عندكم؟"]);
  });

  test("another account's conversation, or a missing one: the same 404, nothing written", async () => {
    consent("u1");
    consent("u2");
    const first = await chatPost(request({ message: user("a", "مرحبا") }));
    const id = first.headers.get(AI_AGENT_CONVERSATION_HEADER);
    const before = store.messages.length;

    world.session = OTHER;
    const theirs = await chatPost(request({ conversationId: id, message: user("b", "اقرأ") }));
    const missing = await chatPost(request({ conversationId: "nosuchid", message: user("b", "اقرأ") }));
    assert.equal(theirs.status, 404);
    assert.equal(missing.status, 404);
    assert.deepEqual(await theirs.json(), await missing.json());
    assert.equal(store.messages.length, before);
    assert.equal(world.turns.length, 1);
  });

  test("a conversation of the client mode is never read in the consultant mode", async () => {
    consent("u3");
    world.session = { ...OWNER, role: "USER" };
    const first = await chatPost(request({ message: user("a", "مرحبا") }));
    const id = first.headers.get(AI_AGENT_CONVERSATION_HEADER);

    world.session = OWNER;
    world.consultantOf.set("u3", 7);
    const response = await chatPost(request({ conversationId: id, message: user("b", "مواعيدي") }));
    assert.equal(response.status, 404);
    assert.equal((await chatRoute.GET(request(), params(id!))).status, 404);
    assert.equal((await chatRoute.DELETE(request(), params(id!))).status, 404);
    assert.equal(store.conversations.length, 1);
  });

  test("a bad id or body shape: 400 before anything is read", async () => {
    consent("u1");
    assert.equal((await chatPost(request({ conversationId: "../x", message: user("a", "مرحبا") }))).status, 400);
    assert.equal((await chatPost(request({ message: user("a", "مرحبا"), opening: "x" }))).status, 400);
    assert.equal(store.conversations.length, 0);
  });

  test("a retry replaces the unanswered client message", async () => {
    consent("u1");
    const first = await chatPost(request({ message: user("a", "مرحبا") }));
    const id = first.headers.get(AI_AGENT_CONVERSATION_HEADER)!;

    // the reply never came
    world.reply = null;
    await chatPost(request({ conversationId: id, message: user("b", "أول محاولة") }));
    world.reply = assistant("r2", "حاضر");
    world.turns = [];
    await chatPost(request({ conversationId: id, message: user("c", "أول محاولة") }));

    assert.deepEqual(textsOf(id), ["USER:مرحبا", "ASSISTANT:تمام، وش تحتاج؟", "USER:أول محاولة", "ASSISTANT:حاضر"]);
    assert.deepEqual(world.turns[0].texts, ["user:مرحبا", "assistant:تمام، وش تحتاج؟", "user:أول محاولة"]);
  });

  test("the text is saved redacted; the model still read it as sent", async () => {
    consent("u1");
    const response = await chatPost(
      request({ message: user("a", "جوالي 0551234567 وهويتي 1098765432 وطلبي رقم 4521") }),
    );
    const id = response.headers.get(AI_AGENT_CONVERSATION_HEADER)!;
    assert.deepEqual(textsOf(id)[0], "USER:جوالي [مخفي] وهويتي [مخفي] وطلبي رقم 4521");
    assert.match(world.turns[0].texts[0], /0551234567/);
  });

  test("the safety check and a booking summary turn their flags on, and they stay on", async () => {
    consent("u1");
    world.flagged = true;
    const first = await chatPost(request({ message: user("a", "مرحبا") }));
    const id = first.headers.get(AI_AGENT_CONVERSATION_HEADER)!;
    const row = store.conversations.find((c) => c.id === id)!;
    assert.equal(row.safetyTriggered, true);
    assert.equal(row.hadBooking, false);

    world.flagged = false;
    world.reply = {
      id: "r3",
      role: "assistant",
      parts: [
        { type: "tool-prepareBooking", toolCallId: "t1", state: "output-available", input: {}, output: { draft: { draftId: "d1" } } },
      ],
    };
    await chatPost(request({ conversationId: id, message: user("b", "احجز") }));
    assert.equal(row.safetyTriggered, true);
    assert.equal(row.hadBooking, true);
    assert.equal(row.topic, CHAT_TOPICS.booking);
  });

  test("over the daily cap: the support reply is saved too", async () => {
    consent("u1");
    world.blocked = ["ai-agent:msg:user:"];
    const response = await chatPost(request({ message: user("a", "مرحبا") }));
    const id = response.headers.get(AI_AGENT_CONVERSATION_HEADER)!;
    await response.text();
    const texts = textsOf(id);
    assert.equal(texts.length, 2);
    assert.match(texts[1], /^ASSISTANT:./);
    assert.equal(world.turns.length, 0);
  });

  test("every query is scoped to the session's account", async () => {
    consent("u1");
    const first = await chatPost(request({ message: user("a", "مرحبا") }));
    const id = first.headers.get(AI_AGENT_CONVERSATION_HEADER)!;
    await chatPost(request({ conversationId: id, message: user("b", "وبعدين") }));
    await listGet(request());
    await chatRoute.GET(request(), params(id));
    await chatRoute.DELETE(request(), params(id));

    for (const { model, method, where } of wheres) {
      const userId = model === "aiAgentMessage" ? where.conversation?.userId : (where.userId ?? where.userId_version?.userId);
      assert.equal(userId, "u1", `${model}.${method}`);
      if (model === "aiAgentConversation" && method !== "updateMany") assert.equal(where.mode, "CLIENT", `${model}.${method}`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// what is saved
// ---------------------------------------------------------------------------------------------
describe("partsForSave", () => {
  test("no draft id, the change id kept (no result), no unfinished tool part, text redacted", () => {
    const parts = partsForSave({
      id: "m",
      role: "assistant",
      parts: [
        { type: "step-start" },
        { type: "text", text: "رمز التحقق 482913" },
        { type: "tool-prepareBooking", toolCallId: "t1", state: "output-available", input: {}, output: { draft: { draftId: "d1", total: 200 } } },
        { type: "tool-proposeCoupon", toolCallId: "t2", state: "output-available", input: {}, output: { change: { changeId: "p1", title: "x" }, result: "applied" } },
        { type: "tool-getMyOrders", toolCallId: "t3", state: "input-available", input: {} },
        { type: "reasoning", text: "..." },
        { type: "tool-searchConsultants", toolCallId: "t4", state: "output-available", input: { query: "رقمي 0551234567", days: [1] }, output: {} },
      ],
    });
    assert.deepEqual(parts, [
      { type: "step-start" },
      { type: "text", text: "رمز التحقق [مخفي]" },
      { type: "tool-prepareBooking", toolCallId: "t1", state: "output-available", input: {}, output: { draft: { total: 200 } } },
      { type: "tool-proposeCoupon", toolCallId: "t2", state: "output-available", input: {}, output: { change: { changeId: "p1", title: "x" } } },
      { type: "tool-searchConsultants", toolCallId: "t4", state: "output-available", input: { query: "رقمي [مخفي]", days: [1] }, output: {} },
    ]);
  });

  test("a reopened chat's change cards lose their change id (never confirmable again); the rest as stored", () => {
    const card = { type: "tool-proposeDateTimings", toolCallId: "t1", state: "output-available", input: {}, output: { change: { changeId: "p1", title: "x" } } };
    const other = { type: "tool-getDayTimings", toolCallId: "t2", state: "output-available", input: {}, output: { changeId: "keep" } };
    const [message] = forReopen([{ id: "m", role: "assistant", parts: [{ type: "text", text: "a" }, card, other] }]);
    assert.deepEqual(message.parts, [{ type: "text", text: "a" }, { ...card, output: { change: { title: "x" } } }, other]);
  });

  test("the topic comes from the tools used and only rises", () => {
    const tool = (name: string) => ({ id: "m", role: "assistant", parts: [{ type: `tool-${name}`, toolCallId: "t", state: "output-available" }] });
    assert.equal(topicOf([user("a", "احجز لي")], null), CHAT_TOPICS.chat);
    assert.equal(topicOf([tool("getMyOrders")], null), CHAT_TOPICS.order);
    assert.equal(topicOf([tool("searchConsultants")], CHAT_TOPICS.booking), CHAT_TOPICS.booking);
    // the consultant's: his day, his times, his prices and coupons
    assert.equal(topicOf([tool("getDayOrders")], null), CHAT_TOPICS.today);
    assert.equal(topicOf([tool("getDayTimings")], CHAT_TOPICS.today), CHAT_TOPICS.timings);
    assert.equal(topicOf([tool("proposeDateTimings")], null), CHAT_TOPICS.timings);
    assert.equal(topicOf([tool("proposeCoupon")], CHAT_TOPICS.timings), CHAT_TOPICS.pricing);
    assert.equal(topicOf([tool("proposeDiscountMembership")], null), CHAT_TOPICS.pricing);
  });
});

// ---------------------------------------------------------------------------------------------
// the sidebar's endpoints
// ---------------------------------------------------------------------------------------------
describe("chats endpoints", () => {
  async function chatsOf(count: number) {
    consent("u1");
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const response = await chatPost(request({ message: user(`a${i}`, `رسالة ${i}`) }));
      ids.push(response.headers.get(AI_AGENT_CONVERSATION_HEADER)!);
    }
    return ids;
  }

  test("the list: the latest 3 and more, or all; the account's own only, topic and date only", async () => {
    const ids = await chatsOf(5);
    world.session = OTHER;
    consent("u2");
    await chatPost(request({ message: user("o", "غيري") }));
    world.session = CLIENT;

    const latest = await (await listGet(request())).json();
    assert.deepEqual(latest.chats.map((c: any) => c.id), [ids[4], ids[3], ids[2]]);
    assert.equal(latest.more, true);
    assert.deepEqual(Object.keys(latest.chats[0]).sort(), ["id", "topic", "updatedAt"]);
    assert.equal(latest.chats[0].topic, CHAT_TOPICS.chat);

    const all = await (await listGet(request(undefined, "?all=1"))).json();
    assert.equal(all.chats.length, 5);
    assert.equal(all.more, false);
  });

  test("reopen: the stored messages, checked again (a part the schemas refuse is dropped)", async () => {
    const [id] = await chatsOf(1);
    store.messages.push({ id: "bad", conversationId: id, role: "ASSISTANT", parts: [{ type: "tool-nope", state: "output-available" }], seq: tick() });

    const opened = await (await chatRoute.GET(request(), params(id))).json();
    assert.equal(opened.ok, true);
    assert.deepEqual(
      opened.messages.map((m: any) => [m.role, m.parts.map((p: any) => p.text).join("")]),
      [
        ["user", "رسالة 0"],
        ["assistant", "تمام، وش تحتاج؟"],
      ],
    );
  });

  test("delete: a real delete of the conversation and its messages; another account's is a 404", async () => {
    const [id, keep] = await chatsOf(2);

    world.session = OTHER;
    assert.equal((await chatRoute.DELETE(request(), params(id))).status, 404);
    assert.equal((await chatRoute.GET(request(), params(id))).status, 404);
    assert.equal(store.conversations.length, 2);

    world.session = CLIENT;
    assert.equal((await chatRoute.DELETE(request(), params(id))).status, 200);
    assert.deepEqual(store.conversations.map((c) => c.id), [keep]);
    assert.equal(store.messages.filter((m) => m.conversationId === id).length, 0);
    assert.equal((await chatRoute.DELETE(request(), params(id))).status, 404);
  });

  test("a guest: 401; no preview: 404; a malformed id: 404", async () => {
    world.session = null;
    assert.equal((await listGet(request())).status, 401);
    world.session = CLIENT;
    assert.equal((await chatRoute.GET(request(), params("../../x"))).status, 404);
    world.preview = false;
    assert.equal((await listGet(request())).status, 404);
  });
});
