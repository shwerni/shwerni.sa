/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// chat moderation in the app (handoff "Chat moderation: report and block"): both sides block,
// unblock, list and report; a blocked pair can't message. the real routes, handlers and data layer
// on an in-memory database; telegram, the ai contact check, the notices and the sessions are recorders
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const CLIENT = "client-1";
const CONSULTANT = "consultant-1";

const world = {
  client: CLIENT as string | null,
  owner: { id: CONSULTANT, cid: 7 } as { id: string; cid: number } | null,
  meetings: [] as any[],
  messages: [] as any[],
  blocks: [] as any[],
  telegram: [] as string[],
  telegramOk: true,
  notices: 0,
  refreshed: [] as string[],
  allowed: true,
  seq: 0,
};

const users = [
  { id: CLIENT, name: "خالد عبدالله" },
  { id: "client-2", name: "سارة" },
  { id: CONSULTANT, name: "مستشار" },
];
const consultants = [
  { cid: 7, userId: CONSULTANT, name: "د. أحمد", phone: "9665000", image: null, gender: "MALE" },
  { cid: 8, userId: null, name: "مركز", phone: "9665001", image: null, gender: "MALE" },
];

const order = (m: any) => ({
  oid: m.orderId, author: m.author, name: "خالد عبدالله", phone: "9665999", consultantId: m.cid,
  payment: { payment: m.paid ? "PAID" : "NEW" },
  consultant: consultants.find((c) => c.cid === m.cid),
});
const full = (m: any) => ({
  ...m, orders: order(m), clientReadAt: null, ownerReadAt: null,
  participants: [{ participant: "p-user", role: "USER" }, { participant: "p-owner", role: "OWNER" }],
  orderMessages: world.messages.filter((x) => x.meetingId === m.mid),
});
const same = (row: any, where: any) => Object.entries(where).every(([k, v]) => row[k] === v);

const db: any = {
  meeting: {
    findUnique: async ({ where }: any) => {
      const m = world.meetings.find((x) => x.mid === where.mid);
      return m ? full(m) : null;
    },
    findMany: async ({ where }: any) =>
      world.meetings.filter(
        (m) =>
          m.blocked === where.blocked &&
          m.author === where.orders.author &&
          order(m).consultant?.userId === where.orders.consultant.userId,
      ),
    update: async ({ where, data }: any) => Object.assign(world.meetings.find((m) => m.mid === where.mid), data),
  },
  orderMessage: {
    create: async ({ data }: any) => {
      const row = { id: `m${++world.seq}`, createdAt: new Date(), blocked: false, fileUrl: null, fileName: null, fileType: null, ...data };
      world.messages.push(row);
      return row;
    },
    findFirst: async () => null,
  },
  user: {
    findUnique: async ({ where }: any) => users.find((u) => u.id === where.id) ?? null,
    findMany: async ({ where }: any) => users.filter((u) => where.id.in.includes(u.id)),
  },
  consultant: {
    findMany: async ({ where }: any) => consultants.filter((c) => where.userId.in.includes(c.userId)),
  },
  userBlock: {
    findMany: async ({ where }: any) =>
      world.blocks.filter((b) => (where.OR ? where.OR.some((w: any) => same(b, w)) : same(b, where))),
    findFirst: async ({ where }: any) => world.blocks.find((b) => same(b, where)) ?? null,
    upsert: async ({ where, create }: any) => {
      const found = world.blocks.find((b) => same(b, where.blockerId_blockedId));
      if (found) return found;
      const row = { id: `b${++world.seq}`, createdAt: new Date(), ...create };
      world.blocks.push(row);
      return row;
    },
    deleteMany: async ({ where }: any) => {
      world.blocks = world.blocks.filter((b) => !same(b, where));
    },
  },
};
db.$transaction = async (run: any) => run(db);

