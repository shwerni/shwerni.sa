/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// moyasar checkout: the invoice expires when the order's unpaid hold ends (UNPAID_HOLD_MINUTES
// after the checkout, which every caller creates right after its order); the rest of the body is
// unchanged
import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const pids: [number, string][] = [];
stubModule("@/data/gatewaies/moyasar", { updateMoyasarPid: async (oid: number, pid: string) => pids.push([oid, pid]) });

const { createMoyasarCheckout, moyasarExpiry } = require("@/lib/api/gatewaies/moyasar");
const { UNPAID_HOLD_MINUTES } = require("@/constants/booking");

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  pids.length = 0;
});

describe("moyasar checkout expiry", () => {
  test("expired_at is the hold's end, as an iso utc time", () => {
    const now = Date.parse("2026-12-29T10:00:00.000Z");
    assert.equal(UNPAID_HOLD_MINUTES, 15);
    assert.equal(moyasarExpiry(now), "2026-12-29T10:15:00.000Z");
  });

  test("the invoice is created with it, and the rest of the body as before", async () => {
    let sent: URLSearchParams | null = null;
    globalThis.fetch = (async (_url: string, init: any) => {
      sent = init.body;
      return { ok: true, json: async () => ({ id: "inv_1", url: "https://checkout.moyasar.com/inv_1" }) };
    }) as any;

    const before = Date.now();
    const url = await createMoyasarCheckout(123, 230);
    const after = Date.now();

    assert.equal(url, "https://checkout.moyasar.com/inv_1");
    assert.deepEqual(pids, [[123, "inv_1"]]);
    const body = sent as unknown as URLSearchParams;
    const expiry = Date.parse(body.get("expired_at")!);
    assert.ok(expiry >= before + 15 * 60_000 && expiry <= after + 15 * 60_000);
    assert.equal(body.get("amount"), "23000");
    assert.equal(body.get("currency"), "SAR");
    assert.equal(body.get("description"), "shwerni - order #123");
    assert.deepEqual([...body.keys()].sort(), ["amount", "back_url", "callback_url", "currency", "description", "expired_at", "success_url"]);
  });
});
