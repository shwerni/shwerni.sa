/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the /sessions page's state for a link (utils/next-session.ts): which message or the pick form
import { describe, test } from "node:test";
import assert from "node:assert/strict";

const { sessionPageState } = require("@/utils/next-session");

// a paid 5-session package with these sessions booked
const order = (booked: number[], over: any = {}) => ({
  session: "MULTIPLE",
  sessionCount: 5,
  payment: { payment: "PAID" },
  meeting: booked.map((session) => ({ session, date: "2026-12-30", time: "21:00" })),
  ...over,
});

describe("sessionPageState", () => {
  test("the next session: the pick form, with the sessions left (this one included)", () => {
    assert.deepEqual(sessionPageState(order([1]), "2"), { kind: "pick", session: 2, remaining: 4 });
  });

  test("no session number in the link: the next session", () => {
    assert.deepEqual(sessionPageState(order([1, 2]), undefined), { kind: "pick", session: 3, remaining: 3 });
    assert.deepEqual(sessionPageState(order([1, 2]), "abc"), { kind: "pick", session: 3, remaining: 3 });
  });

  test("already booked: its meeting, and the next one when it can be booked", () => {
    const state = sessionPageState(order([1, 2]), "2");
    assert.equal(state.kind, "booked");
    assert.equal(state.meeting.session, 2);
    assert.equal(state.next, 3);
  });

  test("already booked, nothing left: no next", () => {
    const state = sessionPageState(order([1, 2], { sessionCount: 2 }), "2");
    assert.equal(state.kind, "booked");
    assert.equal(state.next, null);
  });

  test("every session booked, a later number: complete", () => {
    assert.deepEqual(sessionPageState(order([1, 2], { sessionCount: 2 }), "3"), { kind: "complete", sessionCount: 2 });
  });

  test("a skipped number: the next session to book", () => {
    assert.deepEqual(sessionPageState(order([1]), "4"), { kind: "skipped", session: 4, next: 2 });
    assert.deepEqual(sessionPageState(order([1]), "9"), { kind: "skipped", session: 9, next: 2 });
  });

  test("no order, unpaid, refunded or a single session: invalid", () => {
    assert.deepEqual(sessionPageState(null, "2"), { kind: "invalid" });
    for (const payment of ["NEW", "REFUND", "CANCELED"])
      assert.deepEqual(sessionPageState(order([1], { payment: { payment } }), "2"), { kind: "invalid" }, payment);
    assert.deepEqual(sessionPageState(order([1], { session: "ONCE" }), "2"), { kind: "invalid" });
  });
});
