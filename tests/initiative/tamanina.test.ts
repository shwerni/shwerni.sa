/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the one-day initiative «طمأنينة» (temporary): the window, the slots, and the real booking action
// (actions/tamanina.ts → data/initiative/tamanina.ts → lib/notifications/tamanina.ts) on an
// in-memory database. the PAID path, whatsapp and telegram are recorders: no real order, no message
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the world (reset before each test)
// ---------------------------------------------------------------------------------------------
type OrderRow = {
  oid: number;
  cid: number;
  phone: string;
  info: string[];
  payment: string;
  createdAt: Date;
  meeting: { mid: string; date: string; time: string; duration: string };
  data?: any;
};

const world = {
  now: new Date("2026-12-30T16:00:00+03:00"),
  orders: [] as OrderRow[],
  free: [] as { cid: number; date: string; time: string; duration: string }[],
  paidCalls: [] as { oid: number; options: any }[],
  whatsapp: [] as { to: string; template: string; text: unknown[]; quickReply: string[]; language: string }[],
  telegram: 0,
  paid: "paid" as "paid" | "failed" | "claimed-then-failed" | "throws",
};

const reset = () => {
  world.paid = "paid";
  world.now = new Date("2026-12-30T16:00:00+03:00");
  world.orders = [];
  world.free = [];
  world.paidCalls = [];
  world.whatsapp = [];
  world.telegram = 0;
};

// an order that holds its slot, read from the where the code builds (PAID, or unpaid after `gt`)
const active = (o: OrderRow, or: any[]) =>
  or.some((rule) =>
    rule.payment?.payment === o.payment ||
    (rule.payment?.payment?.in?.includes(o.payment) && o.createdAt > rule.created_at.gt),
  );

const paidOrder = (cid: number, time: string, duration: string, phone = "966511111111"): OrderRow => ({
  oid: 100 + world.orders.length,
  cid,
  phone,
  info: [],
  payment: "PAID",
  createdAt: new Date(),
  meeting: { mid: `m${world.orders.length}`, date: "2026-12-30", time, duration },
});

// ---------------------------------------------------------------------------------------------
// stand-ins
// ---------------------------------------------------------------------------------------------
// the initiative's advisory lock: one transaction at a time, as pg_advisory_xact_lock does
let lockTail: Promise<void> = Promise.resolve();

const store = {
  meeting: {
    findMany: async ({ where }: any) =>
      world.orders
        .filter(
          (o) =>
            o.meeting.date === where.date &&
            o.cid === where.orders.consultantId &&
            active(o, where.orders.OR),
        )
        .map((o) => ({ time: o.meeting.time, duration: o.meeting.duration })),
  },
  freeSession: {
    findMany: async ({ where }: any) =>
      world.free.filter((f) => f.cid === where.consultantId && f.date === where.date),
  },
  order: {
    count: async ({ where }: any) =>
      world.orders.filter(
        (o) => o.phone === where.phone && o.info.includes(where.info.has) && active(o, where.OR),
      ).length,
    create: async ({ data }: any) => {
      // a little wait, so a concurrent confirm would interleave without the lock
      await new Promise((r) => setTimeout(r, 5));
      const row: OrderRow = {
        oid: 500 + world.orders.length,
        cid: data.consultantId,
        phone: data.phone,
        info: data.info,
        payment: data.payment.create.payment,
        createdAt: new Date(),
        meeting: { mid: `t${world.orders.length}`, ...data.meeting.create },
        data,
      };
      world.orders.push(row);
      return { oid: row.oid, meeting: [{ ...row.meeting, session: 1 }] };
    },
    findUnique: async ({ where }: any) => {
      const o = world.orders.find((x) => x.oid === where.oid)!;
      return {
        oid: o.oid,
        name: o.data.name,
        phone: o.phone,
        payment: { total: 0 },
        meeting: [{ ...o.meeting, session: 1, participants: [] }],
        consultant: { userId: null, name: "مستشار", phone: "966522222222" },
      };
    },
  },
};

