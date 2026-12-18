/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the senders and the app's notification settings: sendNotification, the campaign fan-out, the chat
// notice and the booking reminders, with the real push-settings rules. a user without a settings row
// keeps today's behaviour. the database, expo and the whatsapp sender are recorders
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
};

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
  },
  pushToken: {
    findMany: async ({ where }: any) => {
      world.tokenQueries.push(where);
      const ids: string[] = typeof where.userId === "string" ? [where.userId] : where.userId.in;
      return ids.map((userId) => ({ userId, token: `token-${userId}` }));
    },
  },
  user: { findMany: async () => ["u1", "u2", "u3"].map((id) => ({ id })) },
  orderMessage: { count: async () => 0 },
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

const { sendNotification } = require("@/lib/notifications/mobile/send-notification");
const { fanOutCampaign } = require("@/lib/notifications/mobile/campaign-fanout");
const { notifyChatMessage } = require("@/lib/notifications/mobile/notify/chat");
const { mobileNotifyOrderConfirmed, reminderPlan } = require("@/lib/notifications/mobile/notify/reservation");
const { settingForType, pushAllowedMany } = require("@/lib/notifications/mobile/push-settings");
const { meetingDateTime } = require("@/utils/date");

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
});

describe("sendNotification", () => {
  test("no settings row: pushed as today, offers included", async () => {
    await instant("u1", "COUPON");
    await instant("u1", "NEW_BOOKING");
    assert.equal(world.notifications.length, 2);
    assert.equal(world.pushes.length, 2);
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
    world.settings.set("u1", row("u1", { messages: false, reminders: false, newBookings: false, promotions: false }));
    await instant("u1", "ORDER_CONFIRMED");
    await instant("u1", "INSTANT_BOOKED");
    assert.equal(world.pushes.length, 2);
  });

  test("a failed settings read pushes as today and logs no user id", async () => {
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
  test("every user gets the bell row; the push skips users whose row turns offers off", async () => {
    world.settings.set("u2", row("u2", { promotions: false }));
    world.settings.set("u3", row("u3", { promotions: true }));
    const reached = await fanOutCampaign({
      id: "c1", title: "عرض", message: "خصم", audience: "ALL", type: "LINK", targetId: "/x", actionCategory: null,
    });
    assert.equal(reached, 3);
    assert.deepEqual(world.bulk.map((n) => n.userId), ["u1", "u2", "u3"]);
    assert.deepEqual(world.pushes.map((p) => p.to), ["token-u1", "token-u3"]);
  });

  test("nobody to push: no token query and no push", async () => {
    for (const id of ["u1", "u2", "u3"]) world.settings.set(id, row(id));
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
  const reminders = () => world.notifications.filter((n) => n.type === "SESSION_REMINDER");

  test("each receiver's own lead: the client's 60 minutes, the consultant without a row 5 minutes", async () => {
    world.settings.set("client-1", row("client-1", { reminderLead: 60 }));
    const meeting = meetingIn(3 * 24 * 60);
    await mobileNotifyOrderConfirmed(order(meeting));
    const start = meetingDateTime(meeting.date, meeting.time).getTime();

    const [client, owner] = reminders();
    assert.equal(client.userId, "client-1");
    assert.equal(client.timeToSend.getTime(), start - 60 * 60_000);
    assert.match(client.message, /تبدأ خلال ساعة،/);
    assert.equal(owner.userId, "owner-1");
    assert.equal(owner.timeToSend.getTime(), start - 5 * 60_000);
    assert.match(owner.message, /تبدأ خلال 5 دقائق،/);
  });

  test("15 minutes and a day have their own words", async () => {
    world.settings.set("client-1", row("client-1", { reminderLead: 1440 }));
    world.settings.set("owner-1", row("owner-1", { reminderLead: 15 }));
    await mobileNotifyOrderConfirmed(order(meetingIn(3 * 24 * 60)));
    const [client, owner] = reminders();
    assert.match(client.message, /تبدأ غدًا في نفس الموعد،/);
    assert.match(owner.message, /تبدأ خلال ١٥ دقيقة،/);
  });

  test("a lead already past: 5 minutes before while that's ahead, else at the start (today's rule)", () => {
    const now = new Date("2026-12-18T10:00:00Z");
    const inTwoHours = new Date("2026-12-18T12:00:00Z");
    assert.deepEqual(reminderPlan(inTwoHours, 1440, now), { at: new Date("2026-12-18T11:55:00Z"), label: "خلال 5 دقائق" });
    assert.deepEqual(reminderPlan(inTwoHours, 60, now), { at: new Date("2026-12-18T11:00:00Z"), label: "خلال ساعة" });
    const inThree = new Date("2026-12-18T10:03:00Z");
    assert.deepEqual(reminderPlan(inThree, 60, now), { at: inThree, label: "خلال 5 دقائق" });
  });

  test("an instant order reads no settings and has no reminders", async () => {
    world.settingsFail = true;
    await mobileNotifyOrderConfirmed(order(meetingIn(0), "INSTANT"));
    assert.equal(reminders().length, 0);
    assert.deepEqual(world.logs, []);
  });
});
