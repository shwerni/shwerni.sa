/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// account deletion and the ai agent: anonymizeUserInTx (also run by a consultant's closure) deletes
// the account's saved chats (their messages cascade), consents, booking drafts and pending changes,
// each by the account's user id only. the change log stays (audit records)
import { test } from "node:test";
import assert from "node:assert/strict";

// the transaction: every call recorded; a few reads answer
const calls: { model: string; method: string; args: any }[] = [];
const answers: Record<string, unknown> = {
  "user.findUniqueOrThrow": { phone: "966551234567" },
  "participant.findMany": [],
};
const tx: any = new Proxy(
  {},
  {
    get: (_t, model) =>
      model === "$executeRaw"
        ? async () => 0
        : new Proxy(
            {},
            {
              get: (_m, method) => async (args: any) => {
                calls.push({ model: String(model), method: String(method), args });
                return answers[`${String(model)}.${String(method)}`] ?? { count: 0 };
              },
            },
          ),
  },
);

stubModule("@/lib/database/db", { __esModule: true, default: tx });
stubModule("@/lib/notifications/site", { notificationSecurityOtp: async () => {} });
stubModule("@/lib/rate-limit", { rateLimit: async () => true });

const { anonymizeUserInTx } = require("@/data/account-deletion");

test("the agent's chats, consents, drafts and pending changes go, by the account only; the change log stays", async () => {
  await anonymizeUserInTx(tx, "u1");

  const agent = calls.filter((c) => c.model.startsWith("aiAgent"));
  assert.deepEqual(
    agent.map((c) => [c.model, c.method, c.args]),
    [
      ["aiAgentConversation", "deleteMany", { where: { userId: "u1" } }],
      ["aiAgentConsent", "deleteMany", { where: { userId: "u1" } }],
      ["aiAgentBookingDraft", "deleteMany", { where: { userId: "u1" } }],
      ["aiAgentPendingChange", "deleteMany", { where: { userId: "u1" } }],
    ],
  );
  assert.ok(!calls.some((c) => c.model === "aiAgentChangeLog"));
});