const db: any = {
  ...store,
  payment: {
    findUnique: async ({ where }: any) => {
      const o = world.orders.find((x) => x.oid === where.orderId);
      return o ? { payment: o.payment } : null;
    },
  },
  consultant: {
    findFirst: async ({ where }: any) => ({ name: `consultant-${where.cid}` }),
    findMany: async () => [],
  },
  $transaction: async (fn: (tx: any) => unknown) => {
    let release!: () => void;
    let locked = false;
    const tx = {
      ...store,
      $executeRaw: async () => {
        if (locked) return;
        locked = true;
        const before = lockTail;
        lockTail = new Promise<void>((r) => (release = r));
        await before;
      },
    };
    try {
      return await fn(tx);
    } finally {
      if (locked) release();
    }
  },
};

stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/lib/initiative/tamanina-clock", { tamaninaNow: async () => world.now });
stubModule("@/lib/bot-protection", { checkHuman: async () => true });
stubModule("@/lib/rate-limit", { getClientIp: async () => "127.0.0.1", rateLimit: async () => true });
stubModule("@/lib/auth/server", { userServer: async () => null, roleServer: async () => null });
stubModule("next/navigation", { unstable_rethrow: () => undefined, redirect: () => undefined });
stubModule("@/data/booking/lock", { lockConsultantBookings: async () => undefined });
stubModule("@/data/meeting-log", { logBookedMeeting: async () => undefined });
stubModule("@/data/order/reserveation", {
  // "paid"; "failed": nothing claimed; "claimed-then-failed": PAID written, a later step failed;
  // "throws": the call itself rejects
  orderStatusPaid: async (key: { oid: number }, options: any) => {
    world.paidCalls.push({ oid: key.oid, options });
    const o = world.orders.find((x) => x.oid === key.oid)!;
    if (world.paid === "throws") throw new Error("timeout");
    if (world.paid === "failed") return "failed";
    o.payment = "PAID";
    return world.paid === "claimed-then-failed" ? "failed" : "paid";
  },
  cancelOrderByOid: async (oid: number) => {
    world.orders.find((x) => x.oid === oid)!.payment = "CANCELED";
    return true;
  },
});
stubModule("@/lib/api/whatsapp", {
  sendWhatsappTemplate: async (to: string, template: string, params: any, language = "ar") => {
    world.whatsapp.push({ to, template, text: params.text, quickReply: params.quick_reply, language });
    return { ok: true };
  },
});
stubModule("@/lib/api/telegram/telegram", {
  newOrdertelegram: async () => {
    world.telegram++;
  },
  telegramAdmin: async () => undefined,
});

const {
  TAMANINA,
  isInitiativeOpen,
  getInitiativeSlots,
  sessionsOverlap,
  slotLabel,
  devOffsetFromNow,
  devOffsetFromCookie,
  isInitiativeVisible,
  tamaninaPageState,
  tamaninaView,
} = require("@/constants/initiative/tamanina");
const { bookTamanina, getTamaninaSlots } = require("@/actions/tamanina");

const riyadh = (hhmmss: string) => new Date(`2026-12-30T${hhmmss}+03:00`);
const book = (over: Partial<{ cid: number; time: string; name: string; phone: string }> = {}) =>
  bookTamanina({ cid: 383, time: "16:30", name: "سارة", phone: "+966500000001", ...over });

beforeEach(reset);

