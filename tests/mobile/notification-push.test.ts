/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the senders and the app's notification settings: sendNotification, the campaign fan-out, the chat
// notice, the booking reminders, the instant ring and the cron dispatch, with the real push-settings
// rules. a user without a settings row gets the model's defaults (offers off). the database, expo,
// the voip ring and the whatsapp sender are recorders
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const world = {
  settings: new Map<string, any>(),
  settingsFail: false,
  notifications: [] as any[],
  bulk: [] as any[],
  tokenQueries: [] as any[],
  pushes: [] as any[],
  whatsapps: [] as any[],
  logs: [] as string[],
  rings: [] as any[],
  // the cron dispatch: the due rows, with their receivers' tokens
  due: [] as any[],
  // the reminders' sessions: a meeting's state by mid (paid, not done or blocked by default); a
  // mid listed in gone has no meeting
  meetingState: new Map<string, any>(),
  gone: new Set<string>(),
  meetingsFail: false,
  deleted: [] as string[],
  // users without any app push token (the chat's whatsapp goes to them)
  noTokens: new Set<string>(),
};

// a live session far ahead (paid, not done or blocked), as the dispatch's reminder check reads it
const liveMeeting = (mid: string, orderId = 0, session = 1) => ({
  mid, orderId, session, date: "2099-01-01", time: "10:00", done: false, blocked: false,
  orders: { payment: { payment: "PAID" } },
  ...world.meetingState.get(mid),
});

const row = (userId: string, over: Record<string, unknown> = {}) => ({
  userId, messages: true, reminders: true, reminderLead: 60, promotions: false, newBookings: true, ...over,
});

const db: any = {
  notificationSetting: {
    findMany: async ({ where }: any) => {
      if (world.settingsFail) throw Object.assign(new Error("boom"), { code: "P2021" });
      return where.userId.in.filter((id: string) => world.settings.has(id)).map((id: string) => world.settings.get(id));
    },
  },
  notification: {
    create: async ({ data }: any) => {
      const created = { id: `n${world.notifications.length + 1}`, ...data };
      world.notifications.push(created);
      return created;
    },
    createMany: async ({ data }: any) => {
      world.bulk.push(...data);
      return { count: data.length };
    },
    // the cron: the due ids first, then the claimed rows with their users' tokens
    findMany: async ({ include }: any) =>
      include
        ? world.due.map((n) => ({ ...n, user: { pushTokens: [{ token: `token-${n.userId}` }] } }))
        : world.due.map((n) => ({ id: n.id })),
    updateMany: async () => ({ count: world.due.length }),
    deleteMany: async ({ where }: any) => {
      world.deleted.push(...where.id.in);
      return { count: where.id.in.length };
    },
  },
  // the reminders' sessions: by mid, or (older rows) the order's session 1
  meeting: {
    // the room ring's sides: unknown here (the user id alone decides)
    findUnique: async () => null,
    findMany: async ({ where }: any) => {
      if (world.meetingsFail) throw new Error("database unavailable");
      return where.OR.flatMap((c: any) =>
        c.mid
          ? c.mid.in.map((mid: string) => liveMeeting(mid))
          : c.orderId.in.map((orderId: number) => liveMeeting(`order-${orderId}`, orderId, 1)),
      ).filter((m: any) => !world.gone.has(m.mid));
    },
  },
  notificationCampaign: { findMany: async () => [] },
  pushToken: {
    findMany: async ({ where }: any) => {
      world.tokenQueries.push(where);
      const ids: string[] = typeof where.userId === "string" ? [where.userId] : where.userId.in;
      return ids
        .filter((userId) => !world.noTokens.has(userId))
        .map((userId) => ({ userId, token: `token-${userId}` }));
    },
  },
  user: { findMany: async () => ["u1", "u2", "u3"].map((id) => ({ id })) },
  orderMessage: { count: async () => 0 },
  // the room ring: nobody is in the call yet
  participantSession: { findFirst: async () => null },
};

stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/lib/notifications/mobile/mobile-push", {
  sendPushNotifications: async (messages: any[]) => {
    world.pushes.push(...messages);
    return [];
  },
  sendPushNotificationsDetailed: async (messages: any[]) => {
    world.pushes.push(...messages);
    return { tickets: [], accepted: messages.map((m) => m.to), dead: [] };
  },
});
stubModule("@/lib/notifications/site", {
  notificationNewChatMessage: async (...args: unknown[]) => {
    world.whatsapps.push(args);
  },
});
stubModule("@/data/mobile/owner-chats", { clientLabel: (name: string) => name });
stubModule("@/lib/api/room/dispatch", {
  dispatchIncomingCall: async (...args: unknown[]) => {
    world.rings.push(args);
  },
});
stubModule("@/lib/api/realtime/consultant-busy", {
  consultantBusyPayload: (order: any) => ({ consultantId: order.consultant.userId, meetingId: "mid-9" }),
});
stubModule("@/lib/api/routes/cron-auth", { isCronRequest: () => true });
// the room ring's receiver is in the app, elsewhere: the banner push, not the voip ring
stubModule("@/lib/api/room/get-presence", {
  getPresence: async () => ({ online: true, onThisMeeting: false }),
});

const { sendNotification } = require("@/lib/notifications/mobile/send-notification");
const { fanOutCampaign } = require("@/lib/notifications/mobile/campaign-fanout");
const { notifyChatMessage } = require("@/lib/notifications/mobile/notify/chat");
const { mobileNotifyOrderConfirmed, reminderPlan } = require("@/lib/notifications/mobile/notify/reservation");
const { settingForType, pushAllowedMany, channelForType } = require("@/lib/notifications/mobile/push-settings");
const { notifyInstantBooked } = require("@/lib/notifications/mobile/notify/instant");
const { ringParticipant } = require("@/lib/api/room/ring-participant");
const dispatchRoute = require("@/app/api/cron/mobile/notifications/dispatch/route");
const { meetingDateTime } = require("@/utils/date");
const { reminderTooLate } = require("@/data/mobile/session-reminders");

// every switchable setting off
const allOff = { messages: false, reminders: false, newBookings: false, promotions: false };

const originalError = console.error;
const originalInfo = console.info;
beforeEach(() => {
  world.settings = new Map();
  world.settingsFail = false;
  world.notifications = [];
  world.bulk = [];
  world.tokenQueries = [];
  world.pushes = [];
  world.whatsapps = [];
  world.logs = [];
  world.rings = [];
  world.due = [];
  world.meetingState = new Map();
  world.gone = new Set();
  world.meetingsFail = false;
  world.deleted = [];
  world.noTokens = new Set();
  console.error = (...args: unknown[]) => world.logs.push(args.map(String).join(" "));
  console.info = (...args: unknown[]) => world.logs.push(args.map(String).join(" "));
});
process.on("exit", () => {
  console.error = originalError;
  console.info = originalInfo;
});

const instant = (userId: string, category: string) =>
  sendNotification({ userId, type: "instant", title: "عنوان", description: "نص", category });

