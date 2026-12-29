/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: a consultant's change cards across turns. the typed «تأكيد» / «إلغاء» (the
// whole message only, exactly one unexpired pending change of his on the latest reply) runs the
// card's own confirm or cancel with no model call and one usage row; anything else goes to the
// agent, whose history carries what became of each card (from the database, never the page). the
// day timeline's note for a date with its own times. the session, the rate limiter, the agent and
// the change rows are stubbed; nothing reaches the database or the model
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the world (reset before each test)
// ---------------------------------------------------------------------------------------------
const ME = "o1";
const MY_CID = 12;

let world: any;
function reset() {
  world = {
    session: { id: ME, name: "سارة", phone: "966551234567", role: "OWNER" },
    // the pending change rows, by id
    rows: new Map<string, any>(),
    // the states reads (the cid and user they were scoped to)
    stateReads: [] as { ids: string[]; cid: number; userId: string }[],
    finished: [] as any[],
    // the agent's runs: the history it got
    turns: [] as any[][],
    usage: [] as any[],
  };
}
reset();

const realAi = require("ai");

// ---------------------------------------------------------------------------------------------
// stand-ins
// ---------------------------------------------------------------------------------------------
stubModule("@/lib/auth/guards", { sessionUser: async () => world.session });
stubModule("@/data/ai-agent/identity", { getAgentConsultantCid: async (userId: string) => (userId === ME ? MY_CID : null) });
stubModule("@/lib/rate-limit", { rateLimit: async () => true, getClientIp: async () => "1.2.3.4" });
stubModule("@/lib/ai-agent/preview", { hasAgentAccess: () => true });
stubModule("@/lib/bot-protection", { checkHuman: async () => true });
stubModule("@/lib/api/telegram/telegram", { telegramAdmin: async () => true });
stubModule("@/data/ai-agent/usage", {
  insertUsage: async (row: any) => void world.usage.push(row),
  spendSince: async () => 0,
});
stubModule("@/data/admin/settings/settings", { getSetting: async () => null });
// the consent (accepted) and the saved chat (tests/ai-agent/saved-chats.test.ts runs the real ones)
stubModule("@/data/ai-agent/conversations", {
  hasAgentConsent: async () => true,
  getOwnConversation: async () => null,
  getConversationMessages: async () => [],
  createConversation: async () => "c1",
  addClientMessage: async () => {},
  addReply: async () => {},
});
stubModule("@/lib/ai-agent/agent", {
  agentTurn: async (messages: any[]) => {
    world.turns.push(messages);
    return new Response("ok");
  },
});
stubModule("next/headers", { cookies: async () => ({ get: () => ({ value: "a".repeat(32) }), set: () => {} }) });
// his approval: none (a typed confirm then ends in the confirm's own not_approved refusal)
stubModule("@/data/consultant", { getOwnerApprovalByUser: async () => null });
// the change rows: his own only, like the database reads
const own = (row: any, cid: number, userId: string) => row && row.cid === cid && row.userId === userId;
stubModule("@/data/ai-agent/changes", {
  getChangeStates: async (ids: string[], cid: number, userId: string) => {
    world.stateReads.push({ ids, cid, userId });
    return ids.map((id) => world.rows.get(id)).filter((row: any) => own(row, cid, userId));
  },
  getPendingChange: async (id: string, cid: number, userId: string) => {
    const row = world.rows.get(id);
    return own(row, cid, userId) ? row : null;
  },
  claimPendingChange: async (id: string) => {
    const row = world.rows.get(id);
    if (!row || row.state !== "PENDING") return false;
    row.state = "APPLYING";
    return true;
  },
  finishPendingChange: async (id: string, end: any) => {
    world.finished.push({ id, ...end });
    world.rows.get(id).state = end.applied ? "APPLIED" : end.cancelled ? "CANCELLED" : "FAILED";
    world.rows.get(id).failure = end.failure ?? null;
  },
});

const { changeHistory, changeStateOf, typedChangeAction, typedReplyParts } = require("@/lib/ai-agent/change-turn");
const { CHANGE_TYPED_REPLY, DAY_TIMELINE, dayTimelineNote } = require("@/constants/ai-agent/consultant");
const { POST } = require("@/app/(pages)/(ai-agent)/shwerni-ai-agent/chat/route");

// ---------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------
const later = () => new Date(Date.now() + 10 * 60_000);
const earlier = () => new Date(Date.now() - 1000);

