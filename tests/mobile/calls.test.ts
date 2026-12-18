/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// calls (the app's handoff "Calls"): register-token's voip token per device, the ring to every
// device (apns only when configured, a 410 / BadDeviceToken token removed), callEnded only while a
// ring is active and only to devices that handle it (android; ios tokens from register-token, never
// room/token ones), and one missed call per unanswered ring. the real dispatch, ring rules, data,
// register-token route, livekit webhook and ring sweep cron; the database, apns (http2), fcm,
// livekit's receiver and sendNotification are fakes
import { EventEmitter } from "node:events";
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

type Ring = {
  id: string; meetingId: string; calleeId: string; callerId: string; callerName: string;
  ringedAt: Date; endedAt: Date | null; endReason: string | null;
};

const world = {
  pushRows: [] as any[],
  legacy: new Map<string, { userId: string; token: string; type: string }>(),
  rings: [] as Ring[],
  sessions: [] as { meetingId: string; participant: string; joinedAt: Date; leftAt: Date | null }[],
  apns: [] as { host: string; token: string; headers: any; body: any }[],
  apnsReplies: new Map<string, { status: number; reason?: string }>(),
  fcm: [] as any[],
  fcmFail: false,
  notifications: [] as any[],
  logs: [] as string[],
};

// a field filter like prisma's, for the fields these queries use
const matches = (row: any, where: any): boolean =>
  Object.entries(where ?? {}).every(([key, cond]: [string, any]) => {
    if (key === "OR") return cond.some((c: any) => matches(row, c));
    if (cond === null) return row[key] === null || row[key] === undefined;
    if (cond instanceof Date || typeof cond !== "object") return row[key] === cond;
    if ("not" in cond) return cond.not === null ? row[key] != null : row[key] !== cond.not;
    if ("in" in cond) return cond.in.includes(row[key]);
    const value = row[key] as Date;
    if (cond.gt && !(value > cond.gt)) return false;
    if (cond.gte && !(value >= cond.gte)) return false;
    if (cond.lte && !(value <= cond.lte)) return false;
    return true;
  });