describe("which setting decides a type", () => {
  test("the handoff's map; everything else is always sent", () => {
    assert.equal(settingForType("CHAT_MESSAGE"), "messages");
    assert.equal(settingForType("SESSION_REMINDER"), "reminders");
    assert.equal(settingForType("NEW_BOOKING"), "newBookings");
    for (const type of ["MARKETING_CONSULTANTS", "COUPON", "SEASONAL_OFFER", "REVIEW_REMINDER", "LINK"]) {
      assert.equal(settingForType(type), "promotions", type);
    }
    for (const type of ["ORDER_CONFIRMED", "INSTANT_BOOKED", "GATEWAY_PAYOUT", null, undefined, "OTHER"]) {
      assert.equal(settingForType(type), null, String(type));
    }
  });

  test("always-sent types don't read the settings", async () => {
    world.settingsFail = true;
    assert.deepEqual(await pushAllowedMany([{ userId: "u1", type: "ORDER_CONFIRMED" }]), [true]);
    assert.deepEqual(world.logs, []);
  });

  test("a user with no row gets the model's defaults: messages, reminders, bookings on; offers off", async () => {
    const types = ["CHAT_MESSAGE", "SESSION_REMINDER", "NEW_BOOKING", "MARKETING_CONSULTANTS", "COUPON", "SEASONAL_OFFER", "REVIEW_REMINDER", "LINK"];
    assert.deepEqual(
      await pushAllowedMany(types.map((type) => ({ userId: "no-row", type }))),
      [true, true, true, false, false, false, false, false],
    );
  });

  test("a user with promotions off: only the offers are blocked", async () => {
    world.settings.set("u2", row("u2", { promotions: false }));
    assert.deepEqual(
      await pushAllowedMany(["CHAT_MESSAGE", "SESSION_REMINDER", "NEW_BOOKING", "COUPON", "LINK"].map((type) => ({ userId: "u2", type }))),
      [true, true, true, false, false],
    );
  });

  test("the instant ring and order confirmations pass with every setting off, with no row and on a failed read", async () => {
    world.settings.set("off", row("off", allOff));
    const items = ["off", "no-row"].flatMap((userId) =>
      ["INSTANT_BOOKED", "ORDER_CONFIRMED"].map((type) => ({ userId, type })),
    );
    assert.deepEqual(await pushAllowedMany(items), [true, true, true, true]);
    world.settingsFail = true;
    assert.deepEqual(await pushAllowedMany(items), [true, true, true, true]);
  });
});

describe("sendNotification", () => {
  test("no settings row: the defaults (a booking is pushed, an offer isn't, both keep the bell row)", async () => {
    await instant("u1", "COUPON");
    await instant("u1", "NEW_BOOKING");
    assert.equal(world.notifications.length, 2);
    assert.deepEqual(world.pushes.map((p) => p.data.type), ["NEW_BOOKING"]);
  });

  test("a kind switched off keeps its bell row but isn't pushed", async () => {
    world.settings.set("u1", row("u1", { newBookings: false, messages: false, reminders: false }));
    const notification = await instant("u1", "NEW_BOOKING");
    assert.equal(notification.type, "NEW_BOOKING");
    assert.equal(world.notifications.length, 1);
    assert.equal(world.pushes.length, 0);
  });

  test("offers follow promotions once a row exists (the row's default is off)", async () => {
    world.settings.set("u1", row("u1"));
    await instant("u1", "SEASONAL_OFFER");
    assert.equal(world.pushes.length, 0);
    world.settings.set("u1", row("u1", { promotions: true }));
    await instant("u1", "SEASONAL_OFFER");
    assert.equal(world.pushes.length, 1);
  });

  test("order confirmations and the instant ring are always pushed", async () => {
    world.settings.set("u1", row("u1", allOff));
    await instant("u1", "ORDER_CONFIRMED");
    await instant("u1", "INSTANT_BOOKED");
    assert.equal(world.pushes.length, 2);
  });

  test("a failed settings read uses the defaults (a booking is still pushed) and logs no user id", async () => {
    world.settingsFail = true;
    world.settings.set("u1", row("u1", { newBookings: false }));
    await instant("u1", "NEW_BOOKING");
    assert.equal(world.pushes.length, 1);
    assert.equal(world.logs.length, 1);
    assert.match(world.logs[0], /\[notification-settings\] read failed \(P2021\)/);
    assert.doesNotMatch(world.logs[0], /u1/);
  });

  test("a scheduled notice only writes its row (the cron pushes it)", async () => {
    await sendNotification({ userId: "u1", type: "scheduled", title: "ت", description: "ن", category: "SESSION_REMINDER", timeToSend: new Date() });
    assert.equal(world.notifications[0].sent, false);
    assert.equal(world.pushes.length, 0);
  });
});