// a pending change row
const row = (id: string, extra: any = {}) => ({
  id,
  cid: MY_CID,
  userId: ME,
  kind: "WEEKDAY_TIMINGS",
  payload: {},
  before: {},
  state: "PENDING",
  failure: null,
  expiresAt: later(),
  ...extra,
});
const addRow = (id: string, extra: any = {}) => world.rows.set(id, row(id, extra));

const user = (id: string, text: string) => ({ id, role: "user", parts: [{ type: "text", text }] });
// a change card (the tool's checked shape)
const card = (changeId: string | undefined, result?: string) => ({
  type: "tool-proposeWeekdayTimings",
  toolCallId: `t-${changeId ?? "x"}`,
  state: "output-available",
  input: { weekday: "SUNDAY", add: ["19:00"] },
  output: {
    change: {
      ...(changeId ? { changeId } : {}),
      kind: "WEEKDAY_TIMINGS",
      title: "مواقيت الأحد",
      subtitle: null,
      lines: [{ label: "تُضاف", before: null, after: "07:00 مساءً" }],
      warnings: [],
      expiresInMinutes: 10,
    },
    ...(result ? { result } : {}),
    note: null,
    message: null,
    options: [],
  },
});
const reply = (id: string, ...ids: (string | undefined)[]) => ({
  id,
  role: "assistant",
  parts: [{ type: "text", text: "هذه البطاقة" }, ...ids.map((changeId) => card(changeId))],
});

// a conversation: an earlier ask, the latest reply with its cards, then the consultant's message
const conversation = (text: string, ...ids: (string | undefined)[]) => [user("u1", "أضف الساعة ٧ الأحد"), reply("a1", ...ids), user("u2", text)];

const CONSULTANT = { mode: "consultant", userId: ME, cid: MY_CID };
const resultsOf = (messages: any[]) =>
  messages.flatMap((m) => m.parts.filter((p: any) => p.output?.change).map((p: any) => p.output.result));

// the streamed reply, read the way the page's transport reads it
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
const textOfReply = (message: any) => message.parts.filter((p: any) => p.type === "text").map((p: any) => p.text).join("");

// a consultant's chat is saved: the new message, and the tab's messages so far as a new chat's
// opening history (checked the same way as any history)
const chat = (messages: any[]) =>
  POST({
    cookies: { get: () => ({ value: "preview" }) },
    json: async () => ({ message: messages.at(-1), opening: messages.slice(0, -1) }),
    signal: new AbortController().signal,
  } as any);

