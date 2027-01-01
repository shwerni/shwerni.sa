/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the session notices around a booking's life: the reschedule (its reminders made again, both
// sides told). the real notifiers, sendNotification, push settings and reschedule data; the
// database, expo, whatsapp and the booking's slot rules are fakes
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const world = {
  // notification rows
  rows: [] as any[],
  settings: new Map<string, any>(),
  // users with an app push token; stale: their tokens weren't seen in the last 30 days
  apps: new Set<string>(),
  stale: new Set<string>(),
  tokensFail: false,
  pushes: [] as any[],
  whatsapps: [] as { phone: string; template: string }[],
  // the meeting the reschedule reads and writes, with its order
  meeting: null as any,
  meetingUpdates: [] as any[],
  failDelete: false,
  logs: [] as string[],
};

// a field filter like prisma's, for the fields these queries use
const matches = (row: any, where: any): boolean =>
  Object.entries(where ?? {}).every(([key, cond]: [string, any]) => {
    if (key === "OR") return cond.some((c: any) => matches(row, c));
    if (cond === null) return row[key] === null || row[key] === undefined;
    if (cond instanceof Date || typeof cond !== "object") return row[key] === cond;
    if ("in" in cond) return cond.in.includes(row[key]);
    if ("not" in cond) return row[key] !== cond.not;
    const value = row[key] as Date;
    if (cond.gte && !(value >= cond.gte)) return false;
    return true;
  });

const db: any = {
  // the receiver's account
  user: { findUnique: async ({ where }: any) => ({ id: where.id }) },
  notification: {
    create: async ({ data }: any) => {
      const row = { id: `n${world.rows.length + 1}`, ...data };
      world.rows.push(row);
      return row;
    },
    deleteMany: async ({ where }: any) => {
      if (world.failDelete) throw new Error("database unavailable");
      const before = world.rows.length;
      world.rows = world.rows.filter((row) => !matches(row, where));
      return { count: before - world.rows.length };
    },
  },
  notificationSetting: {
    findMany: async ({ where }: any) =>
      where.userId.in.filter((id: string) => world.settings.has(id)).map((id: string) => world.settings.get(id)),
  },
  pushToken: {
    findMany: async ({ where }: any) => {
      const ids: string[] = typeof where.userId === "string" ? [where.userId] : where.userId.in;
      // the active-app check (a lastSeenAt window)
      if (where.lastSeenAt) {
        if (world.tokensFail) throw new Error("database unavailable");
        assert.ok(Date.now() - where.lastSeenAt.gte.getTime() >= 30 * 86_400_000 - 1_000);
        ids.splice(0, ids.length, ...ids.filter((id) => !world.stale.has(id)));
      }
      return ids.filter((id) => world.apps.has(id)).map((userId) => ({ userId, token: `token-${userId}` }));
    },
  },
  meeting: {
    findUnique: async () => structuredClone(world.meeting),
    update: async ({ where, data }: any) => {
      world.meetingUpdates.push({ where, data });
      Object.assign(world.meeting, data);
      return world.meeting;
    },
  },
  reschedule: {
    create: async () => ({}),
    count: async () => 0,
    findFirst: async () => null,
  },
  meetingLog: { findFirst: async () => null },
  $transaction: async (fn: any) => fn(db),
};

stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/lib/notifications/mobile/mobile-push", {
  sendPushNotifications: async (messages: any[]) => {
    world.pushes.push(...messages);
    return [];
  },
});
stubModule("@/lib/api/whatsapp", {
  sendWhatsappTemplate: async (phone: string, template: string) => {
    world.whatsapps.push({ phone, template });
    return { ok: true };
  },
});
stubModule("@/data/booking/lock", { lockConsultantBookings: async () => undefined });
stubModule("@/data/booking/slots", { isBookableSlot: async () => true });
stubModule("@/data/order/reserveation", { checkMeetingTimeConflict: async () => false });
stubModule("@/data/meeting-log", {
  writeMeetingLog: async () => undefined,
  changedFields: () => ({ before: {}, after: {} }),
});
stubModule("@/data/programs", { checkProgramNextSession: async () => undefined });
stubModule("@/handlers/clients/order", { reviewReminder: async () => undefined });
// the payment handlers' neighbours
stubModule("@/lib/api/telegram/telegram", {
  telegram: async () => undefined,
  telegramAdmin: async () => undefined,
  telegramRefund: async () => undefined,
  newOrdertelegram: async () => undefined,
});
stubModule("@/lib/api/gatewaies/tabby", { createTabbyCheckout: async () => null });
stubModule("@/lib/api/gatewaies/moyasar", { createMoyasarCheckout: async () => null });
stubModule("@/data/rooms", { createNewMeeting: async () => null });
stubModule("@/data/pleading", { linkPaidPleading: async () => null });
stubModule("@/lib/daftra/auto", { queueOrderInvoice: () => undefined });
stubModule("@/lib/api/realtime/consultant-busy", { scheduleConsultantBusy: () => undefined });
stubModule("@/lib/notifications/mobile/notify/instant", { scheduleInstantBooked: () => undefined });

const { rescheduleMeetingLocked, afterReschedule } = require("@/data/reschedule");
const { onPaymentRefund, onPaymentSuccess } = require("@/handlers/admin/order/payment");
const { finishPickedSession } = require("@/data/sessions");
const { meetingDateTime } = require("@/utils/date");