describe("campaigns", () => {
  test("every user gets the bell row; the push goes only to users with promotions on", async () => {
    // u1: no row (offers off by default), u2: promotions off, u3: promotions on
    world.settings.set("u2", row("u2", { promotions: false }));
    world.settings.set("u3", row("u3", { promotions: true }));
    const reached = await fanOutCampaign({
      id: "c1", title: "عرض", message: "خصم", audience: "ALL", type: "LINK", targetId: "/x", actionCategory: null,
    });
    assert.equal(reached, 3);
    assert.deepEqual(world.bulk.map((n) => n.userId), ["u1", "u2", "u3"]);
    assert.deepEqual(world.tokenQueries, [{ userId: { in: ["u3"] } }]);
    assert.deepEqual(world.pushes.map((p) => p.to), ["token-u3"]);
  });

  test("only promotions counts: every other setting off still gets the offer", async () => {
    world.settings.set("u1", row("u1", { ...allOff, promotions: true }));
    await fanOutCampaign({ id: "c3", title: "عرض", message: "خصم", audience: "ALL", type: null, targetId: null, actionCategory: null });
    assert.deepEqual(world.pushes.map((p) => p.to), ["token-u1"]);
  });

  test("nobody to push: no token query and no push", async () => {
    world.settings.set("u1", row("u1"));
    await fanOutCampaign({ id: "c2", title: "عرض", message: "خصم", audience: "ALL", type: null, targetId: null, actionCategory: null });
    assert.equal(world.bulk.length, 3);
    assert.deepEqual(world.tokenQueries, []);
    assert.equal(world.pushes.length, 0);
  });
});

describe("the chat notice", () => {
  const notice = {
    sender: "USER",
    message: { id: "m1", content: "السلام عليكم", fileUrl: null },
    meeting: {
      mid: "mid-1", session: 1, orderId: 9, blocked: false, clientReadAt: null, ownerReadAt: null,
      participants: [{ participant: "p-user", role: "USER" }, { participant: "p-owner", role: "OWNER" }],
      orders: { author: "client-1", name: "عميل", phone: "9665", consultant: { userId: "owner-1", name: "مستشار", phone: "9666" } },
    },
  };

  test("messages on (or no row): the push as today", async () => {
    await notifyChatMessage(notice);
    assert.deepEqual(world.pushes.map((p) => p.to), ["token-owner-1"]);
  });

  test("messages off: no push and no whatsapp", async () => {
    world.settings.set("owner-1", row("owner-1", { messages: false }));
    await notifyChatMessage(notice);
    assert.equal(world.pushes.length, 0);
    assert.equal(world.whatsapps.length, 0);
    assert.ok(world.logs.some((line) => line.includes("none (messages off")));
  });

  // the whatsapp's {{1}} is who wrote the message: the receiver's phone, the sender's name
  test("no app: the consultant's whatsapp names the client who wrote", async () => {
    world.noTokens.add("owner-1");
    await notifyChatMessage(notice);
    assert.equal(world.whatsapps.length, 1);
    assert.deepEqual(world.whatsapps[0].slice(0, 2), ["9666", "عميل"]);
  });

  test("no app: the client's whatsapp names the consultant who wrote", async () => {
    world.noTokens.add("client-1");
    await notifyChatMessage({ ...notice, sender: "OWNER" });
    assert.equal(world.whatsapps.length, 1);
    assert.deepEqual(world.whatsapps[0].slice(0, 2), ["9665", "مستشار"]);
  });
});