const { HttpError } = require("@/lib/api/http-error");
stubModule("@/lib/database/db", { __esModule: true, default: db });
stubModule("@/lib/auth/require-mobile-user", {
  requireMobileUser: async () => {
    if (!world.client) throw new HttpError("unauthorized", 401);
    return { id: world.client, name: "n", role: "USER" };
  },
});
stubModule("@/lib/auth/require-approved-owner", {
  requireApprovedOwner: async () => {
    if (!world.owner) throw new HttpError("forbidden", 403);
    return { user: { id: world.owner.id, name: "o", role: "OWNER" }, consultant: { cid: world.owner.cid, name: "o" } };
  },
});
stubModule("@/lib/api/ai/chat-guard", { checkMessageWithAI: async () => false });
stubModule("@/data/meeting-log", { writeMeetingLog: async () => {} });
stubModule("@/data/rooms", { ensureMeetingParticipant: async (_mid: string, role: string) => (role === "USER" ? "p-user" : "p-owner") });
stubModule("@/lib/notifications/mobile/notify/chat", { scheduleChatMessageNotice: () => { world.notices++; } });
stubModule("@/lib/api/realtime/chat-events", {
  scheduleChatMessageLive: () => {},
  scheduleChatRefresh: (mid: string) => { world.refreshed.push(mid); },
});
stubModule("@/lib/rate-limit", { rateLimit: async () => world.allowed });
stubModule("@/lib/api/telegram/telegram", {
  telegramAdmin: async (text: string) => { world.telegram.push(text); return world.telegramOk; },
});

const client = {
  thread: require("@/app/api/mobile/chats/[mid]/route").GET,
  send: require("@/app/api/mobile/chats/[mid]/messages/route").POST,
  block: require("@/app/api/mobile/chats/[mid]/block/route").PATCH,
  report: require("@/app/api/mobile/chats/[mid]/report/route").POST,
  list: require("@/app/api/mobile/blocks/route").GET,
  remove: require("@/app/api/mobile/blocks/[id]/route").DELETE,
};
const owner = {
  thread: require("@/app/api/mobile/owner/chats/[mid]/route").GET,
  send: require("@/app/api/mobile/owner/chats/[mid]/messages/route").POST,
  block: require("@/app/api/mobile/owner/chats/[mid]/block/route").PATCH,
  report: require("@/app/api/mobile/owner/chats/[mid]/report/route").POST,
  list: require("@/app/api/mobile/owner/blocks/route").GET,
  remove: require("@/app/api/mobile/owner/blocks/[id]/route").DELETE,
};
const { toggleUserBlock, createMeetingMessage } = require("@/data/chats");

process.env.APP_SECRET = "mod-test";
const call = async (handler: any, id: string, body?: unknown, method = "POST") => {
  const res = await handler(
    new NextRequest("https://x/api/mobile/x", {
      method: body === undefined && method === "POST" ? "GET" : method,
      headers: { "x-app-secret": "mod-test" },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }) as any,
    { params: Promise.resolve({ mid: id, id }) },
  );
  return { status: res.status, body: await res.json() };
};
const say = (side: any, mid: string) => call(side.send, mid, { content: "مرحبا" });

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const meeting = (mid: string, extra: any = {}) => ({
  mid, orderId: Number(mid.replace(/\D/g, "")) || 1, session: 1, date: tomorrow(), time: "16:00",
  blocked: false, author: CLIENT, cid: 7, paid: true, ...extra,
});

beforeEach(() => {
  Object.assign(world, {
    client: CLIENT, owner: { id: CONSULTANT, cid: 7 }, messages: [], blocks: [], telegram: [],
    telegramOk: true, notices: 0, refreshed: [], allowed: true, seq: 0,
    meetings: [meeting("m1"), meeting("m2")],
  });
});