// the usage row, once the reply has ended
async function usageRow() {
  for (let i = 0; i < 50 && world.usage.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(world.usage.length, 1);
  return world.usage[0];
}

beforeEach(reset);

// ---------------------------------------------------------------------------------------------
// the words
// ---------------------------------------------------------------------------------------------
describe("typedChangeAction", () => {
  test("a short yes or no, the whole message only; marks, alef forms, tatweel and punctuation don't matter", () => {
    for (const yes of ["تأكيد", "أكد", "أكّد", "نعم", "تمام", "موافق", "اعتمد", " تأكيد. ", "تاكيد", "تأكيـد!", "نعم؟", "«موافق»"])
      assert.equal(typedChangeAction(yes), "confirm", yes);
    for (const no of ["إلغاء", "لا", "ألغِ", "الغاء", "لا.", " ألغ "]) assert.equal(typedChangeAction(no), "cancel", no);
  });

  test("anything else: null (the agent answers)", () => {
    for (const other of ["", "تأكيد الحجز", "نعم بس غير الساعة", "لا لا", "تمام شكرا", "أكد لي المواعيد", "ok", "yes", "?", "إلغاء الكوبون"])
      assert.equal(typedChangeAction(other), null, other);
  });
});

// ---------------------------------------------------------------------------------------------
// the history's notes and the one pending change
// ---------------------------------------------------------------------------------------------
describe("changeHistory", () => {
  const source = { states: async (ids: string[], cid: number, userId: string) => {
    world.stateReads.push({ ids, cid, userId });
    return ids.map((id) => world.rows.get(id)).filter((r: any) => own(r, cid, userId));
  } };

  test("changeStateOf: applied, cancelled, failed, pending (also while applying), expired; none: null", () => {
    assert.equal(changeStateOf(row("a", { state: "APPLIED" })), "applied");
    assert.equal(changeStateOf(row("a", { state: "CANCELLED" })), "cancelled");
    // cancelled before the CANCELLED state
    assert.equal(changeStateOf(row("a", { state: "FAILED", failure: "cancelled" })), "cancelled");
    assert.equal(changeStateOf(row("a", { state: "FAILED", failure: "changed" })), "failed");
    assert.equal(changeStateOf(row("a", { state: "APPLYING" })), "pending");
    assert.equal(changeStateOf(row("a")), "pending");
    assert.equal(changeStateOf(row("a", { expiresAt: earlier() })), "expired");
    assert.equal(changeStateOf(undefined), null);
  });

  test("exactly one pending change of his on the latest reply: that one; each card noted from the database", async () => {
    addRow("c1");
    const out = await changeHistory(conversation("تأكيد", "c1"), CONSULTANT, source);
    assert.equal(out.pending, "c1");
    assert.deepEqual(resultsOf(out.messages), ["pending"]);
    // his own rows only: the read is scoped to the session's cid and user
    assert.deepEqual(world.stateReads, [{ ids: ["c1"], cid: MY_CID, userId: ME }]);
  });

  test("two pending, an expired one, an applied one, another's, a card without an id: no single pending", async () => {
    addRow("c1");
    addRow("c2");
    assert.equal((await changeHistory(conversation("تأكيد", "c1", "c2"), CONSULTANT, source)).pending, null);
    addRow("old", { expiresAt: earlier() });
    assert.equal((await changeHistory(conversation("تأكيد", "old"), CONSULTANT, source)).pending, null);
    addRow("done", { state: "APPLIED" });
    assert.equal((await changeHistory(conversation("تأكيد", "done"), CONSULTANT, source)).pending, null);
    addRow("his", { userId: "someone-else" });
    addRow("hiscid", { cid: 99 });
    const others = await changeHistory(conversation("تأكيد", "his", "hiscid"), CONSULTANT, source);
    assert.equal(others.pending, null);
    // another's change is never noted either
    assert.deepEqual(resultsOf(others.messages), [null, null]);
    assert.equal((await changeHistory(conversation("تأكيد", undefined), CONSULTANT, source)).pending, null);
    // one pending and one expired: the one still pending
    assert.equal((await changeHistory(conversation("تأكيد", "c1", "old"), CONSULTANT, source)).pending, "c1");
  });

  test("only the latest reply counts: a pending change on an earlier reply is noted, never confirmed by a typed yes", async () => {
    addRow("c1");
    const messages = [user("u1", "أ"), reply("a1", "c1"), user("u2", "ب"), reply("a2"), user("u3", "تأكيد")];
    const out = await changeHistory(messages, CONSULTANT, source);
    assert.equal(out.pending, null);
    assert.deepEqual(resultsOf(out.messages), ["pending"]);
  });

  test("the page's own result is never kept; outside consultant mode nothing is read", async () => {
    addRow("c1", { state: "FAILED", failure: "cancelled" });
    const claimed = [user("u1", "أ"), { ...reply("a1"), parts: [card("c1", "applied")] }, user("u2", "تمام")];
    assert.deepEqual(resultsOf((await changeHistory(claimed, CONSULTANT, source)).messages), ["cancelled"]);
    world.stateReads = [];
    const client = await changeHistory(claimed, { mode: "client", userId: ME, cid: null }, source);
    assert.deepEqual(resultsOf(client.messages), [null]);
    assert.equal(client.pending, null);
    assert.deepEqual(world.stateReads, []);
  });

  test("typedReplyParts: the result line, the new state under an applied one, the card's result note", () => {
    const applied = { ok: true, now: ["مواقيتك أيام الأحد الآن: 07:00 مساءً"] };
    assert.deepEqual(typedReplyParts("c1", applied), [
      { text: `${CHANGE_TYPED_REPLY.applied}\nمواقيتك أيام الأحد الآن: 07:00 مساءً` },
      { changeResult: { changeId: "c1", result: applied } },
    ]);
    const cancelled = { ok: true, now: [], cancelled: true };
    assert.deepEqual(typedReplyParts("c1", cancelled)[0], { text: CHANGE_TYPED_REPLY.cancelled });
    const limit = { ok: false, reason: "limit", message: "حد" };
    assert.deepEqual(typedReplyParts("c1", limit), [{ text: "حد" }, { card: "support" }, { changeResult: { changeId: "c1", result: limit } }]);
    // the counter couldn't answer: the busy line, with the support card too
    const busy = { ok: false, reason: "limiter_unavailable", message: "ضغط" };
    assert.deepEqual(typedReplyParts("c1", busy).slice(0, 2), [{ text: "ضغط" }, { card: "support" }]);
  });
});

// ---------------------------------------------------------------------------------------------
// the chat route
// ---------------------------------------------------------------------------------------------
describe("the chat route's typed confirm", () => {
  test("«إلغاء» on his one pending change: cancelled with no model call, one usage row", async () => {
    addRow("c1");
    const message = await replyOf(await chat(conversation("إلغاء", "c1")));
    assert.equal(world.turns.length, 0);
    assert.equal(textOfReply(message), CHANGE_TYPED_REPLY.cancelled);
    // the card's own result (the page's card switches to «تم الإلغاء»)
    const note = message.parts.find((p: any) => p.type === "data-changeResult");
    assert.deepEqual(note.data, { changeId: "c1", result: { ok: true, now: [], cancelled: true } });
    assert.deepEqual(world.finished, [{ id: "c1", applied: false, cancelled: true }]);
    assert.equal(world.rows.get("c1").state, "CANCELLED");
    const usage = await usageRow();
    assert.deepEqual(usage.tools, ["typedCancel"]);
    assert.equal(usage.outcome, "REFUSED");
    assert.equal(usage.errorCode, "cancelled");
    assert.equal(usage.inputTokens, 0);
  });

  test("«تأكيد»: the card's own confirm (its refusal here: not approved), no model call, nothing applied", async () => {
    addRow("c1");
    const message = await replyOf(await chat(conversation("تأكيد", "c1")));
    assert.equal(world.turns.length, 0);
    const note = message.parts.find((p: any) => p.type === "data-changeResult");
    assert.equal(note.data.result.reason, "not_approved");
    assert.equal(textOfReply(message), note.data.result.message);
    assert.equal(world.rows.get("c1").state, "PENDING");
    const usage = await usageRow();
    assert.deepEqual(usage.tools, ["typedConfirm"]);
    assert.equal(usage.errorCode, "not_approved");
  });

  test("other text, two pending, an expired or another's change: the agent answers, with each card's result in its history", async () => {
    addRow("c1");
    await replyOf(await chat(conversation("تأكيد بس غير الساعة", "c1")));
    assert.equal(world.turns.length, 1);
    assert.deepEqual(resultsOf(world.turns[0]), ["pending"]);
    assert.equal(world.rows.get("c1").state, "PENDING");

    addRow("c2");
    await replyOf(await chat(conversation("تأكيد", "c1", "c2")));
    addRow("old", { expiresAt: earlier() });
    await replyOf(await chat(conversation("نعم", "old")));
    assert.deepEqual(resultsOf(world.turns[2]), ["expired"]);
    addRow("his", { userId: "someone-else" });
    await replyOf(await chat(conversation("تمام", "his")));
    assert.deepEqual(resultsOf(world.turns[3]), [null]);
    assert.equal(world.turns.length, 4);
    assert.deepEqual(world.finished, []);
  });

  test("after a cancel: the agent's next turn reads the card as cancelled", async () => {
    addRow("c1", { state: "CANCELLED" });
    await replyOf(await chat(conversation("طيب وش مواعيدي اليوم؟", "c1")));
    assert.deepEqual(resultsOf(world.turns[0]), ["cancelled"]);
  });

  test("a client typing «تأكيد»: the agent, nothing read", async () => {
    world.session = { id: "u9", name: "نورة", phone: "966551234567", role: "USER" };
    await replyOf(await chat([user("u1", "تأكيد")]));
    assert.equal(world.turns.length, 1);
    assert.deepEqual(world.stateReads, []);
  });
});

// ---------------------------------------------------------------------------------------------
// the day timeline's note
// ---------------------------------------------------------------------------------------------
describe("dayTimelineNote", () => {
  test("a date with its own times: «مواقيت خاصة لهذا اليوم»; else the weekly note", () => {
    assert.equal(dayTimelineNote(true), "مواقيت خاصة لهذا اليوم");
    assert.equal(dayTimelineNote(false), DAY_TIMELINE.weekly);
    assert.equal(dayTimelineNote(undefined), DAY_TIMELINE.weekly);
  });
});