describe("the booking reminders", () => {
  // a session start n minutes from now, as a meeting's riyadh date and time
  const meetingIn = (minutes: number) => {
    const riyadh = new Date(Date.now() + minutes * 60_000 + 3 * 3_600_000).toISOString();
    return { date: riyadh.slice(0, 10), time: riyadh.slice(11, 16) };
  };
  const order = (meeting: { date: string; time: string }, type = "SCHEDULED") => ({
    oid: 55, author: "client-1", name: "عميل", type, meeting: [meeting],
    consultant: { name: "مستشار", userId: "owner-1" },
  });
  const reminders = (userId?: string) =>
    world.notifications.filter((n) => n.type === "SESSION_REMINDER" && (!userId || n.userId === userId));
  // each reminder as [minutes before the start, its "تبدأ …" words]
  const summary = (userId: string, meeting: { date: string; time: string }) => {
    const start = meetingDateTime(meeting.date, meeting.time).getTime();
    return reminders(userId).map((n) => [
      (start - n.timeToSend.getTime()) / 60_000,
      /تبدأ (.+?)، رقم الطلب/.exec(n.message)?.[1],
    ]);
  };
  const threeDaysAhead = () => meetingIn(3 * 24 * 60);

  test("no settings row: the default 60-minute lead and the fixed 5-minute notice", async () => {
    const meeting = threeDaysAhead();
    await mobileNotifyOrderConfirmed(order(meeting));
    assert.deepEqual(summary("client-1", meeting), [[60, "خلال ساعة"], [5, "خلال 5 دقائق"]]);
    assert.deepEqual(summary("owner-1", meeting), [[60, "خلال ساعة"], [5, "خلال 5 دقائق"]]);
  });

  test("each lead (15 minutes, an hour, a day) plus the fixed notice, per receiver", async () => {
    for (const [lead, words] of [[15, "خلال ١٥ دقيقة"], [60, "خلال ساعة"], [1440, "غدًا في نفس الموعد"]] as const) {
      world.notifications = [];
      world.settings.set("client-1", row("client-1", { reminderLead: lead }));
      // the consultant's own lead, different from the client's
      world.settings.set("owner-1", row("owner-1", { reminderLead: lead === 15 ? 1440 : 15 }));
      const meeting = threeDaysAhead();
      await mobileNotifyOrderConfirmed(order(meeting));
      assert.deepEqual(summary("client-1", meeting), [[lead, words], [5, "خلال 5 دقائق"]], String(lead));
      assert.deepEqual(summary("owner-1", meeting)[0][0], lead === 15 ? 1440 : 15);
    }
  });

  test("reminders off: the rows are kept for the bell list, the cron pushes neither", async () => {
    world.settings.set("client-1", row("client-1", { reminders: false, reminderLead: 15 }));
    const meeting = threeDaysAhead();
    await mobileNotifyOrderConfirmed(order(meeting));
    assert.equal(reminders("client-1").length, 2);

    // the client's confirmation was pushed at booking; now the reminders come due
    world.pushes = [];
    world.due = reminders();
    await dispatchRoute.GET(new Request("https://shwerni.test/api/cron/mobile/notifications/dispatch"));
    const pushedTo = world.pushes.map((p) => p.to);
    assert.equal(pushedTo.includes("token-client-1"), false);
    // the consultant (no row: reminders on) gets both
    assert.deepEqual(pushedTo, ["token-owner-1", "token-owner-1"]);
  });

  test("a lead already past at booking is left out; the fixed notice keeps today's rule", () => {
    const now = new Date("2026-12-18T10:00:00Z");
    const inTwoHours = new Date("2026-12-18T12:00:00Z");
    assert.deepEqual(reminderPlan(inTwoHours, 1440, now), [{ at: new Date("2026-12-18T11:55:00Z"), label: "خلال 5 دقائق" }]);
    assert.deepEqual(reminderPlan(inTwoHours, 60, now), [
      { at: new Date("2026-12-18T11:00:00Z"), label: "خلال ساعة" },
      { at: new Date("2026-12-18T11:55:00Z"), label: "خلال 5 دقائق" },
    ]);
    // booked 3 minutes before the start: only the fixed notice, at the start
    const inThree = new Date("2026-12-18T10:03:00Z");
    assert.deepEqual(reminderPlan(inThree, 15, now), [{ at: inThree, label: "خلال 5 دقائق" }]);
  });

  test("an instant order reads no settings and has no reminders", async () => {
    world.settingsFail = true;
    await mobileNotifyOrderConfirmed(order(meetingIn(0), "INSTANT"));
    assert.equal(reminders().length, 0);
    assert.deepEqual(world.logs, []);
  });
});

describe("the instant ring", () => {
  const instantOrder = {
    oid: 77, author: "client-1", name: "عميل", type: "INSTANT", meeting: [{ date: "2026-12-18", time: "10:00" }],
    consultant: { name: "مستشار", userId: "owner-1" },
  };

  test("a consultant with every setting off still gets the voip ring and the INSTANT_BOOKED push", async () => {
    world.settings.set("owner-1", row("owner-1", allOff));
    await notifyInstantBooked(instantOrder);
    assert.equal(world.rings.length, 1);
    assert.equal(world.rings[0][0], "owner-1");
    assert.deepEqual(world.pushes.map((p) => [p.to, p.data.type]), [["token-owner-1", "INSTANT_BOOKED"]]);
  });
});

