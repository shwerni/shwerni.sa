/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the ai agent's retention cron: the date boundaries (90 days, a guest's 30, 7 days, the riyadh day),
// the batched deletes (what each one matches, the pending changes a change log points at stay, a
// guest's chats and consents apart from an account's), and the route
// (cron auth, one table failing never stops the others, counts only in the logs)
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// ─── the database: every call recorded, answers per model.method ──────────────

const calls: { model: string; method: string; args: any }[] = [];
let answers: Record<string, (args: any, n: number) => unknown> = {};
const seen: Record<string, number> = {};

const db: any = new Proxy(
  {},
  {
    get: (_t, model) =>
      new Proxy(
        {},
        {
          get: (_m, method) => async (args: any) => {
            const key = `${String(model)}.${String(method)}`;
            calls.push({ model: String(model), method: String(method), args });
            seen[key] = (seen[key] ?? 0) + 1;
            const answer = answers[key];
            if (answer) return answer(args, seen[key]);
            return String(method) === "deleteMany" ? { count: args.where.id.in.length } : [];
          },
        },
      ),
  },
);

stubModule("@/lib/database/db", { __esModule: true, default: db });

// the cron auth, switched per test
let cronAllowed = true;
stubModule("@/lib/api/routes/cron-auth", { isCronRequest: () => cronAllowed });

const { retentionCutoffs } = require("@/lib/ai-agent/retention");
const retention = require("@/data/ai-agent/retention");
const limits = require("@/constants/ai-agent/limits");
const route = require("@/app/api/cron/ai-agent/retention/route");