const db: any = {
  pushToken: {
    findMany: async ({ where }: any) => world.pushRows.filter((r) => matches(r, where)),
    upsert: async ({ where, update, create }: any) => {
      const found = world.pushRows.find((r) => r.token === where.token);
      if (found) Object.assign(found, update);
      else world.pushRows.push({ voipToken: null, voipType: null, ...create });
      return found ?? create;
    },
    updateMany: async ({ where, data }: any) => {
      const hit = world.pushRows.filter((r) => matches(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    },
  },
  voipPushToken: {
    findUnique: async ({ where }: any) => world.legacy.get(where.userId) ?? null,
    deleteMany: async ({ where }: any) => {
      let count = 0;
      for (const [userId, row] of world.legacy) {
        if (matches(row, where)) {
          world.legacy.delete(userId);
          count++;
        }
      }
      return { count };
    },
  },
  callRing: {
    create: async ({ data }: any) => {
      const ring = { id: `r${world.rings.length + 1}`, endedAt: null, endReason: null, ...data };
      world.rings.push(ring);
      return ring;
    },
    updateMany: async ({ where, data }: any) => {
      const hit = world.rings.filter((r) => matches(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    },
    findMany: async ({ where }: any) => world.rings.filter((r) => matches(r, where)).map((r) => ({ ...r })),
  },
  participantSession: {
    findFirst: async ({ where }: any) =>
      world.sessions.find(
        (s) =>
          s.meetingId === where.participant.meetingId &&
          s.participant === where.participant.participant &&
          matches(s, { OR: where.OR }),
      ) ?? null,
    update: async () => ({}),
  },
  participant: {
    findUnique: async ({ where }: any) => ({
      id: `p-${where.meetingId_participant.participant}`,
      duration: 0,
      role: "USER",
      attended: false,
      meeting: { orderId: 1, session: 1 },
      logs: [{ id: "open-1", joinedAt: new Date(Date.now() - 20_000) }],
    }),
    update: async () => ({}),
  },
  $transaction: async (arg: any) => (Array.isArray(arg) ? Promise.all(arg) : arg(db)),
};

// apns over http2: each push recorded, answered from apnsReplies ("host|token") or 200
const http2Stub = {
  connect: (host: string) => {
    const client: any = new EventEmitter();
    client.close = () => undefined;
    client.request = (headers: any) => {
      const req: any = new EventEmitter();
      req.setEncoding = () => undefined;
      req.end = (body: string) => {
        const token = String(headers[":path"]).split("/").pop()!;
        world.apns.push({ host, token, headers, body: JSON.parse(body) });
        const reply = world.apnsReplies.get(`${host}|${token}`) ?? { status: 200 };
        setImmediate(() => {
          req.emit("response", { ":status": reply.status });
          if (reply.reason) req.emit("data", JSON.stringify({ reason: reply.reason }));
          req.emit("end");
        });
      };
      return req;
    };
    return client;
  },
};

stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("node:http2", http2Stub);
stubModule("jsonwebtoken", { sign: () => "signed-jwt" });
stubModule("@/lib/api/room/firebase-admin", {
  messaging: () => ({
    send: async (message: any) => {
      if (world.fcmFail) throw new Error("fcm unavailable");
      world.fcm.push(message);
      return "message-id";
    },
  }),
});
stubModule("@/lib/notifications/mobile/send-notification", {
  sendNotification: async (input: any) => {
    world.notifications.push(input);
    return { id: "n1" };
  },
});
stubModule("@/lib/auth/require-mobile-user", { requireMobileUser: async () => ({ id: "u-callee" }) });
stubModule("livekit-server-sdk", {
  WebhookReceiver: class {
    async receive(body: string) {
      return JSON.parse(body);
    }
  },
});
stubModule("@/data/meeting-log", { writeMeetingLog: async () => undefined });
stubModule("@/lib/api/routes/cron-auth", { isCronRequest: () => true });

const { dispatchIncomingCall, dispatchCallEnded } = require("@/lib/api/room/dispatch");
const { cancelCallerRings, sweepExpiredRings } = require("@/lib/api/room/call-ring");
const { voipPair } = require("@/lib/api/room/voip-pair");
const registerRoute = require("@/app/api/mobile/notifications/register-token/route");
const webhookRoute = require("@/app/api/livekit/webhook/route");
const ringsCron = require("@/app/api/cron/mobile/room/rings/route");

const PROD = "https://api.push.apple.com";
const SANDBOX = "https://api.sandbox.push.apple.com";
const APNS_KEY = "-----BEGIN PRIVATE KEY-----secret-key-----END PRIVATE KEY-----";

const configureApns = () => {
  process.env.APNS_AUTH_KEY = APNS_KEY;
  process.env.APNS_KEY_ID = "KEYID";
  process.env.APNS_TEAM_ID = "TEAMID";
  process.env.APNS_BUNDLE_ID = "sa.shwerni.app";
  process.env.APNS_ENV = "production";
};

const event = (mid = "mid-1") => ({
  eventId: "e-1",
  serverCallId: mid,
  hasVideo: false,
  startedAt: new Date().toISOString(),
  caller: { id: "u-caller", displayName: "أحمد" },
});

// a device row from register-token, and a room/token row
const device = (token: string, voipToken: string | null, voipType: string | null, userId = "u-callee") =>
  world.pushRows.push({ userId, token, platform: voipType === "FCM" ? "android" : "ios", voipToken, voipType });
const legacy = (token: string, type: string, userId = "u-callee") =>
  world.legacy.set(userId, { userId, token, type });

const originalError = console.error;
const originalLog = console.log;
beforeEach(() => {
  world.pushRows = [];
  world.legacy = new Map();
  world.rings = [];
  world.sessions = [];
  world.apns = [];
  world.apnsReplies = new Map();
  world.fcm = [];
  world.fcmFail = false;
  world.notifications = [];
  world.logs = [];
  configureApns();
  console.error = (...args: unknown[]) => world.logs.push(args.map(String).join(" "));
  console.log = originalLog;
});
process.on("exit", () => {
  console.error = originalError;
});

describe("voipPair (register-token's voip fields)", () => {
  test("APNS_VOIP with ios and FCM with android, 1-512 characters", () => {
    assert.deepEqual(voipPair("ios", "abc", "APNS_VOIP"), { voipToken: "abc", voipType: "APNS_VOIP" });
    assert.deepEqual(voipPair("android", "f".repeat(512), "FCM"), { voipToken: "f".repeat(512), voipType: "FCM" });
  });

  test("anything else is ignored (an empty object)", () => {
    assert.deepEqual(voipPair("ios", "abc", "FCM"), {});
    assert.deepEqual(voipPair("android", "abc", "APNS_VOIP"), {});
    assert.deepEqual(voipPair("ios", "", "APNS_VOIP"), {});
    assert.deepEqual(voipPair("ios", "a".repeat(513), "APNS_VOIP"), {});
    assert.deepEqual(voipPair("ios", undefined, undefined), {});
    assert.deepEqual(voipPair("ios", 42, "APNS_VOIP"), {});
  });
});

describe("POST /notifications/register-token", () => {
  process.env.APP_SECRET = "test-app-secret";
  const register = (body: any) =>
    registerRoute.POST(
      new Request("https://shwerni.test/api/mobile/notifications/register-token", {
        method: "POST",
        headers: { "x-app-secret": "test-app-secret", "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({}) },
    );

  test("stores the voip pair on this device's row", async () => {
    const res = await register({ expoPushToken: "ExponentPushToken[a]", platform: "ios", voipToken: "apns-a", voipType: "APNS_VOIP" });
    assert.equal(res.status, 200);
    assert.equal(world.pushRows.length, 1);
    assert.equal(world.pushRows[0].voipToken, "apns-a");
    assert.equal(world.pushRows[0].voipType, "APNS_VOIP");
  });

  test("an invalid pair is ignored, never a 400, and the stored pair stays", async () => {
    device("ExponentPushToken[a]", "apns-a", "APNS_VOIP");
    const res = await register({ expoPushToken: "ExponentPushToken[a]", platform: "ios", voipToken: "x", voipType: "FCM" });
    assert.equal(res.status, 200);
    assert.equal(world.pushRows[0].voipToken, "apns-a");
  });

  test("the token leaves any other row and another user's room/token row", async () => {
    device("ExponentPushToken[old]", "apns-a", "APNS_VOIP");
    legacy("apns-a", "APNS_VOIP", "u-other");
    legacy("apns-mine", "APNS_VOIP", "u-callee");
    await register({ expoPushToken: "ExponentPushToken[new]", platform: "ios", voipToken: "apns-a", voipType: "APNS_VOIP" });
    const old = world.pushRows.find((r) => r.token === "ExponentPushToken[old]");
    assert.equal(old.voipToken, null);
    assert.equal(world.legacy.has("u-other"), false);
    assert.equal(world.legacy.has("u-callee"), true);
  });
});

describe("dispatchIncomingCall: every device", () => {
  test("rings each device once (a token on both paths once) and keeps the ring", async () => {
    device("ExponentPushToken[i]", "apns-i", "APNS_VOIP");
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    legacy("apns-i", "APNS_VOIP");

    assert.equal(await dispatchIncomingCall("u-callee", event()), true);
    assert.deepEqual(world.apns.map((p) => p.token), ["apns-i"]);
    assert.equal(world.apns[0].host, PROD);
    assert.equal(world.apns[0].headers["apns-topic"], "sa.shwerni.app.voip");
    assert.equal(world.apns[0].headers["apns-push-type"], "voip");
    assert.deepEqual(Object.keys(world.apns[0].body), ["incomingCall"]);
    assert.equal(world.fcm.length, 1);
    assert.equal(world.fcm[0].data.messageType, "incomingCall");

    assert.equal(world.rings.length, 1);
    assert.equal(world.rings[0].meetingId, "mid-1");
    assert.equal(world.rings[0].calleeId, "u-callee");
    assert.equal(world.rings[0].callerName, "أحمد");
    assert.equal(world.rings[0].endedAt, null);
  });

  test("a new ring of the same meeting supersedes the open one", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event());
    await dispatchIncomingCall("u-callee", event());
    assert.equal(world.rings.length, 2);
    assert.equal(world.rings[0].endReason, "superseded");
    assert.equal(world.rings[1].endedAt, null);
  });

  test("no device: false, no ring kept", async () => {
    assert.equal(await dispatchIncomingCall("u-callee", event()), false);
    assert.equal(world.rings.length, 0);
  });

  test("apns not configured: ios skipped quietly, android still rings", async () => {
    delete process.env.APNS_AUTH_KEY;
    device("ExponentPushToken[i]", "apns-i", "APNS_VOIP");
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    assert.equal(await dispatchIncomingCall("u-callee", event()), true);
    assert.equal(world.apns.length, 0);
    assert.equal(world.fcm.length, 1);
  });

  test("apns not configured and only ios: false, nothing thrown, nothing logged", async () => {
    delete process.env.APNS_TEAM_ID;
    legacy("apns-i", "APNS_VOIP");
    assert.equal(await dispatchIncomingCall("u-callee", event()), false);
    assert.equal(world.apns.length, 0);
    assert.equal(world.logs.length, 0);
    assert.equal(world.rings.length, 0);
  });

  test("410 removes the token (the device row and the room/token row)", async () => {
    device("ExponentPushToken[i]", "apns-i", "APNS_VOIP");
    legacy("apns-l", "APNS_VOIP");
    world.apnsReplies.set(`${PROD}|apns-i`, { status: 410, reason: "Unregistered" });
    world.apnsReplies.set(`${PROD}|apns-l`, { status: 410, reason: "Unregistered" });
    assert.equal(await dispatchIncomingCall("u-callee", event()), false);
    assert.equal(world.pushRows[0].voipToken, null);
    assert.equal(world.pushRows[0].token, "ExponentPushToken[i]");
    assert.equal(world.legacy.size, 0);
    assert.equal(world.rings.length, 0);
  });

  test("BadDeviceToken retries the other environment; a token good there is kept", async () => {
    device("ExponentPushToken[i]", "apns-i", "APNS_VOIP");
    world.apnsReplies.set(`${PROD}|apns-i`, { status: 400, reason: "BadDeviceToken" });
    assert.equal(await dispatchIncomingCall("u-callee", event()), true);
    assert.deepEqual(world.apns.map((p) => p.host), [PROD, SANDBOX]);
    assert.equal(world.pushRows[0].voipToken, "apns-i");
  });

  test("BadDeviceToken on both environments removes the token", async () => {
    process.env.APNS_ENV = "sandbox";
    device("ExponentPushToken[i]", "apns-i", "APNS_VOIP");
    world.apnsReplies.set(`${SANDBOX}|apns-i`, { status: 400, reason: "BadDeviceToken" });
    world.apnsReplies.set(`${PROD}|apns-i`, { status: 400, reason: "BadDeviceToken" });
    assert.equal(await dispatchIncomingCall("u-callee", event()), false);
    assert.deepEqual(world.apns.map((p) => p.host), [SANDBOX, PROD]);
    assert.equal(world.pushRows[0].voipToken, null);
  });

  test("every push failing is a 502; the logs never hold a token or the key", async () => {
    device("ExponentPushToken[i]", "apns-secret-token", "APNS_VOIP");
    world.apnsReplies.set(`${PROD}|apns-secret-token`, { status: 500, reason: "InternalServerError" });
    await assert.rejects(dispatchIncomingCall("u-callee", event()), (error: any) => error.status === 502);
    assert.ok(world.logs.length > 0);
    for (const line of world.logs) {
      assert.ok(!line.includes("apns-secret-token"), line);
      assert.ok(!line.includes("secret-key"), line);
      assert.ok(!line.includes("signed-jwt"), line);
    }
  });

  test("one device failing doesn't stop the others", async () => {
    device("ExponentPushToken[i]", "apns-i", "APNS_VOIP");
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    world.fcmFail = true;
    assert.equal(await dispatchIncomingCall("u-callee", event()), true);
    assert.equal(world.apns.length, 1);
  });
});

describe("dispatchCallEnded: per-device ios gating", () => {
  test("android (both paths) and ios from register-token get it; an ios room/token token never", async () => {
    device("ExponentPushToken[i]", "apns-new", "APNS_VOIP");
    device("ExponentPushToken[d]", "fcm-new", "FCM");
    device("ExponentPushToken[i2]", null, null);
    legacy("apns-old", "APNS_VOIP");
    world.pushRows.push({ userId: "u-callee", token: "ExponentPushToken[x]", platform: "android", voipToken: null, voipType: null });

    assert.equal(await dispatchCallEnded("u-callee", "mid-1"), 2);
    assert.deepEqual(world.apns.map((p) => p.token), ["apns-new"]);
    assert.equal(world.apns[0].headers["apns-push-type"], "voip");
    assert.equal(world.apns[0].headers["apns-expiration"], "0");
    assert.deepEqual(Object.keys(world.apns[0].body), ["callEnded"]);
    assert.equal(world.apns[0].body.callEnded.serverCallId, "mid-1");
    assert.equal(world.apns[0].body.callEnded.reason, "remoteEnded");
    assert.match(world.apns[0].body.callEnded.eventId, /^[0-9a-f-]{36}$/);

    assert.equal(world.fcm.length, 1);
    assert.equal(world.fcm[0].token, "fcm-new");
    assert.equal(world.fcm[0].data.messageType, "callEnded");
    assert.equal(world.fcm[0].android.priority, "high");
    assert.equal(world.fcm[0].notification, undefined);
    assert.deepEqual(JSON.parse(world.fcm[0].data.callEnded).serverCallId, "mid-1");
  });

  test("an android room/token token gets it", async () => {
    legacy("fcm-old", "FCM");
    assert.equal(await dispatchCallEnded("u-callee", "mid-1"), 1);
    assert.equal(world.fcm[0].token, "fcm-old");
  });

  test("an ios room/token token only: nothing sent", async () => {
    legacy("apns-old", "APNS_VOIP");
    assert.equal(await dispatchCallEnded("u-callee", "mid-1"), 0);
    assert.equal(world.apns.length, 0);
  });
});

// the caller leaving the room (the livekit webhook)
const callerLeaves = (mid = "mid-1", identity = "u-caller") =>
  webhookRoute.POST(
    new Request("https://shwerni.test/api/livekit/webhook", {
      method: "POST",
      headers: { Authorization: "signed" },
      body: JSON.stringify({ event: "participant_left", room: { name: mid }, participant: { identity } }),
    }),
  );

describe("the cancel: the caller leaves before the answer", () => {
  test("callEnded on the ring's channel and one missed call, once", async () => {
    device("ExponentPushToken[i]", "apns-i", "APNS_VOIP");
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event());
    world.apns = [];
    world.fcm = [];

    const res = await callerLeaves();
    assert.equal(res.status, 200);
    assert.equal(world.apns.length, 1);
    assert.ok("callEnded" in world.apns[0].body);
    assert.equal(world.fcm.length, 1);
    assert.equal(world.fcm[0].data.messageType, "callEnded");
    assert.deepEqual(world.notifications, [
      {
        userId: "u-callee",
        type: "instant",
        title: "مكالمة فائتة",
        description: "أحمد حاول الاتصال بك",
        category: "MISSED_CALL",
        targetId: "mid-1",
      },
    ]);
    assert.equal(world.rings[0].endReason, "cancelled");

    // the same ring is never ended twice
    await callerLeaves();
    assert.equal(world.apns.length, 1);
    assert.equal(world.notifications.length, 1);
  });

  test("ios token only from room/token: no callEnded, the missed call still goes out", async () => {
    legacy("apns-old", "APNS_VOIP");
    await dispatchIncomingCall("u-callee", event());
    world.apns = [];
    await callerLeaves();
    assert.equal(world.apns.length, 0);
    assert.equal(world.notifications.length, 1);
  });

  test("an answered ring: nothing sent", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event());
    world.fcm = [];
    world.sessions.push({ meetingId: "mid-1", participant: "u-callee", joinedAt: new Date(), leftAt: new Date() });
    await callerLeaves();
    assert.equal(world.fcm.length, 0);
    assert.equal(world.notifications.length, 0);
    assert.equal(world.rings[0].endReason, "answered");
  });

  test("past 45 seconds the ring isn't active: no callEnded from the webhook", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event());
    world.rings[0].ringedAt = new Date(Date.now() - 46_000);
    world.fcm = [];
    await callerLeaves();
    assert.equal(world.fcm.length, 0);
    assert.equal(world.notifications.length, 0);
    assert.equal(world.rings[0].endedAt, null);
  });

  test("someone else leaving doesn't cancel the ring", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event());
    world.fcm = [];
    assert.equal(await cancelCallerRings("mid-1", "u-someone"), 0);
    assert.equal(world.fcm.length, 0);
    assert.equal(world.rings[0].endedAt, null);
  });
});

