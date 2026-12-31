/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// a client's account deletion, end to end through the handler the app and the website share: what
// blocks it, what it changes, and what it never deletes; and the unverified sign-ups' purge, which
// must never take an anonymized account. the database is a recorder
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const LABEL = "مستخدم محذوف";
const CODE = "12345";

const world = {
  upcoming: false,
  credit: 0,
  refund: null as any,
  users: [] as { id: string }[],
  authors: [] as { author: string }[],
  calls: [] as { model: string; method: string; args: any }[],
};

const answers: Record<string, (args: any) => any> = {
  "user.findUnique": () => ({ role: "USER", deletedAt: null, _count: { Consultant: 0 } }),
  "user.findUniqueOrThrow": () => ({ phone: "966551234567" }),
  "user.findMany": () => world.users,
  "order.findMany": () => world.authors,
  "wallet.findUnique": () => ({ credit: world.credit }),
  "refundRequest.findFirst": () => world.refund,
  "participant.findMany": () => [],
  "mobileVerification.findFirst": () => ({
    id: "v1",
    value: `${createHash("sha256").update(`u1:${CODE}`).digest("hex")}:0`,
    expiresAt: new Date(Date.now() + 60_000),
  }),
};

const db: any = new Proxy(
  {},
  {
    get: (_t, key) => {
      if (key === "$transaction") return (run: any) => run(db);
      if (key === "$queryRaw") return async () => [{ upcoming: world.upcoming }];
      if (key === "$executeRaw") return async () => 0;
      if (typeof key === "symbol" || key === "then") return undefined;
      return new Proxy(
        {},
        {
          get: (_m, method) => async (args: any) => {
            world.calls.push({ model: key, method: String(method), args });
            const answer = answers[`${key}.${String(method)}`];
            return answer ? answer(args) : { count: 0 };
          },
        },
      );
    },
  },
);

stubModule("@/lib/database/db", { __esModule: true, default: db });
stubModule("@/lib/notifications/site", { notificationSecurityOtp: async () => {} });
stubModule("@/lib/rate-limit", { rateLimit: async () => true });

const { checkAccountDeletion, deleteAccount } = require("@/handlers/clients/account-deletion");
const { removeUnverifiedUsers } = require("@/data/user");

const of = (model: string, method: string) =>
  world.calls.filter((c) => c.model === model && c.method === method);

const originalLog = console.log;
process.on("exit", () => {
  console.log = originalLog;
});
beforeEach(() => {
  console.log = () => undefined;
  Object.assign(world, { upcoming: false, credit: 0, refund: null, users: [], authors: [], calls: [] });
});

describe("what blocks a client's deletion", () => {
  test("a refund request waiting for review or approved, on the client's own orders", async () => {
    world.refund = { id: "r1" };
    const { blockers } = await checkAccountDeletion("u1");
    assert.deepEqual(blockers.map((b: any) => b.code), ["pending_refund"]);
    assert.match(blockers[0].message, /طلب استرداد قيد المعالجة/);
    assert.deepEqual(of("refundRequest", "findFirst")[0].args.where, {
      state: { in: ["PENDING", "APPROVED"] },
      order: { author: "u1" },
    });

    await assert.rejects(deleteAccount("u1", CODE), (err: any) => err.status === 409);
    assert.equal(of("user", "update").length, 0);
  });

  test("upcoming sessions and a wallet balance still block; nothing pending doesn't", async () => {
    world.upcoming = true;
    world.credit = 10;
    const { blockers } = await checkAccountDeletion("u1");
    assert.deepEqual(blockers.map((b: any) => b.code), ["upcoming_sessions", "wallet_balance"]);

    world.upcoming = false;
    world.credit = 0;
    assert.deepEqual((await checkAccountDeletion("u1")).blockers, []);
  });
});

describe("the deletion", () => {
  test("keeps the user row, anonymizes, ends access, removes favorites and likes", async () => {
    assert.deepEqual(await deleteAccount("u1", CODE), { deleted: true });

    const { where, data } = of("user", "update")[0].args;
    assert.deepEqual(where, { id: "u1" });
    assert.equal(data.name, LABEL);
    for (const field of ["phone", "email", "image", "password", "phoneVerified"]) {
      assert.equal(data[field], null, field);
    }
    assert.ok(data.deletedAt instanceof Date);

    for (const model of [
      "account", "mobileAccount", "mobileSession", "pushToken", "voipPushToken", "favorite", "articleLike",
    ]) {
      assert.deepEqual(of(model, "deleteMany").map((c) => c.args), [{ where: { userId: "u1" } }], model);
    }

    assert.deepEqual(of("review", "updateMany")[0].args, { where: { author: "u1" }, data: { name: LABEL } });
    // the other party of a reconciliation order
    assert.deepEqual(of("reconciliation", "updateMany")[0].args, {
      where: { order: { author: "u1" } },
      data: { name: LABEL, phone: LABEL },
    });
  });

  test("only access, preferences and the assistant's chats are ever deleted", async () => {
    await deleteAccount("u1", CODE);
    const deleted = new Set(world.calls.filter((c) => c.method.startsWith("delete")).map((c) => c.model));
    // a new delete has to be added here on purpose: never orders, payments, refunds, invoices,
    // wallets, finance logs, reviews, chat messages or user blocks
    assert.deepEqual([...deleted].sort(), [
      "account", "aiAgentBookingDraft", "aiAgentConsent", "aiAgentConversation", "aiAgentPendingChange",
      "articleLike", "favorite", "mobileAccount", "mobileSession", "mobileVerification", "pushToken",
      "verificationToken", "voipPushToken",
    ]);
  });
});

describe("the unverified sign-ups' purge (hard delete)", () => {
  test("never an anonymized account, nor one with a wallet, a consultant or orders", async () => {
    world.users = [{ id: "empty" }, { id: "has-orders" }];
    world.authors = [{ author: "has-orders" }];
    const deadline = new Date();
    await removeUnverifiedUsers(deadline);

    const { where } = of("user", "deleteMany")[0].args;
    assert.deepEqual(where.id, { in: ["empty"] });
    assert.equal(where.deletedAt, null);
    assert.equal(where.phoneVerified, null);
    assert.equal(where.role, "USER");
    assert.deepEqual(where.created_at, { lt: deadline });
    assert.deepEqual(where.Consultant, { none: {} });
    assert.deepEqual(where.Wallet, { none: {} });
  });
});