describe("the client blocks", () => {
  test("neither side can send, in any of their chats, until the client unblocks", async () => {
    assert.deepEqual(await call(client.block, "m1", { blocked: true }), { status: 200, body: { blocked: true } });
    assert.equal((await call(client.thread, "m2")).body.chat.blocked, true);
    assert.equal((await call(owner.thread, "m2")).body.chat.blockedByClient, true);
    assert.equal((await call(owner.thread, "m2")).body.chat.blocked, false);
    assert.deepEqual(world.refreshed, ["m1"]);

    const fromClient = await say(client, "m1");
    assert.equal(fromClient.status, 403);
    assert.equal(fromClient.body.code, "blocked");
    const fromOwner = await say(owner, "m2");
    assert.equal(fromOwner.status, 403);
    assert.equal(fromOwner.body.code, "blocked_by_client");
    assert.equal(world.messages.length, 0);
    assert.equal(world.notices, 0);

    await call(client.block, "m2", { blocked: false });
    assert.equal((await say(client, "m1")).status, 200);
    assert.equal((await say(owner, "m1")).status, 200);
  });

  test("the website's send is refused too", async () => {
    await call(client.block, "m1", { blocked: true });
    const result = await createMeetingMessage({ mid: "m1", content: "x", participantId: "p-owner" });
    assert.equal(result.code, "blocked_by_client");
    assert.equal(world.messages.length, 0);
  });

  test("blocking twice keeps one row", async () => {
    await call(client.block, "m1", { blocked: true });
    await call(client.block, "m1", { blocked: true });
    assert.equal(world.blocks.length, 1);
  });

  test("a consultant without an account: no blocked field, 400, and the chat still works", async () => {
    world.meetings = [meeting("m1", { cid: 8 })];
    assert.equal("blocked" in (await call(client.thread, "m1")).body.chat, false);
    assert.equal((await call(client.block, "m1", { blocked: true })).status, 400);
    assert.equal((await say(client, "m1")).status, 200);
  });
});

describe("the consultant blocks", () => {
  test("the chat's website block and the pair's row; neither side can send; unblock clears both", async () => {
    assert.equal((await call(owner.block, "m1", { blocked: true })).body.blocked, true);
    assert.equal(world.meetings[0].blocked, true);
    assert.equal((await call(owner.thread, "m2")).body.chat.blocked, true);
    assert.equal((await say(client, "m2")).body.code, "blocked_by_consultant");
    assert.equal((await say(owner, "m1")).body.code, "blocked");
    // the client's thread doesn't show it as the client's own block
    assert.equal((await call(client.thread, "m1")).body.chat.blocked, false);

    // from the other chat
    await call(owner.block, "m2", { blocked: false });
    assert.equal(world.meetings[0].blocked, false);
    assert.equal(world.blocks.length, 0);
    assert.equal((await say(client, "m1")).status, 200);
  });

  test("blocking twice adds one marker", async () => {
    await call(owner.block, "m1", { blocked: true });
    await call(owner.block, "m1", { blocked: true });
    assert.equal(world.messages.filter((m) => m.blocked).length, 1);
  });

  test("a guest booking gets the chat's block only, never a row on the shared guest author", async () => {
    world.meetings = [meeting("m1", { author: "temp" }), meeting("m2", { author: "temp" })];
    assert.equal((await call(owner.block, "m1", { blocked: true })).status, 200);
    assert.equal(world.meetings[0].blocked, true);
    assert.equal(world.meetings[1].blocked, false);
    assert.equal(world.blocks.length, 0);
  });
});

describe("the website's block", () => {
  test("as before: one chat, a marker, no row, and the client isn't told", async () => {
    assert.deepEqual(await toggleUserBlock("m1", true), { success: true });
    assert.equal(world.blocks.length, 0);
    assert.equal(world.meetings[0].blocked, true);
    assert.equal(world.meetings[1].blocked, false);
    assert.equal((await say(client, "m1")).status, 200);
  });

  test("its unblock also ends a block made in the app", async () => {
    await call(owner.block, "m1", { blocked: true });
    await toggleUserBlock("m1", false);
    assert.equal(world.blocks.length, 0);
    assert.equal((await say(client, "m1")).status, 200);
  });
});