// ---------------------------------------------------------------------------------------------
// the window and the slots (pure: the home section, the page and the action all use them)
// ---------------------------------------------------------------------------------------------
describe("window", () => {
  test("closed at 15:59:59, open at 16:00:00, closed at 22:00:00 riyadh", () => {
    assert.equal(isInitiativeOpen(riyadh("11:59:59")), false);
    assert.equal(isInitiativeOpen(riyadh("12:00:00")), false);
    assert.equal(isInitiativeOpen(riyadh("15:59:59")), false);
    assert.equal(isInitiativeOpen(riyadh("16:00:00")), true);
    assert.equal(isInitiativeOpen(riyadh("21:59:59")), true);
    assert.equal(isInitiativeOpen(riyadh("22:00:00")), false);
  });

  test("absolute instants: the same moment written in utc gives the same answer", () => {
    assert.equal(isInitiativeOpen(new Date("2026-12-30T12:59:59Z")), false);
    assert.equal(isInitiativeOpen(new Date("2026-12-30T13:00:00Z")), true);
    assert.equal(isInitiativeOpen(new Date("2026-12-30T19:00:00Z")), false);
  });

  test("slots every 30 minutes from 16:30 to 21:30 (16:00 never bookable: hidden), the last ending at 22:00", () => {
    const slots = getInitiativeSlots();
    assert.deepEqual(
      slots.map((s: any) => s.time),
      ["16:30", "17:00", "17:30", "18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30"],
    );
    assert.equal(slots.length, 11);
    assert.equal(slots.at(-1).startsAt.getTime() + 30 * 60_000, TAMANINA.closesAt.getTime());
  });

  test("overlap: a 60-minute order at 15:30 overlaps 16:00, one at 15:00 doesn't", () => {
    assert.equal(sessionsOverlap(riyadh("16:00:00"), 30, riyadh("15:30:00"), 60), true);
    assert.equal(sessionsOverlap(riyadh("16:00:00"), 30, riyadh("15:00:00"), 60), false);
  });

  test("12-hour labels with م", () => {
    assert.equal(slotLabel("16:00"), "4:00 م");
    assert.equal(slotLabel("21:30"), "9:30 م");
  });

  test("the preview clock is off outside development (tests run as production would)", () => {
    const previous = process.env.NODE_ENV;
    (process.env as any).NODE_ENV = "production";
    try {
      assert.equal(devOffsetFromNow("2026-12-30T16:00:00+03:00", Date.now()), 0);
      assert.equal(devOffsetFromCookie("3600000"), 0);
    } finally {
      (process.env as any).NODE_ENV = previous;
    }
  });
});

// ---------------------------------------------------------------------------------------------
// the page's four states and the home section (pure: what the browser shows on its clock)
// ---------------------------------------------------------------------------------------------
describe("page states", () => {
  // both consultants with these slots free (every other slot taken)
  const withFree = (...free: string[]) =>
    TAMANINA.consultants.map((c: any) => ({
      cid: c.cid,
      slots: getInitiativeSlots().map((s: any) => ({ time: s.time, available: free.includes(s.time) })),
    }));

  test("the home section shows from visibleFrom until the close (excluded)", () => {
    assert.equal(isInitiativeVisible(new Date(TAMANINA.visibleFrom.getTime() - 1)), false);
    assert.equal(isInitiativeVisible(TAMANINA.visibleFrom), true);
    assert.equal(isInitiativeVisible(riyadh("15:00:00")), true);
    assert.equal(isInitiativeVisible(riyadh("21:59:59")), true);
    assert.equal(isInitiativeVisible(riyadh("22:00:00")), false);
    assert.ok(TAMANINA.visibleFrom < TAMANINA.opensAt);
  });

  test("1. before 16:00: soon (the slots don't matter)", () => {
    assert.equal(tamaninaPageState(riyadh("15:00:00"), withFree("16:30")), "soon");
    assert.equal(tamaninaPageState(riyadh("15:59:59"), []), "soon");
  });

  test("2. 16:00 to 22:00 with a free time ahead: open", () => {
    assert.equal(tamaninaPageState(riyadh("16:00:00"), withFree("16:30")), "open");
    assert.equal(tamaninaPageState(riyadh("16:10:00"), withFree("21:30")), "open");
    assert.equal(tamaninaPageState(riyadh("21:25:00"), withFree("21:30")), "open");
  });

  test("3. no free time ahead for both consultants: full (taken, or only past ones left)", () => {
    assert.equal(tamaninaPageState(riyadh("16:10:00"), withFree()), "full");
    // 21:30 is free but under the 5-minute lead
    assert.equal(tamaninaPageState(riyadh("21:25:01"), withFree("21:30")), "full");
    // one consultant with a free time keeps the page open
    const one = withFree();
    one[1].slots[3].available = true;
    assert.equal(tamaninaPageState(riyadh("16:10:00"), one), "open");
  });

  test("4. from 22:00: ended (the slots don't matter)", () => {
    assert.equal(tamaninaPageState(riyadh("22:00:00"), withFree("21:30")), "ended");
    assert.equal(tamaninaPageState(riyadh("22:05:00"), []), "ended");
  });

  test("a booking just made shows its success in every state", () => {
    for (const state of ["soon", "open", "full", "ended"]) {
      assert.equal(tamaninaView(state, true), "success");
      assert.equal(tamaninaView(state, false), state);
    }
  });

  test("the last slot booked: the page is full, the visitor who booked it keeps the success", async () => {
    world.now = riyadh("16:00:00");
    // every slot taken except سلطان المرشدي at 21:30
    for (const c of TAMANINA.consultants)
      for (const s of getInitiativeSlots())
        if (!(c.cid === 383 && s.time === "21:30"))
          world.orders.push(paidOrder(c.cid, s.time, "30", `96651${String(world.orders.length).padStart(7, "0")}`));
    const before = await getTamaninaSlots({});
    assert.equal(tamaninaPageState(world.now, before.data), "open");

    assert.equal((await book({ time: "21:30" })).ok, true);

    const after = await getTamaninaSlots({});
    assert.equal(tamaninaPageState(world.now, after.data), "full");
    assert.equal(tamaninaView(tamaninaPageState(world.now, after.data), true), "success");
    // and still after 22:00
    assert.equal(tamaninaView(tamaninaPageState(riyadh("22:05:00"), after.data), true), "success");
  });
});

