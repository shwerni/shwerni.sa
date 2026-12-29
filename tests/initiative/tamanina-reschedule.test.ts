/* eslint-disable @typescript-eslint/no-require-imports */
// the initiative «طمأنينة» (temporary): the client's reschedule link never moves a free session
// (customer service does); the consultant's login and every other order are unchanged. the real
// rescheduleViaLink; the access, the database reads and the write are stand-ins
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const world = {
  side: "client" as "client" | "consultant",
  info: [] as string[],
  writes: 0,
};

stubModule("@/lib/bot-protection", { checkHuman: async () => true });
stubModule("@/lib/auth/server", { userServer: async () => ({ id: "u1", name: "c", role: "OWNER" }) });
stubModule("@/handlers/meetings/meeting-access", {
  meetingViewer: async () =>
    world.side === "client" ? { side: "client", participant: "tok" } : { side: "consultant" },
});
stubModule("@/data/reschedule", {
  // a past session (its start passed), PAID
  getMeetingGate: async () => ({
    date: "2020-01-01",
    time: "16:00",
    done: false,
    orders: { phone: "966500000001", info: world.info, payment: { payment: "PAID" } },
  }),
  rescheduleMeetingLocked: async () => {
    world.writes++;
    return { ok: true };
  },
  afterReschedule: async () => undefined,
  meetingDone: async () => undefined,
});
stubModule("@/data/meetings", { isMeetingNeedsReschedule: async () => null });
stubModule("@/data/rooms", { ensureMeetingParticipant: async () => "tok" });

const { rescheduleViaLink } = require("@/handlers/meetings/reschedule");

const move = () => rescheduleViaLink("mid1", "tok", "2027-01-05", "18:00", "CLIENT_NO_SHOW");

beforeEach(() => {
  world.side = "client";
  world.info = [];
  world.writes = 0;
});

describe("reschedule link", () => {
  test("a free initiative session: the client is sent to customer service, nothing moves", async () => {
    world.info = ["#1's info", "initiative:tamanina"];
    const result = await move();
    assert.equal(result.ok, false);
    assert.equal(result.code, "support_only");
    assert.match(result.message, /خدمة العملاء/);
    assert.equal(world.writes, 0);
  });

  test("the same session from the consultant's login: unchanged", async () => {
    world.info = ["initiative:tamanina"];
    world.side = "consultant";
    assert.deepEqual(await move(), { ok: true });
    assert.equal(world.writes, 1);
  });

  test("a normal order from the client's link: unchanged", async () => {
    assert.deepEqual(await move(), { ok: true });
    assert.equal(world.writes, 1);
  });
});