describe("the blocks lists", () => {
  test("each side lists its own, public fields only", async () => {
    await call(client.block, "m1", { blocked: true });
    await call(owner.block, "m1", { blocked: true });
    const [mine] = (await call(client.list, "")).body.blocks;
    assert.deepEqual(mine.consultant, { cid: 7, name: "د. أحمد", image: null, gender: "MALE" });
    const theirs = (await call(owner.list, "")).body.blocks;
    assert.equal(theirs.length, 1);
    assert.equal(theirs[0].client, "خالد ع.");
  });

  test("removing: the user's own rows only", async () => {
    await call(client.block, "m1", { blocked: true });
    const id = world.blocks[0].id;
    world.client = "client-2";
    assert.equal((await call(client.remove, id, undefined, "DELETE")).status, 404);
    assert.equal((await call(owner.remove, id, undefined, "DELETE")).status, 404);
    world.client = CLIENT;
    assert.equal((await call(client.remove, id, undefined, "DELETE")).status, 200);
    assert.equal(world.blocks.length, 0);
  });

  test("the consultant's removal clears the chats' blocks too", async () => {
    await call(owner.block, "m1", { blocked: true });
    assert.equal((await call(owner.remove, world.blocks[0].id, undefined, "DELETE")).status, 200);
    assert.equal(world.meetings[0].blocked, false);
  });
});

describe("reports", () => {
  test("a message: read from the database, escaped for telegram", async () => {
    world.messages.push({ id: "bad", meetingId: "m1", sender: "OWNER", content: "<b>سيئ</b> & <", createdAt: new Date(), blocked: false, fileUrl: null, fileName: null, fileType: null });
    const res = await call(client.report, "m1", { reason: "abuse", note: "شرح <x>", messageId: "bad", content: "forged" });
    assert.deepEqual(res, { status: 200, body: { ok: true } });
    const [text] = world.telegram;
    assert.match(text, /&lt;b&gt;سيئ&lt;\/b&gt; &amp; &lt;/);
    assert.match(text, /شرح &lt;x&gt;/);
    assert.match(text, /order: #1/);
    assert.match(text, new RegExp(CLIENT));
    assert.match(text, new RegExp(CONSULTANT));
    assert.doesNotMatch(text, /forged|<b>/);
    // the reported side's phone isn't sent
    assert.doesNotMatch(text, /9665000/);
  });

  test("a whole chat, by either side, on a closed and blocked one", async () => {
    world.meetings = [meeting("m1", { date: "2020-01-01", blocked: true })];
    assert.equal((await call(client.report, "m1", { reason: "spam" })).status, 200);
    assert.equal((await call(owner.report, "m1", { reason: "other", note: "x" })).status, 200);
    assert.equal(world.telegram.length, 2);
  });

  test("400 for the reporter's own message, another chat's, or a bad body; nothing sent", async () => {
    const row = { sender: "USER", content: "x", createdAt: new Date(), blocked: false, fileUrl: null, fileName: null, fileType: null };
    world.messages.push({ ...row, id: "own", meetingId: "m1" }, { ...row, id: "else", meetingId: "m2", sender: "OWNER" });
    for (const body of [{ reason: "abuse", messageId: "own" }, { reason: "abuse", messageId: "else" }, { reason: "nope" }, {}]) {
      assert.equal((await call(client.report, "m1", body)).status, 400);
    }
    assert.equal(world.telegram.length, 0);
  });

  test("429 past the limit; a telegram failure still answers ok", async () => {
    world.telegramOk = false;
    assert.equal((await call(client.report, "m1", { reason: "abuse" })).status, 200);
    world.allowed = false;
    assert.equal((await call(client.report, "m1", { reason: "abuse" })).status, 429);
  });
});

test("access: no session 401, not approved 403, someone else's or an unpaid chat 404", async () => {
  for (const [handler, body] of [[client.block, { blocked: true }], [client.report, { reason: "abuse" }]] as const) {
    world.client = null;
    assert.equal((await call(handler, "m1", body)).status, 401);
    world.client = "client-2";
    assert.equal((await call(handler, "m1", body)).status, 404);
    world.client = CLIENT;
  }
  for (const [handler, body] of [[owner.block, { blocked: true }], [owner.report, { reason: "abuse" }]] as const) {
    world.owner = null;
    assert.equal((await call(handler, "m1", body)).status, 403);
    world.owner = { id: "other", cid: 9 };
    assert.equal((await call(handler, "m1", body)).status, 404);
    world.owner = { id: CONSULTANT, cid: 7 };
  }
  world.meetings = [meeting("m1", { paid: false })];
  assert.equal((await call(client.block, "m1", { blocked: true })).status, 404);
  assert.equal(world.blocks.length, 0);
  assert.equal(world.telegram.length, 0);
});