describe("the cron dispatch", () => {
  // a reminder points at its meeting (mid-<id>), a live session unless set otherwise
  const dueRow = (id: string, userId: string, type: string) => ({
    id, userId, type, title: "ت", message: "ن", targetId: null, actionCategory: null,
    meetingId: type === "SESSION_REMINDER" ? `mid-${id}` : null, timeToSend: new Date(),
  });
  const run = async () => {
    const res = await dispatchRoute.GET(new Request("https://shwerni.test/api/cron/mobile/notifications/dispatch"));
    return res.json();
  };

  test("a due row is pushed only when its receiver's settings allow it; every row stays claimed", async () => {
    world.settings.set("promo-off", row("promo-off", { promotions: false }));
    world.settings.set("reminders-off", row("reminders-off", { reminders: false }));
    world.settings.set("all-off", row("all-off", allOff));
    world.due = [
      dueRow("1", "no-row", "SESSION_REMINDER"),
      dueRow("2", "no-row", "COUPON"),
      dueRow("3", "promo-off", "LINK"),
      dueRow("4", "promo-off", "SESSION_REMINDER"),
      dueRow("5", "reminders-off", "SESSION_REMINDER"),
      dueRow("6", "all-off", "INSTANT_BOOKED"),
      dueRow("7", "all-off", "ORDER_CONFIRMED"),
    ];
    const body = await run();
    assert.equal(body.dispatched, 7);
    assert.deepEqual(
      world.pushes.map((p) => p.data.notificationId),
      ["1", "4", "6", "7"],
    );
  });

  test("a failed settings read: the defaults (reminders and the ring pushed, offers not)", async () => {
    world.settingsFail = true;
    world.due = [dueRow("1", "u1", "SESSION_REMINDER"), dueRow("2", "u1", "SEASONAL_OFFER"), dueRow("3", "u1", "INSTANT_BOOKED")];
    await run();
    assert.deepEqual(world.pushes.map((p) => p.data.notificationId), ["1", "3"]);
  });

  test("a reminder whose session is gone is dropped: deleted, never pushed", async () => {
    world.meetingState.set("mid-2", { orders: { payment: { payment: "REFUND" } } });
    world.meetingState.set("mid-3", { orders: { payment: { payment: "CANCELED" } } });
    world.meetingState.set("mid-4", { done: true });
    world.meetingState.set("mid-5", { blocked: true });
    world.gone.add("mid-6");
    world.due = ["1", "2", "3", "4", "5", "6"].map((id) => dueRow(id, "u1", "SESSION_REMINDER"));
    const body = await run();
    assert.equal(body.dispatched, 6);
    assert.deepEqual(world.pushes.map((p) => p.data.notificationId), ["1"]);
    assert.deepEqual(world.deleted.sort(), ["2", "3", "4", "5", "6"]);
  });

  test("an older reminder (no meeting id) is checked by its order's first session", async () => {
    world.meetingState.set("order-41", { orders: { payment: { payment: "REFUND" } } });
    world.due = [
      { ...dueRow("1", "u1", "SESSION_REMINDER"), meetingId: null, targetId: "41" },
      { ...dueRow("2", "u1", "SESSION_REMINDER"), meetingId: null, targetId: "42" },
    ];
    await run();
    assert.deepEqual(world.pushes.map((p) => p.data.notificationId), ["2"]);
    assert.deepEqual(world.deleted, ["1"]);
  });

  test("other kinds are never checked or dropped", async () => {
    world.meetingsFail = true;
    world.due = [dueRow("1", "u1", "ORDER_CONFIRMED"), dueRow("2", "u1", "NEW_BOOKING")];
    await run();
    assert.equal(world.pushes.length, 2);
    assert.deepEqual(world.logs, []);
  });

  test("too late: a lead reminder after the start, the fixed one over a minute after it", async () => {
    // riyadh wall-clock n minutes from now, truncated to the minute
    const at = (minutes: number) => {
      const iso = new Date(Date.now() + minutes * 60_000 + 3 * 3_600_000).toISOString();
      return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
    };
    const row = (id: string, startIn: number, minutesBefore: number) => {
      world.meetingState.set(`mid-${id}`, at(startIn));
      const start = meetingDateTime(at(startIn).date, at(startIn).time).getTime();
      return { ...dueRow(id, "u1", "SESSION_REMINDER"), timeToSend: new Date(start - minutesBefore * 60_000) };
    };
    world.due = [
      row("1", 30, 60), // a lead reminder, the session in 30 minutes (a late run): sent
      row("2", -1, 60), // a lead reminder, the session started: dropped
      row("3", 2, 5), // the fixed notice, the start in 2 minutes: sent
      row("4", -3, 5), // the fixed notice, the start 3 minutes ago: dropped
      row("5", -3, 0), // the fixed notice at the start (booked late), 3 minutes ago: dropped
    ];
    await run();
    assert.deepEqual(world.pushes.map((p) => p.data.notificationId), ["1", "3"]);
    assert.deepEqual(world.deleted.sort(), ["2", "4", "5"]);
  });

  test("the fixed notice's minute of grace, and the lead reminder's cut at the start, exactly", () => {
    const start = new Date("2026-12-21T10:00:00Z");
    const plus = (ms: number) => new Date(start.getTime() + ms);
    // the fixed notice (5 minutes before, or at the start)
    for (const due of [plus(-5 * 60_000), start]) {
      assert.equal(reminderTooLate(due, start, plus(60_000)), false);
      assert.equal(reminderTooLate(due, start, plus(60_001)), true);
    }
    // a lead reminder (15 minutes, an hour, a day before)
    for (const lead of [15, 60, 1440]) {
      const due = plus(-lead * 60_000);
      assert.equal(reminderTooLate(due, start, plus(-1)), false, String(lead));
      assert.equal(reminderTooLate(due, start, start), true, String(lead));
    }
  });

  test("a failed session check drops nothing: the reminders go out as before, logged", async () => {
    world.meetingsFail = true;
    world.due = [dueRow("1", "u1", "SESSION_REMINDER")];
    await run();
    assert.equal(world.pushes.length, 1);
    assert.deepEqual(world.deleted, []);
    assert.ok(world.logs.some((line) => line.includes("[dispatch] reminder check failed")));
  });
});

