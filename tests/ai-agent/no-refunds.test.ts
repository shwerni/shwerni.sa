/* eslint-disable @typescript-eslint/no-require-imports */
// shwerni ai agent: it never refunds, cancels or reschedules. no tool, button or change card does
// any of them; the agent's code never writes an order, a meeting or a payment (a booking goes only
// through the website's Pay handler) and never reaches the refund or status functions; the prompt
// and getSupport send these requests to the customer service card in every mode. no model runs
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// the database is never reached here
const db = new Proxy({}, { get: (_t, key) => (key === "__esModule" ? false : () => assert.fail(`db.${String(key)}`)) });
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });

const { createAgentTools } = require("@/lib/ai-agent/tools");
const { AGENT_MODE_TOOLS, AGENT_TOOL_NAMES, CONSULTANT_ACTIONS, ORDER_ACTIONS, getSupportInput } = require("@/lib/ai-agent/schemas");
const { buildInstructions } = require("@/lib/ai-agent/prompt");
const { AiAgentChangeKind } = require("@/lib/generated/prisma/enums");

const FORBIDDEN = /cancel|refund|reschedul|postpone|إلغاء|استرجاع|تأجيل/i;

// every source file of the agent: its lib, its data, its routes and its components
const ROOTS = ["lib/ai-agent", "data/ai-agent", "app/(pages)/(ai-agent)", "components/clients/ai-agent"];
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}
const FILES = ROOTS.flatMap(sources);

describe("no refund, cancel or reschedule", () => {
  test("no tool, order button or consultant button is one", () => {
    for (const name of AGENT_TOOL_NAMES) assert.ok(!FORBIDDEN.test(name), name);
    for (const action of [...ORDER_ACTIONS, ...CONSULTANT_ACTIONS]) assert.ok(!FORBIDDEN.test(action), action);
    // the order buttons only open pages: join, review, the consultant's page, the next session
    assert.deepEqual([...ORDER_ACTIONS], ["join", "review", "consultant", "nextSession"]);
    assert.deepEqual([...CONSULTANT_ACTIONS], ["cjoin", "cchat"]);
  });

  test("the consultant's change cards change his own settings only, never an order or a session", () => {
    assert.deepEqual(Object.values(AiAgentChangeKind).sort(), [
      "COUPON_CREATE",
      "COUPON_DELETE",
      "DATE_TIMINGS",
      "DISCOUNT_MEMBERSHIP",
      "PRICES",
      "WEEKDAY_TIMINGS",
    ]);
  });

  test("the agent's code never writes an order, a meeting, a payment, a reschedule or a wallet", () => {
    const write = /\b(?:prisma|tx|db)\s*\.\s*(?:order|meeting|payment|reschedule|reconciliation|wallet)\s*\.\s*(?:create|createMany|update|updateMany|upsert|delete|deleteMany)\b/;
    assert.ok(FILES.length > 40, "the agent's files were found");
    for (const file of FILES) assert.ok(!write.test(readFileSync(file, "utf8")), file);
  });

  test("it never reaches the status, refund or reschedule functions; from the payment handlers only Pay", () => {
    for (const file of FILES) {
      const source = readFileSync(file, "utf8");
      assert.ok(!/\b(?:updateOrderStatus|onPaymentRefund|onPaymentSuccess|onPaymentHold)\b/.test(source), file);
      for (const [, path] of source.matchAll(/from\s+"([^"]+)"/g))
        assert.ok(!/refund|reschedul|cancel/i.test(path), `${file}: ${path}`);
      for (const [, names] of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*"@\/handlers\/admin\/order\/payment"/g))
        assert.deepEqual(names.split(",").map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean), ["Pay"], file);
    }
  });

  test("getSupport only shows the card, and is meant for these requests", async () => {
    const tools = createAgentTools();
    assert.ok(getSupportInput.shape.reason.options.includes("refund"));
    assert.ok(/refunds, cancelling, rescheduling or postponing/.test(tools.getSupport.description));
    const output = await tools.getSupport.execute({ reason: "refund" }, { toolCallId: "t1", messages: [] });
    assert.deepEqual(Object.keys(output).sort(), ["label", "reason", "url"]);
    // every mode has it
    for (const mode of Object.keys(AGENT_MODE_TOOLS)) assert.ok(AGENT_MODE_TOOLS[mode].includes("getSupport"), mode);
  });

  test("every mode's prompt sends refunds, cancelling and rescheduling to customer service", () => {
    const rule = "Call getSupport directly, in the same reply, for: informing a consultant or passing a message, a complaint, cancelling, rescheduling or postponing, a refund";
    for (const mode of Object.keys(AGENT_MODE_TOOLS)) assert.ok(buildInstructions(mode).includes(rule), mode);
    for (const mode of ["guest", "client"])
      assert.ok(buildInstructions(mode).includes("Reschedule or postpone (تأجيل), cancel, refund, or a complaint about a session: customer service only (getSupport"), mode);
    assert.ok(buildInstructions("consultant").includes("Moving, cancelling or refunding a client's session, payouts, and the account's status or approval: one line and getSupport"));
  });
});