// ---------------------------------------------------------------------------------------------
// the action: the real gate
// ---------------------------------------------------------------------------------------------
describe("bookTamanina", () => {
  test("refuses at 15:59:59, accepts at 16:00:00, refuses at 22:00:00 (the page shows before 16:00, booking doesn't)", async () => {
    world.now = riyadh("12:00:00");
    assert.deepEqual(await book(), { ok: false, error: "closed" });
    world.now = riyadh("15:59:59");
    assert.deepEqual(await book(), { ok: false, error: "closed" });
    world.now = riyadh("22:00:00");
    assert.deepEqual(await book({ time: "21:30" }), { ok: false, error: "closed" });
    world.now = riyadh("16:00:00");
    assert.equal((await book()).ok, true);
  });

  test("the slots action is closed outside the window too", async () => {
    world.now = riyadh("15:59:59");
    assert.deepEqual(await getTamaninaSlots({}), { ok: false, error: "closed" });
    world.now = riyadh("22:00:00");
    assert.deepEqual(await getTamaninaSlots({}), { ok: false, error: "closed" });
    world.now = riyadh("16:00:00");
    assert.equal((await getTamaninaSlots({})).ok, true);
  });

  test("at opening: 11 slots per consultant, all available (the remaining count)", async () => {
    world.now = riyadh("16:00:00");
    const result = await getTamaninaSlots({});
    assert.equal(result.ok, true);
    for (const c of result.data) {
      assert.equal(c.slots.length, 11);
      assert.equal(c.slots.filter((s: any) => s.available).length, 11);
      assert.equal(c.slots[0].time, "16:30");
      assert.ok(!c.slots.some((s: any) => s.time === "16:00"));
    }
    // one booked: that consultant has 10 left, the other 11
    assert.equal((await book({ time: "17:00" })).ok, true);
    const after = await getTamaninaSlots({});
    const left = (cid: number) =>
      after.data.find((c: any) => c.cid === cid).slots.filter((s: any) => s.available).length;
    assert.equal(left(383), 10);
    assert.equal(left(270), 11);
  });

  test("another consultant is refused", async () => {
    assert.deepEqual(await book({ cid: 39 }), { ok: false, error: "invalid_consultant" });
    assert.equal(world.orders.length, 0);
  });

  test("a slot outside the list is refused (the hidden 16:00 too)", async () => {
    assert.deepEqual(await book({ time: "16:00" }), { ok: false, error: "invalid_slot" });
    assert.deepEqual(await book({ time: "16:15" }), { ok: false, error: "invalid_slot" });
    assert.deepEqual(await book({ time: "22:00" }), { ok: false, error: "invalid_slot" });
    assert.deepEqual(await book({ time: "15:30" }), { ok: false, error: "invalid_slot" });
  });

  test("a past slot (or under the 5-minute lead) is refused", async () => {
    world.now = riyadh("16:56:00");
    assert.deepEqual(await book({ time: "17:00" }), { ok: false, error: "past_slot" });
    assert.deepEqual(await book({ time: "16:30" }), { ok: false, error: "past_slot" });
    world.now = riyadh("16:55:00");
    assert.equal((await book({ time: "17:00" })).ok, true);
  });

  test("an invalid phone is refused (the account phone rule: saudi mobiles, or another country's)", async () => {
    assert.deepEqual(await book({ phone: "0612345678" }), { ok: false, error: "invalid_phone" });
    assert.deepEqual(await book({ phone: "966123456789" }), { ok: false, error: "invalid_phone" });
    assert.equal(world.orders.length, 0);
  });

  test("one free session per phone, across both consultants and phone formats", async () => {
    assert.equal((await book({ cid: 383, phone: "+966500000001" })).ok, true);
    assert.deepEqual(await book({ cid: 270, time: "18:00", phone: "0500000001" }), {
      ok: false,
      error: "phone_used",
    });
    assert.equal(world.orders.length, 1);
  });

  test("a slot overlapping any active order of the consultant is taken", async () => {
    world.orders.push(paidOrder(383, "16:00", "60")); // a paid 60-minute order: 16:00-17:00
    world.orders.push(paidOrder(383, "18:00", "45")); // 18:00-18:45: 18:00 and 18:30 taken
    world.free.push({ cid: 383, date: "2026-12-30", time: "20:00", duration: "30" });

    assert.deepEqual(await book({ time: "16:30" }), { ok: false, error: "slot_taken" });
    assert.deepEqual(await book({ time: "18:30", phone: "+966500000002" }), { ok: false, error: "slot_taken" });
    assert.deepEqual(await book({ time: "20:00", phone: "+966500000003" }), { ok: false, error: "slot_taken" });
    assert.equal((await book({ time: "17:00", phone: "+966500000004" })).ok, true);
    // the other consultant is free at 16:30
    assert.equal((await book({ cid: 270, time: "16:30", phone: "+966500000005" })).ok, true);
  });

  test("an unpaid order on hold takes the slot; an expired one doesn't", async () => {
    world.orders.push({ ...paidOrder(383, "16:30", "30"), payment: "NEW" });
    world.orders.push({
      ...paidOrder(383, "17:00", "30"),
      payment: "NEW",
      createdAt: new Date(Date.now() - 16 * 60_000),
    });
    assert.deepEqual(await book({ time: "16:30" }), { ok: false, error: "slot_taken" });
    assert.equal((await book({ time: "17:00" })).ok, true);
  });

  test("two simultaneous confirms on one slot create one order", async () => {
    const [a, b] = await Promise.all([
      book({ phone: "+966500000011" }),
      book({ phone: "+966500000012" }),
    ]);
    const results = [a, b];
    assert.equal(results.filter((r: any) => r.ok).length, 1);
    assert.deepEqual(results.find((r: any) => !r.ok), { ok: false, error: "slot_taken" });
    assert.equal(world.orders.filter((o) => o.meeting.time === "16:30").length, 1);
  });

  test("two simultaneous confirms from one phone create one order", async () => {
    const results = await Promise.all([
      book({ cid: 383, time: "16:30" }),
      book({ cid: 270, time: "17:00" }),
    ]);
    assert.equal(results.filter((r: any) => r.ok).length, 1);
    assert.deepEqual(results.find((r: any) => !r.ok), { ok: false, error: "phone_used" });
    assert.equal(world.orders.length, 1);
  });

  for (const failure of ["failed", "throws"] as const) {
    test(`a confirm that ${failure === "failed" ? "fails" : "throws (timeout)"}: canceled, no success, slot and phone free, a retry books once`, async () => {
      world.paid = failure;
      assert.deepEqual(await book(), { ok: false, error: "server_error" });
      assert.equal(world.orders[0].payment, "CANCELED");
      assert.equal(world.whatsapp.length, 0);
      assert.equal(world.telegram, 0);

      // the retry: the same phone and slot are free again, one new order, one set of messages
      world.paid = "paid";
      assert.equal((await book()).ok, true);
      assert.equal(world.orders.filter((o) => o.payment === "PAID").length, 1);
      assert.equal(world.whatsapp.length, 2);

      // and a third try is the same phone: refused, nothing sent again
      assert.deepEqual(await book({ time: "18:00" }), { ok: false, error: "phone_used" });
      assert.equal(world.whatsapp.length, 2);
    });
  }

  test("a confirm that reports a failure after PAID was written: the booking stands, sent once", async () => {
    world.paid = "claimed-then-failed";
    assert.equal((await book()).ok, true);
    assert.equal(world.orders[0].payment, "PAID");
    assert.equal(world.whatsapp.length, 2);
  });

  test("the free order: price 0, 30 minutes, marked, no daftra, own messages without an amount", async () => {
    const result = await book({ time: "19:30" });
    assert.deepEqual(result, { ok: true, data: { oid: 500, cid: 383, time: "19:30" } });

    const order = world.orders[0];
    assert.equal(order.phone, "966500000001");
    assert.deepEqual(order.data.payment.create, {
      total: 0,
      originalTotal: 0,
      commission: 0,
      tax: 0,
      payment: "NEW",
    });
    assert.equal(order.data.meeting.create.duration, "30");
    assert.equal(order.data.meeting.create.date, "2026-12-30");
    assert.equal(order.data.daftraSkip, true);
    assert.equal(order.data.daftraSkipByName, "مبادرة طمأنينة (جلسة مجانية)");
    assert.ok(order.info.includes("initiative:tamanina"));
    assert.equal(order.data.author, "temp");

    // the shared PAID path, without daftra and without its new-order messages
    assert.deepEqual(world.paidCalls, [{ oid: 500, options: { daftra: false, notifications: false } }]);
    assert.equal(order.payment, "PAID");

    // program_session_confirm to the consultant and to the client; never order_new_owner or
    // order_new_client (normal orders keep those: notificationNewOrder, untouched)
    assert.deepEqual(
      world.whatsapp.map((w) => [w.to, w.template, w.language]),
      [
        ["966522222222", "program_session_confirm", "en_us"],
        ["966500000001", "program_session_confirm", "en_us"],
      ],
    );
    const label = "الجلسة يوم الأربعاء الموافق 2026-12-30 الساعة 07:30 مساءً";
    // consultant: his name, the service, the client's name, the order, 1 of 1, the date line
    assert.deepEqual(world.whatsapp[0].text, [
      "مستشار",
      "جلسة مجانية - مبادرة طمأنينة (30 دقيقة)",
      "سارة",
      500,
      1,
      1,
      label,
    ]);
    // client: their name, the session, the consultant, the order, 1 of 1, the date line
    assert.deepEqual(world.whatsapp[1].text, ["سارة", "جلسة مبادرة طمأنينة", "مستشار", 500, 1, 1, label]);
    // both buttons: meeting-url of this meeting (getMeetingUrl gives each sender their own link)
    assert.deepEqual(world.whatsapp[0].quickReply, ["meeting-url:t0"]);
    assert.deepEqual(world.whatsapp[1].quickReply, ["meeting-url:t0"]);
    for (const w of world.whatsapp) assert.ok(!w.text.some((v) => v === 0 || v === "0" || v === "0.00"));
    assert.equal(world.telegram, 1);
  });
});
