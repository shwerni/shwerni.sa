/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// a gift order's cost and payment method on the client pages (meeting, reschedule, next session):
// only its payer, logged in. the real orderPaymentForViewer; the data and the session are recorders
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const world = {
  order: null as any,
  user: null as any,
  phones: {} as Record<string, string | null>,
  shownReads: 0,
};

const SHOWN = { total: 200, tax: 15, method: "visaMoyasar" };

stubModule("@/data/order/payment-view", {
  getOrderPaymentAudience: async () => world.order,
  getOrderPaymentShown: async () => {
    world.shownReads++;
    return SHOWN;
  },
  getAccountPhone: async (id: string) => world.phones[id] ?? null,
});
stubModule("@/lib/auth/server", { userServer: async () => world.user });

const { orderPaymentForViewer } = require("@/handlers/clients/payment-view");

beforeEach(() => {
  world.order = null;
  world.user = null;
  world.phones = { payer: "966522222222", other: "966533333333" };
  world.shownReads = 0;
});

const gift = (over: Record<string, unknown> = {}) => ({
  gift: true,
  author: "payer",
  guest: { phone: "966522222222" },
  ...over,
});

describe("ordinary orders: as before", () => {
  test("anyone, logged in or not, sees the cost and method", async () => {
    world.order = { gift: false, author: "someone", guest: null };
    assert.deepEqual(await orderPaymentForViewer(1), SHOWN);
  });
});

describe("gift orders: only the payer, logged in", () => {
  test("a link-only visitor (the beneficiary) sees nothing, and nothing is read", async () => {
    world.order = gift();
    assert.equal(await orderPaymentForViewer(1), null);
    assert.equal(world.shownReads, 0, "the cost and method are never loaded");
  });

  test("the author, logged in, sees them", async () => {
    world.order = gift();
    world.user = { id: "payer" };
    assert.deepEqual(await orderPaymentForViewer(1), SHOWN);
  });

  test("a guest booking ('temp'): the account with the Guest row's phone sees them", async () => {
    world.order = gift({ author: "temp" });
    world.user = { id: "payer" };
    assert.deepEqual(await orderPaymentForViewer(1), SHOWN);
  });

  test("another account (the beneficiary's, the consultant's) sees nothing", async () => {
    world.order = gift();
    world.user = { id: "other" };
    assert.equal(await orderPaymentForViewer(1), null);
    assert.equal(world.shownReads, 0);
  });

  test("'temp' never matches a session id", async () => {
    world.order = gift({ author: "temp", guest: null });
    world.user = { id: "temp" };
    assert.equal(await orderPaymentForViewer(1), null);
  });

  test("a missing order shows nothing", async () => {
    assert.equal(await orderPaymentForViewer(1), null);
  });
});
