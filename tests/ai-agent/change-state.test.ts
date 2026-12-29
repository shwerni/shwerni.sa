/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: how a pending change ends in the database (finishPendingChange). a cancel is
// CANCELLED with no failure; a stopped confirm is FAILED with its reason; an applied one is APPLIED,
// with its log row in the same transaction. the database is an in-memory recorder
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const calls: { model: string; method: string; args: any }[] = [];
const db: any = {
  aiAgentPendingChange: {
    update: (args: any) => {
      calls.push({ model: "aiAgentPendingChange", method: "update", args });
      return Promise.resolve({ id: args.where.id });
    },
  },
  aiAgentChangeLog: {
    create: (args: any) => {
      calls.push({ model: "aiAgentChangeLog", method: "create", args });
      return Promise.resolve({ id: "l1" });
    },
  },
  $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
};
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });

const { finishPendingChange } = require("@/data/ai-agent/changes");

beforeEach(() => {
  calls.length = 0;
});

test("a cancel: CANCELLED, no failure, no log", async () => {
  await finishPendingChange("p1", { applied: false, cancelled: true });
  assert.deepEqual(calls, [
    { model: "aiAgentPendingChange", method: "update", args: { where: { id: "p1" }, data: { state: "CANCELLED" } } },
  ]);
});

test("a stopped confirm: FAILED with its reason (or failed)", async () => {
  await finishPendingChange("p1", { applied: false, failure: "changed" });
  await finishPendingChange("p2", { applied: false });
  assert.deepEqual(
    calls.map((c) => c.args.data),
    [
      { state: "FAILED", failure: "changed" },
      { state: "FAILED", failure: "failed" },
    ],
  );
});

test("applied: APPLIED and its log row together", async () => {
  const log = { cid: 7, userId: "u1", kind: "PRICES", before: {}, after: {} };
  await finishPendingChange("p1", { applied: true, log });
  assert.equal(calls[0].args.data.state, "APPLIED");
  assert.deepEqual(calls[1].args, { data: { changeId: "p1", ...log } });
});