describe("the timeout: the ring sweep (cron, every minute)", () => {
  const ring = (over: Partial<Ring> = {}) =>
    world.rings.push({
      id: `r${world.rings.length + 1}`, meetingId: "mid-1", calleeId: "u-callee", callerId: "u-caller",
      callerName: "سارة", ringedAt: new Date(Date.now() - 50_000), endedAt: null, endReason: null, ...over,
    });

  test("an unanswered ring past 45 seconds: the missed call only (no callEnded), once", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    ring();
    const res = await ringsCron.GET(new Request("https://shwerni.test/api/cron/mobile/room/rings"));
    assert.deepEqual(await res.json(), { missed: 1, answered: 0, stale: 0 });
    assert.equal(world.fcm.length, 0);
    assert.equal(world.notifications.length, 1);
    assert.equal(world.notifications[0].description, "سارة حاول الاتصال بك");
    assert.equal(world.notifications[0].targetId, "mid-1");
    assert.equal(world.rings[0].endReason, "unanswered");

    assert.deepEqual(await sweepExpiredRings(), { missed: 0, answered: 0, stale: 0 });
    assert.equal(world.notifications.length, 1);
  });

  test("a ring still under 45 seconds waits", async () => {
    ring({ ringedAt: new Date(Date.now() - 10_000) });
    assert.deepEqual(await sweepExpiredRings(), { missed: 0, answered: 0, stale: 0 });
    assert.equal(world.rings[0].endedAt, null);
  });

  test("answered (in the room, or joined since the ring): no missed call", async () => {
    ring();
    ring({ meetingId: "mid-2" });
    world.sessions.push({ meetingId: "mid-1", participant: "u-callee", joinedAt: new Date(Date.now() - 60 * 60_000), leftAt: null });
    world.sessions.push({ meetingId: "mid-2", participant: "u-callee", joinedAt: new Date(Date.now() - 30_000), leftAt: new Date() });
    assert.deepEqual(await sweepExpiredRings(), { missed: 0, answered: 2, stale: 0 });
    assert.equal(world.notifications.length, 0);
  });

  test("an earlier visit to the room before the ring doesn't count as an answer", async () => {
    ring();
    world.sessions.push({ meetingId: "mid-1", participant: "u-callee", joinedAt: new Date(Date.now() - 10 * 60_000), leftAt: new Date(Date.now() - 9 * 60_000) });
    assert.deepEqual(await sweepExpiredRings(), { missed: 1, answered: 0, stale: 0 });
  });

  test("rings over an hour old close without a missed call", async () => {
    ring({ ringedAt: new Date(Date.now() - 2 * 60 * 60_000) });
    assert.deepEqual(await sweepExpiredRings(), { missed: 0, answered: 0, stale: 1 });
    assert.equal(world.rings[0].endReason, "expired");
    assert.equal(world.notifications.length, 0);
  });
});