// riyadh wall-clock (utc+3, no dst) n minutes from now
const riyadh = (minutes: number) => {
  const iso = new Date(Date.now() + minutes * 60_000 + 3 * 3_600_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
};

const row = (userId: string, over: Record<string, unknown> = {}) => ({
  userId, messages: true, reminders: true, reminderLead: 60, promotions: false, newBookings: true, ...over,
});
const allOff = { messages: false, reminders: false, newBookings: false, promotions: false };

// a paid meeting of order 41 (session 1), with its order as the reschedule's reads include it
const setMeeting = (over: Record<string, unknown> = {}, orders: Record<string, unknown> = {}) => {
  world.meeting = {
    mid: "mid-1", orderId: 41, session: 1, ...riyadh(-90), duration: "60", done: false, checked: true,
    ringedAt: new Date(), recalledAt: new Date(),
    ...over,
    orders: {
      oid: 41, author: "client-1", name: "عميل", phone: "966500000001", type: "SCHEDULED", origin: "APP",
      consultantId: 7, payment: { payment: "PAID" },
      consultant: { name: "مستشار", phone: "966500000002", userId: "owner-1" },
      ...orders,
    },
  };
};

// a reminder row already scheduled
const reminder = (over: Record<string, unknown> = {}) =>
  world.rows.push({
    id: `old-${world.rows.length + 1}`, userId: "client-1", type: "SESSION_REMINDER", targetId: "41",
    meetingId: "mid-1", sent: false, timeToSend: new Date(), ...over,
  });

// reschedules mid-1 to n minutes from now, as the link does (the write, then the notices)
const reschedule = async (minutes: number) => {
  const { date, time } = riyadh(minutes);
  const write = await rescheduleMeetingLocked("mid-1", date, time, "CLIENT");
  assert.equal(write.ok, true);
  await afterReschedule("mid-1", write, date, time);
  return meetingDateTime(date, time).getTime();
};

const remindersOf = (userId: string) =>
  world.rows.filter((n) => n.type === "SESSION_REMINDER" && n.userId === userId);

const originalError = console.error;
beforeEach(() => {
  world.rows = [];
  world.settings = new Map();
  world.apps = new Set(["client-1", "owner-1"]);
  world.stale = new Set();
  world.tokensFail = false;
  world.pushes = [];
  world.whatsapps = [];
  world.meetingUpdates = [];
  world.failDelete = false;
  world.logs = [];
  setMeeting();
  console.error = (...args: unknown[]) => world.logs.push(args.map(String).join(" "));
});
process.on("exit", () => {
  console.error = originalError;
});

describe("the reschedule", () => {
  test("the start ring and its recall are armed again for the new time", async () => {
    await reschedule(3 * 24 * 60);
    const update = world.meetingUpdates.find((u) => "date" in u.data);
    assert.equal(update.data.ringedAt, null);
    assert.equal(update.data.recalledAt, null);
    assert.equal(world.meeting.ringedAt, null);
  });

  test("the pending reminders are replaced by new ones for the new time, each side with its own lead", async () => {
    world.settings.set("client-1", row("client-1", { reminderLead: 15 }));
    reminder();
    reminder({ userId: "owner-1" });
    const start = await reschedule(3 * 24 * 60);

    assert.equal(world.rows.some((n) => String(n.id).startsWith("old-")), false);
    const minutesBefore = (userId: string) =>
      remindersOf(userId).map((n) => (start - n.timeToSend.getTime()) / 60_000);
    assert.deepEqual(minutesBefore("client-1"), [15, 5]);
    assert.deepEqual(minutesBefore("owner-1"), [60, 5]);
    assert.ok([...remindersOf("client-1"), ...remindersOf("owner-1")].every((n) => n.meetingId === "mid-1" && n.sent === false));
  });

  test("only this meeting's unsent reminders go: sent ones, other meetings', and other kinds stay", async () => {
    reminder({ id: "sent-1", sent: true });
    reminder({ id: "other-meeting", meetingId: "mid-2", targetId: "41" });
    reminder({ id: "legacy-1", meetingId: null });
    world.rows.push({ id: "confirm", userId: "client-1", type: "ORDER_CONFIRMED", targetId: "41", meetingId: null, sent: false });
    await reschedule(3 * 24 * 60);
    const ids = world.rows.map((n) => n.id);
    assert.ok(ids.includes("sent-1"));
    assert.ok(ids.includes("other-meeting"));
    assert.ok(ids.includes("confirm"));
    // an older row with no meeting id, of the order's first session
    assert.equal(ids.includes("legacy-1"), false);
  });

  test("an older row with no meeting id stays when a later package session moves", async () => {
    setMeeting({ session: 2 });
    reminder({ id: "legacy-1", meetingId: null });
    await reschedule(3 * 24 * 60);
    assert.ok(world.rows.some((n) => n.id === "legacy-1"));
  });

  test("both sides get the new time, pushed whatever their settings, opening the session", async () => {
    world.settings.set("client-1", row("client-1", allOff));
    world.settings.set("owner-1", row("owner-1", allOff));
    await reschedule(3 * 24 * 60);
    const notices = world.pushes.filter((p) => p.data.type === "SESSION_RESCHEDULED");
    assert.deepEqual(notices.map((p) => p.to).sort(), ["token-client-1", "token-owner-1"]);
    assert.ok(notices.every((p) => p.data.targetId === "mid-1"));
    assert.ok(notices.every((p) => p.body.startsWith("تم تغيير موعد جلستك إلى ")));
    assert.ok(notices.every((p) => !("channelId" in p)));
    // and the whatsapp confirmation, as before
    assert.deepEqual(world.whatsapps.map((w) => w.template), ["rescheduling_confirmed_v2", "rescheduling_confirmed_v2"]);
  });

  test("a website order: no app reminders, the push still goes to both", async () => {
    setMeeting({}, { origin: "WEB" });
    await reschedule(3 * 24 * 60);
    assert.equal(remindersOf("client-1").length + remindersOf("owner-1").length, 0);
    assert.equal(world.pushes.filter((p) => p.data.type === "SESSION_RESCHEDULED").length, 2);
  });

  test("a center consultant (no user): only the client is told", async () => {
    setMeeting({}, { consultant: { name: "مركز", phone: "966500000003", userId: null } });
    await reschedule(3 * 24 * 60);
    assert.deepEqual(world.pushes.filter((p) => p.data.type === "SESSION_RESCHEDULED").map((p) => p.to), ["token-client-1"]);
    assert.equal(remindersOf("client-1").length, 2);
  });

  test("the app notices failing never fail the committed reschedule", async () => {
    world.failDelete = true;
    await reschedule(3 * 24 * 60);
    assert.ok(world.logs.some((line) => line.includes("[reschedule] mid=mid-1 app notices failed")));
    assert.equal(world.meeting.ringedAt, null);
  });
});

describe("an app order's confirmation to a side without the app", () => {
  // a paid order as onPaymentSuccess gets it
  const paid = (over: Record<string, unknown> = {}) => ({
    oid: 41, author: "client-1", name: "عميل", phone: "966500000001", type: "SCHEDULED", origin: "APP",
    session: "SINGLE", scaleId: null, guest: null, gift: false, program: null, sessionCount: 1,
    consultant: { name: "مستشار", phone: "966500000002", userId: "owner-1" },
    meeting: [{ mid: "mid-1", ...riyadh(3 * 24 * 60), duration: "60", session: 1 }],
    payment: { total: 100 },
    ...over,
  });
  const whatsappTo = () => world.whatsapps.map((w) => [w.phone, w.template]);

  test("both sides with the app: pushes only, no whatsapp", async () => {
    await onPaymentSuccess(paid());
    assert.deepEqual(whatsappTo(), []);
    assert.ok(world.pushes.some((p) => p.data.type === "ORDER_CONFIRMED"));
    assert.ok(world.pushes.some((p) => p.data.type === "NEW_BOOKING"));
  });

  test("a consultant without the app: his new-order whatsapp; the client stays on the app", async () => {
    world.apps.delete("owner-1");
    await onPaymentSuccess(paid());
    assert.deepEqual(whatsappTo(), [["966500000002", "order_new_owner"]]);
  });

  test("a client whose tokens weren't seen in 30 days: the client's whatsapp", async () => {
    world.stale.add("client-1");
    await onPaymentSuccess(paid());
    assert.deepEqual(whatsappTo(), [["966500000001", "order_new_client"]]);
  });

  test("a center consultant (no user): the consultant's whatsapp", async () => {
    await onPaymentSuccess(paid({ consultant: { name: "مركز", phone: "966500000003", userId: null } }));
    assert.deepEqual(whatsappTo(), [["966500000003", "order_new_owner"]]);
  });

  test("an instant order and a package follow the same rule with their own templates", async () => {
    world.apps.clear();
    await onPaymentSuccess(paid({ type: "INSTANT" }));
    assert.deepEqual(whatsappTo(), [
      ["966500000002", "order_new_instant_owner"],
      ["966500000001", "order_new_instant_client"],
    ]);
    world.whatsapps = [];
    world.apps.add("client-1");
    await onPaymentSuccess(paid({ session: "MULTIPLE", sessionCount: 4 }));
    assert.deepEqual(whatsappTo(), [["966500000002", "program_owner_new"]]);
  });

  test("a failed token read counts as no app: both get the whatsapp", async () => {
    world.tokensFail = true;
    await onPaymentSuccess(paid());
    assert.deepEqual(whatsappTo(), [
      ["966500000002", "order_new_owner"],
      ["966500000001", "order_new_client"],
    ]);
  });

  test("a website order: unchanged, the whatsapp to both whatever the app", async () => {
    await onPaymentSuccess(paid({ origin: "WEB" }));
    assert.deepEqual(whatsappTo(), [
      ["966500000002", "order_new_owner"],
      ["966500000001", "order_new_client"],
    ]);
    assert.equal(world.pushes.length, 0);
  });
});

describe("a package's next session", () => {
  // the order as getOrderForNextSession reads it, and the picked meeting
  const pkg = (over: Record<string, unknown> = {}) => ({
    oid: 41, consultantId: 7, session: "MULTIPLE", sessionCount: 4, packageId: "pk-1", name: "عميل",
    phone: "966500000001", author: "client-1", type: "SCHEDULED", origin: "APP", program: null,
    payment: { payment: "PAID" }, consultant: { name: "مستشار", phone: "966500000002", userId: "owner-1" },
    meeting: [{ session: 1, duration: "45" }],
    ...over,
  });
  const picked = (minutes: number) => ({ mid: "mid-2", orderId: 41, session: 2, duration: "45", ...riyadh(minutes) });

  test("an app order: the confirmation pushes and the session's reminders, each side with its own lead", async () => {
    world.settings.set("owner-1", row("owner-1", { reminderLead: 1440 }));
    const meeting = picked(3 * 24 * 60);
    assert.equal(await finishPickedSession(pkg(), meeting), "mid-2");
    const start = meetingDateTime(meeting.date, meeting.time).getTime();

    assert.deepEqual(world.pushes.map((p) => [p.to, p.data.type]), [
      ["token-client-1", "ORDER_CONFIRMED"],
      ["token-owner-1", "NEW_BOOKING"],
    ]);
    const minutesBefore = (userId: string) =>
      remindersOf(userId).map((n) => [(start - n.timeToSend.getTime()) / 60_000, n.meetingId]);
    assert.deepEqual(minutesBefore("client-1"), [[60, "mid-2"], [5, "mid-2"]]);
    assert.deepEqual(minutesBefore("owner-1"), [[1440, "mid-2"], [5, "mid-2"]]);
    // the whatsapp confirmation stays, as before
    assert.deepEqual(world.whatsapps.map((w) => w.template), ["program_session_confirm", "program_session_confirm"]);
  });

  test("a website order: unchanged, the whatsapp only", async () => {
    await finishPickedSession(pkg({ origin: "WEB" }), picked(3 * 24 * 60));
    assert.equal(world.pushes.length, 0);
    assert.equal(world.rows.length, 0);
    assert.equal(world.whatsapps.length, 2);
  });

  test("the app notices failing never fail the pick", async () => {
    const create = db.notification.create;
    db.notification.create = async () => {
      throw new Error("database unavailable");
    };
    try {
      assert.equal(await finishPickedSession(pkg(), picked(3 * 24 * 60)), "mid-2");
      assert.ok(world.logs.some((line) => line.includes("[next-session] oid=41 app notices failed")));
    } finally {
      db.notification.create = create;
    }
  });
});

describe("the refund", () => {
  // a refunded order as orderStatusRefund reads it
  const refunded = (over: Record<string, unknown> = {}) => ({
    oid: 41, author: "client-1", name: "عميل", phone: "966500000001", type: "SCHEDULED", origin: "APP",
    consultant: { name: "مستشار", phone: "966500000002", userId: "owner-1" },
    meeting: [{ mid: "mid-1", ...riyadh(24 * 60), session: 1, participants: [] }],
    payment: { wallet: null },
    ...over,
  });
  const notice = (type: string) => world.pushes.filter((p) => p.data.type === type);

  test("the client: the amount came back; the consultant: the session is off. both whatever the settings", async () => {
    world.settings.set("client-1", row("client-1", allOff));
    world.settings.set("owner-1", row("owner-1", allOff));
    await onPaymentRefund(refunded(), 0);

    const client = notice("ORDER_REFUNDED");
    assert.deepEqual(client.map((p) => [p.to, p.title, p.data.targetId]), [["token-client-1", "تم استرداد مبلغ جلستك", "41"]]);
    const consultant = notice("SESSION_CANCELLED");
    assert.equal(consultant.length, 1);
    assert.equal(consultant[0].to, "token-owner-1");
    assert.ok(consultant[0].title.startsWith("أُلغيت جلسة"));
    assert.match(consultant[0].body, /عميل/);
    // the default channel: no channelId
    assert.ok([...client, ...consultant].every((p) => !("channelId" in p)));
    // both keep their bell row
    assert.deepEqual(world.rows.map((n) => n.type).sort(), ["ORDER_REFUNDED", "SESSION_CANCELLED"]);
  });

  test("an instant order: only the client (its ring is cancelled instead)", async () => {
    await onPaymentRefund(refunded({ type: "INSTANT" }), 0);
    assert.equal(notice("ORDER_REFUNDED").length, 1);
    assert.equal(notice("SESSION_CANCELLED").length, 0);
  });

  test("a center consultant (no user): only the client", async () => {
    await onPaymentRefund(refunded({ consultant: { name: "مركز", phone: "966500000003", userId: null } }), 0);
    assert.equal(notice("ORDER_REFUNDED").length, 1);
    assert.equal(notice("SESSION_CANCELLED").length, 0);
  });

  test("a failing notice never fails the refund", async () => {
    const create = db.notification.create;
    db.notification.create = async () => {
      throw new Error("database unavailable");
    };
    try {
      await assert.doesNotReject(onPaymentRefund(refunded(), 0));
      assert.ok(world.logs.some((line) => line.includes("[refund] oid=41 app notices failed")));
    } finally {
      db.notification.create = create;
    }
  });
});