const BATCH: number = limits.AI_AGENT_RETENTION_BATCH;
const ids = (n: number, prefix = "r") => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${String(i).padStart(4, "0")}` }));

beforeEach(() => {
  calls.length = 0;
  answers = {};
  for (const key of Object.keys(seen)) delete seen[key];
  cronAllowed = true;
});

// ─── the date boundaries ──────────────────────────────────────────────────────

test("chats, usage rows and drafts: strictly older than 90 days; pending changes: 7 days", () => {
  const now = new Date("2026-12-29T00:00:00.000Z");
  const c = retentionCutoffs(now);
  assert.equal(c.conversations.toISOString(), "2026-09-30T00:00:00.000Z");
  assert.equal(c.usageLogs.toISOString(), "2026-09-30T00:00:00.000Z");
  assert.equal(c.drafts.toISOString(), "2026-09-30T00:00:00.000Z");
  assert.equal(c.pendingChanges.toISOString(), "2026-12-22T00:00:00.000Z");
  assert.equal(limits.AI_AGENT_CHAT_RETENTION_DAYS, 90);
  assert.equal(limits.AI_AGENT_PENDING_CHANGE_RETENTION_DAYS, 7);
});

test("a guest's chat and a guest's consent: strictly older than 30 days; an account's chat: 90", () => {
  const now = new Date("2026-12-29T00:00:00.000Z");
  const c = retentionCutoffs(now);
  assert.equal(c.guestConversations.toISOString(), "2026-11-29T00:00:00.000Z");
  assert.equal(c.guestConsents.toISOString(), "2026-11-29T00:00:00.000Z");
  assert.equal(c.conversations.toISOString(), "2026-09-30T00:00:00.000Z");
  assert.equal(limits.AI_AGENT_GUEST_CHAT_RETENTION_DAYS, 30);
  // the guest cookie lasts as long as a guest's consent is kept
  assert.equal(limits.GUEST_COOKIE_DAYS, limits.AI_AGENT_GUEST_CHAT_RETENTION_DAYS);
});

test("a guest's chats go by the 30-day cutoff, an account's by the 90-day one: each delete its own mode only", async () => {
  const c = retentionCutoffs(new Date("2026-12-29T00:00:00.000Z"));
  answers["aiAgentConversation.findMany"] = () => ids(1);
  await retention.deleteAgentConversationsBefore(c.guestConversations, true);
  await retention.deleteAgentConversationsBefore(c.conversations, false);
  const reads = calls.filter((x) => x.model === "aiAgentConversation" && x.method === "findMany").map((x) => x.args.where);
  const deletes = calls.filter((x) => x.model === "aiAgentConversation" && x.method === "deleteMany").map((x) => x.args.where);
  assert.deepEqual(reads, [
    { mode: "GUEST", updatedAt: { lt: c.guestConversations } },
    { mode: { in: ["CLIENT", "CONSULTANT"] }, updatedAt: { lt: c.conversations } },
  ]);
  assert.deepEqual(deletes, [
    { id: { in: ["r0000"] }, mode: "GUEST", updatedAt: { lt: c.guestConversations } },
    { id: { in: ["r0000"] }, mode: { in: ["CLIENT", "CONSULTANT"] }, updatedAt: { lt: c.conversations } },
  ]);
});

test("guests' consents only (no account), given before the cutoff; an account's consent is never deleted", async () => {
  const before = new Date("2026-11-29T00:00:00.000Z");
  answers["aiAgentConsent.findMany"] = () => ids(2, "k");
  assert.deepEqual(await retention.deleteGuestConsentsBefore(before), { deleted: 2, more: false });
  const read = calls.find((x) => x.model === "aiAgentConsent" && x.method === "findMany")!.args;
  assert.deepEqual(read.where, { guestKey: { not: null }, userId: null, acceptedAt: { lt: before } });
  assert.deepEqual(read.orderBy, { acceptedAt: "asc" });
  const del = calls.find((x) => x.model === "aiAgentConsent" && x.method === "deleteMany")!.args;
  assert.deepEqual(del, { where: { id: { in: ["k0000", "k0001"] }, userId: null } });
});

test("a row exactly at the cutoff stays (lt, not lte); one a millisecond older goes", async () => {
  const now = new Date("2026-12-29T00:00:00.000Z");
  const cutoff = retentionCutoffs(now).conversations;
  await retention.deleteAgentConversationsBefore(cutoff, false);
  const where = calls.find((c) => c.model === "aiAgentConversation" && c.method === "findMany")!.args.where;
  assert.deepEqual(where, { mode: { in: ["CLIENT", "CONSULTANT"] }, updatedAt: { lt: cutoff } });
  const matches = (at: Date) => at.getTime() < where.updatedAt.lt.getTime();
  assert.equal(matches(new Date(cutoff.getTime())), false);
  assert.equal(matches(new Date(cutoff.getTime() - 1)), true);
});

test("the admins' flags: resolved more than 90 days ago only; an open flag is never matched", async () => {
  const c = retentionCutoffs(new Date("2026-12-29T00:00:00.000Z"));
  assert.equal(c.resolvedFlags.toISOString(), "2026-09-30T00:00:00.000Z");
  assert.equal(limits.AI_AGENT_FLAG_RETENTION_DAYS, 90);

  answers["aiAgentFlag.findMany"] = () => ids(2, "f");
  assert.deepEqual(await retention.deleteResolvedFlagsBefore(c.resolvedFlags), { deleted: 2, more: false });
  const read = calls.find((x) => x.model === "aiAgentFlag" && x.method === "findMany")!.args;
  // lt never matches null in postgres: an unresolved flag stays, whatever its age
  assert.deepEqual(read.where, { resolvedAt: { lt: c.resolvedFlags } });
  assert.ok(!("createdAt" in read.where));
  const del = calls.find((x) => x.model === "aiAgentFlag" && x.method === "deleteMany")!.args;
  assert.deepEqual(del, { where: { id: { in: ["f0000", "f0001"] }, resolvedAt: { lt: c.resolvedFlags } } });
});

test("the route deletes resolved flags", async () => {
  answers["aiAgentFlag.findMany"] = () => ids(1, "f");
  const body = await (await route.GET(new Request("https://www.shwerni.sa/api/cron/ai-agent/retention"))).json();
  assert.deepEqual(body.resolvedFlags, { deleted: 1, more: false });
});

test("date overrides: before riyadh today, which turns at 21:00 utc", () => {
  assert.equal(retentionCutoffs(new Date("2026-12-28T20:59:59.999Z")).dayOverridesBefore, "2026-12-28");
  assert.equal(retentionCutoffs(new Date("2026-12-28T21:00:00.000Z")).dayOverridesBefore, "2026-12-29");
  // the cron's run (00:00 utc = 03:00 riyadh): yesterday's override goes, today's stays
  assert.equal(retentionCutoffs(new Date("2026-12-29T00:00:00.000Z")).dayOverridesBefore, "2026-12-29");
});

// ─── the deletes ──────────────────────────────────────────────────────────────

test("each table's delete matches its cutoff only", async () => {
  const before = new Date("2026-09-30T00:00:00.000Z");
  await retention.deleteAgentUsageLogsBefore(before);
  await retention.deleteAgentDraftsBefore(before);
  await retention.deleteDayOverridesBefore("2026-12-29");

  const find = (model: string) => calls.find((c) => c.model === model && c.method === "findMany")!.args;
  assert.deepEqual(find("aiAgentUsageLog").where, { createdAt: { lt: before } });
  assert.deepEqual(find("aiAgentBookingDraft").where, { createdAt: { lt: before } });
  assert.deepEqual(find("consultantDayOverride").where, { date: { lt: "2026-12-29" } });
});

test("batches: full batches go on, a short one ends the run; the count adds up", async () => {
  answers["aiAgentUsageLog.findMany"] = (_args, n) => (n === 1 ? ids(BATCH, "a") : n === 2 ? ids(BATCH, "b") : ids(3, "c"));
  const result = await retention.deleteAgentUsageLogsBefore(new Date());
  assert.deepEqual(result, { deleted: BATCH * 2 + 3, more: false });

  const deletes = calls.filter((c) => c.model === "aiAgentUsageLog" && c.method === "deleteMany");
  assert.equal(deletes.length, 3);
  // each delete is by the batch's ids only
  assert.deepEqual(deletes[2].args, { where: { id: { in: ["c0000", "c0001", "c0002"] } } });
  // each read takes one batch, oldest first
  const read = calls.find((c) => c.model === "aiAgentUsageLog" && c.method === "findMany")!.args;
  assert.equal(read.take, BATCH);
  assert.deepEqual(read.orderBy, { createdAt: "asc" });
});

test("a run stops after the batch cap and says more is left", async () => {
  answers["aiAgentBookingDraft.findMany"] = () => ids(BATCH);
  const result = await retention.deleteAgentDraftsBefore(new Date());
  assert.equal(result.more, true);
  assert.equal(result.deleted, BATCH * limits.AI_AGENT_RETENTION_MAX_BATCHES);
});

test("nothing old: one read, no delete", async () => {
  const result = await retention.deleteDayOverridesBefore("2026-12-29");
  assert.deepEqual(result, { deleted: 0, more: false });
  assert.ok(!calls.some((c) => c.method === "deleteMany"));
});

test("a chat's delete keeps its cutoff (one that got a message since stays); messages aren't deleted by hand", async () => {
  const before = new Date("2026-09-30T00:00:00.000Z");
  answers["aiAgentConversation.findMany"] = () => ids(2);
  await retention.deleteAgentConversationsBefore(before, false);
  const del = calls.find((c) => c.model === "aiAgentConversation" && c.method === "deleteMany")!.args;
  assert.deepEqual(del, {
    where: { id: { in: ["r0000", "r0001"] }, mode: { in: ["CLIENT", "CONSULTANT"] }, updatedAt: { lt: before } },
  });
  // the cascade takes the messages
  assert.ok(!calls.some((c) => c.model === "aiAgentMessage"));
});

test("pending changes: the ones a change log points at stay, the scan moves on by id", async () => {
  const before = new Date("2026-12-22T00:00:00.000Z");
  const first = ids(BATCH, "p");
  answers["aiAgentPendingChange.findMany"] = (_args, n) => (n === 1 ? first : [{ id: "q1" }, { id: "q2" }]);
  // the first batch: two of them were applied (logged); the second: q2 was
  answers["aiAgentChangeLog.findMany"] = (args) =>
    args.where.changeId.in
      .filter((id: string) => id === "p0000" || id === "p0007" || id === "q2")
      .map((changeId: string) => ({ changeId }));

  const result = await retention.deleteAgentPendingChangesBefore(before);
  assert.deepEqual(result, { deleted: BATCH - 2 + 1, more: false });

  const reads = calls.filter((c) => c.model === "aiAgentPendingChange" && c.method === "findMany");
  assert.deepEqual(reads[0].args.where, { createdAt: { lt: before } });
  // the second read starts after the first batch's last id (the logged ones aren't read again)
  assert.deepEqual(reads[1].args.where, { createdAt: { lt: before }, id: { gt: first[BATCH - 1].id } });

  const deletes = calls.filter((c) => c.model === "aiAgentPendingChange" && c.method === "deleteMany");
  const gone = deletes.flatMap((d) => d.args.where.id.in);
  assert.ok(!gone.includes("p0000") && !gone.includes("p0007") && !gone.includes("q2"));
  assert.ok(gone.includes("p0001") && gone.includes("q1"));
});

test("never the change log or the chat access log: only reads of the change log", async () => {
  answers["aiAgentPendingChange.findMany"] = (_args, n) => (n === 1 ? ids(3) : []);
  const req = new Request("https://www.shwerni.sa/api/cron/ai-agent/retention");
  await route.GET(req);
  assert.ok(!calls.some((c) => c.model === "aiAgentChatAccessLog"));
  assert.ok(calls.filter((c) => c.model === "aiAgentChangeLog").every((c) => c.method === "findMany"));
  // never the messages by hand; the consents only as guests' (no account)
  assert.ok(!calls.some((c) => c.model === "aiAgentMessage"));
  const consents = calls.filter((c) => c.model === "aiAgentConsent");
  assert.ok(consents.length > 0);
  assert.ok(consents.every((c) => c.args.where.userId === null));
});

test("the route runs both chat cutoffs and the guests' consents", async () => {
  const body = await (await route.GET(new Request("https://www.shwerni.sa/api/cron/ai-agent/retention"))).json();
  for (const name of ["conversations", "guestConversations", "guestConsents"])
    assert.deepEqual(body[name], { deleted: 0, more: false }, name);
});

// ─── the route ────────────────────────────────────────────────────────────────

test("the route: without the cron secret, 401 and nothing is read", async () => {
  cronAllowed = false;
  const res = await route.GET(new Request("https://www.shwerni.sa/api/cron/ai-agent/retention"));
  assert.equal(res.status, 401);
  assert.equal(calls.length, 0);
});

test("the route: one table failing never stops the others; logs hold counts and codes only", async () => {
  answers["aiAgentUsageLog.findMany"] = () => ids(4);
  answers["aiAgentBookingDraft.findMany"] = () => {
    const error = new Error("Invalid `prisma.aiAgentBookingDraft.findMany()` invocation: { phone: \"966551234567\" }");
    error.name = "PrismaClientKnownRequestError";
    (error as any).code = "P1001";
    throw error;
  };

  const logged: string[] = [];
  const log = console.log;
  const err = console.error;
  console.log = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
  console.error = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
  let body: any;
  try {
    body = await (await route.GET(new Request("https://www.shwerni.sa/api/cron/ai-agent/retention"))).json();
  } finally {
    console.log = log;
    console.error = err;
  }

  assert.deepEqual(body.usageLogs, { deleted: 4, more: false });
  assert.deepEqual(body.drafts, { error: "PrismaClientKnownRequestError P1001" });
  // the ones after the failure still ran
  assert.deepEqual(body.pendingChanges, { deleted: 0, more: false });
  assert.deepEqual(body.dayOverrides, { deleted: 0, more: false });

  assert.ok(logged.includes("[cron-ai-agent-retention] usageLogs deleted=4"));
  assert.ok(logged.includes("[cron-ai-agent-retention] drafts failed: PrismaClientKnownRequestError P1001"));
  assert.ok(!logged.some((line) => line.includes("966551234567") || line.includes("invocation")));
});