describe("the android channel of each push", () => {
  // the push's channelId; "default" when none is sent (the app's default channel)
  const channelOf = (push: any) => ("channelId" in push ? push.channelId : "default");
  const promotionsOn = (userId: string) => world.settings.set(userId, row(userId, { promotions: true }));
  const offers = ["MARKETING_CONSULTANTS", "COUPON", "SEASONAL_OFFER", "REVIEW_REMINDER", "LINK"];
  const defaults = ["ORDER_CONFIRMED", "GATEWAY_PAYOUT", "MISSED_CALL", "OTHER"];

  test("the map: reminders, bookings (new and instant), promotions; everything else none", () => {
    assert.equal(channelForType("SESSION_REMINDER"), "reminders");
    assert.equal(channelForType("NEW_BOOKING"), "bookings");
    assert.equal(channelForType("INSTANT_BOOKED"), "bookings");
    for (const type of offers) assert.equal(channelForType(type), "promotions", type);
    // chat sends its own channel (notify/chat.ts)
    for (const type of [...defaults, "CHAT_MESSAGE", null, undefined, ""]) {
      assert.equal(channelForType(type), undefined, String(type));
    }
  });

  test("sendNotification (instant): each type's channel; the rest send no channelId", async () => {
    promotionsOn("u1");
    const types = ["SESSION_REMINDER", "NEW_BOOKING", "INSTANT_BOOKED", ...offers, ...defaults];
    for (const type of types) await instant("u1", type);
    assert.deepEqual(
      world.pushes.map((p) => [p.data.type, channelOf(p)]),
      types.map((type) => [type, channelForType(type) ?? "default"]),
    );
    assert.deepEqual(world.pushes.slice(-defaults.length).map((p) => "channelId" in p), defaults.map(() => false));
  });

  test("a one-off link (redirection, no category) is an offer", async () => {
    promotionsOn("u1");
    await sendNotification({ userId: "u1", type: "instant", title: "ت", description: "ن", redirection: "/x" });
    assert.deepEqual(world.pushes.map((p) => [p.data.type, channelOf(p)]), [["LINK", "promotions"]]);
  });

  test("the cron dispatch: each due row's channel", async () => {
    promotionsOn("u1");
    const types = ["SESSION_REMINDER", "NEW_BOOKING", "INSTANT_BOOKED", "COUPON", "ORDER_CONFIRMED", "MISSED_CALL"];
    world.due = types.map((type, index) => ({
      id: String(index + 1), userId: "u1", type, title: "ت", message: "ن", targetId: null, actionCategory: null,
      meetingId: `mid-${index + 1}`, timeToSend: new Date(),
    }));
    await dispatchRoute.GET(new Request("https://shwerni.test/api/cron/mobile/notifications/dispatch"));
    assert.deepEqual(
      world.pushes.map((p) => [p.data.type, channelOf(p)]),
      [
        ["SESSION_REMINDER", "reminders"],
        ["NEW_BOOKING", "bookings"],
        ["INSTANT_BOOKED", "bookings"],
        ["COUPON", "promotions"],
        ["ORDER_CONFIRMED", "default"],
        ["MISSED_CALL", "default"],
      ],
    );
  });

  test("the booking's own notices: the client's confirmation default, the consultant's NEW_BOOKING bookings", async () => {
    const order = {
      oid: 56, author: "client-1", name: "عميل", type: "SCHEDULED",
      meeting: [{ date: "2099-01-01", time: "10:00" }],
      consultant: { name: "مستشار", userId: "owner-1" },
    };
    await mobileNotifyOrderConfirmed(order);
    const byType = new Map(world.pushes.map((p) => [p.data.type, channelOf(p)]));
    assert.equal(byType.get("NEW_BOOKING"), "bookings");
    assert.equal(byType.get("ORDER_CONFIRMED"), "default");
  });

  test("a campaign is always promotions, whatever its type", async () => {
    for (const userId of ["u1", "u2", "u3"]) promotionsOn(userId);
    for (const type of [null, "LINK", "MARKETING_CONSULTANTS", "ORDER_CONFIRMED"]) {
      await fanOutCampaign({ id: `c-${type}`, title: "عرض", message: "خصم", audience: "ALL", type, targetId: null, actionCategory: null });
    }
    assert.equal(world.pushes.length, 12);
    assert.ok(world.pushes.every((p) => p.channelId === "promotions"));
  });

  test("chat keeps its channel", async () => {
    await notifyChatMessage({
      sender: "USER",
      message: { id: "m2", content: "مرحبا", fileUrl: null },
      meeting: {
        mid: "mid-2", session: 1, orderId: 9, blocked: false, clientReadAt: null, ownerReadAt: null,
        participants: [{ participant: "p-user", role: "USER" }, { participant: "p-owner", role: "OWNER" }],
        orders: { author: "client-1", name: "عميل", phone: "9665", consultant: { userId: "owner-1", name: "مستشار", phone: "9666" } },
      },
    });
    assert.deepEqual(world.pushes.map(channelOf), ["chat"]);
  });

  test("the call ring is unchanged: the room's in-app banner sends no channelId, the voip ring none", async () => {
    const outcome = await ringParticipant("mid-3", "owner-1", { id: "client-1", name: "عميل", image: null }, false);
    assert.equal(outcome, "banner");
    assert.deepEqual(world.pushes.map((p) => [p.data.type, "channelId" in p]), [["incoming_call_banner", false]]);

    world.pushes = [];
    const forced = await ringParticipant("mid-3", "owner-1", { id: "client-1", name: "عميل", image: null }, true);
    assert.equal(forced, "rung");
    assert.equal(world.pushes.length, 0);
    assert.equal(JSON.stringify(world.rings).includes("channel"), false);
  });
});
