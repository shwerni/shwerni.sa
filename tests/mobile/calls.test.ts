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
  ringedAt: Date; endedAt: Date | null; endReason: string | null; kind?: string;
};

const world = {
  pushRows: [] as any[],
  legacy: new Map<string, { userId: string; token: string; type: string }>(),
  rings: [] as Ring[],
  sessions: [] as { meetingId: string; participant: string; joinedAt: Date; leftAt: Date | null; role?: string }[],
  // the meeting's sides (the order's author and the consultant's user) and the website's
  // participant tokens (identity → role); the app's identity is the user id
  sides: { USER: "u-caller", OWNER: "u-callee" } as Record<string, string>,
  tokens: new Map<string, string>(),
  // orders by oid (the instant cancel's lookup), and the refund handlers' status changes
  orders: new Map<number, any>(),
  orderFail: false,
  statusChanges: [] as any[],
  apns: [] as { host: string; token: string; headers: any; body: any }[],
  apnsReplies: new Map<string, { status: number; reason?: string }>(),
  fcm: [] as any[],
  fcmFail: false,
  // fcm's error code for every send (a dead token), when set
  fcmCode: null as string | null,
  notifications: [] as any[],
  logs: [] as string[],
};

// a meeting identity's side: a website token's own role, else the user id's side
const roleOf = (identity: string) =>
  world.tokens.get(identity) ?? (identity === world.sides.OWNER ? "OWNER" : "USER");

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
    findFirst: async ({ where }: any) => {
      const p = where.participant;
      return (
        world.sessions.find(
          (s) =>
            s.meetingId === p.meetingId &&
            (p.OR
              ? p.OR.some((c: any) => ("participant" in c ? s.participant === c.participant : s.role === c.role))
              : s.participant === p.participant) &&
            matches(s, { OR: where.OR }),
        ) ?? null
      );
    },
    create: async ({ data }: any) => {
      const { meetingId, participant } = data.participant.connect.meetingId_participant;
      world.sessions.push({ meetingId, participant, joinedAt: data.joinedAt, leftAt: null, role: roleOf(participant) });
      return {};
    },
    update: async () => ({}),
  },
  participant: {
    findUnique: async ({ where }: any) => ({
      id: `p-${where.meetingId_participant.participant}`,
      duration: 0,
      role: roleOf(where.meetingId_participant.participant),
      attended: false,
      meeting: { orderId: 1, session: 1 },
      logs: [{ id: "open-1", joinedAt: new Date(Date.now() - 20_000) }],
    }),
    update: async () => ({}),
  },
  meeting: {
    findUnique: async () => ({
      orders: { author: world.sides.USER, consultant: { userId: world.sides.OWNER } },
    }),
  },
  order: {
    findUnique: async ({ where }: any) => {
      if (world.orderFail) throw new Error("database unavailable");
      return world.orders.get(where.oid) ?? null;
    },
  },
  // the missed-call notices already sent (sendNotification's inputs)
  notification: {
    findFirst: async ({ where }: any) =>
      world.notifications.find(
        (n) => n.userId === where.userId && n.category === where.type && n.targetId === where.targetId,
      ) ?? null,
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
      if (world.fcmCode) throw Object.assign(new Error("fcm refused the token"), { code: world.fcmCode });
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
// the refund webhooks' neighbours: a verified full refund of order 9 (pid "pid-9")
stubModule("@/lib/api/gatewaies/moyasar", {
  moyasarSettlementDetails: async () => null,
  moyasarInvoiceDetails: async () => ({ status: "refunded", payments: [{ id: "pay-9", refunded: 10_000 }] }),
});
stubModule("@/lib/api/gatewaies/tabby", {
  capturePayment: async () => null,
  tabbyPaymentDetails: async () => ({ amount: "100.00", refunds: [{ amount: "100.00" }] }),
});
stubModule("@/data/gatewaies/webhook", {
  getOrderForRefund: async () => ({ oid: 9, payment: { id: "p9", pid: "pid-9", total: 100, paid: 100 }, refundRequests: [] }),
  getWebhookActor: async () => ({ id: "admin", name: "admin", role: "ADMIN" }),
  recordRefund: async () => undefined,
  recordMoyasarSettlement: async () => undefined,
});
stubModule("@/data/order/reserveation", {
  updateOrderStatus: async (pid: string, status: string) => {
    world.statusChanges.push({ pid, status, rings: world.rings.map((r) => r.endReason) });
    return true;
  },
  getReservationPaymentByPid: async () => null,
});
stubModule("@/lib/api/telegram/telegram", { telegramAdmin: async () => undefined });
stubModule("uploadthing/server", { UTApi: class {} });

const { dispatchIncomingCall, dispatchCallEnded } = require("@/lib/api/room/dispatch");
const { cancelCallerRings, scheduleInstantRingCancel, sweepExpiredRings } = require("@/lib/api/room/call-ring");
const { moyasarRefundWebhook } = require("@/handlers/gatewaies/moyasar-webhook");
const { tabbyRefundWebhook } = require("@/handlers/gatewaies/tabby");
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
  world.fcmCode = null;
  world.notifications = [];
  world.logs = [];
  world.sides = { USER: "u-caller", OWNER: "u-callee" };
  world.tokens = new Map();
  world.orders = new Map();
  world.orderFail = false;
  world.statusChanges = [];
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
    // no keypad on the call screen, on both transports
    assert.equal(world.apns[0].body.incomingCall.supportsDTMF, false);
    assert.equal(JSON.parse(world.fcm[0].data.incomingCall).supportsDTMF, false);
    // a data-only ring: no notification and no android channel (the call library's own channel)
    assert.equal(world.fcm[0].notification, undefined);
    assert.equal(world.fcm[0].android?.notification, undefined);
    assert.equal(world.fcm[0].android?.channelId ?? world.fcm[0].android?.channel_id, undefined);
    assert.equal(world.apns[0].body.incomingCall.serverCallId, "mid-1");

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

  test("fcm: an unregistered or invalid token is removed (device and room/token rows), no throw", async () => {
    for (const code of ["messaging/registration-token-not-registered", "messaging/invalid-registration-token"]) {
      world.pushRows = [];
      world.legacy = new Map();
      device("ExponentPushToken[d]", "fcm-d", "FCM");
      legacy("fcm-l", "FCM");
      world.fcmCode = code;
      assert.equal(await dispatchIncomingCall("u-callee", event()), false, code);
      assert.equal(world.pushRows[0].voipToken, null, code);
      assert.equal(world.pushRows[0].token, "ExponentPushToken[d]", code);
      assert.equal(world.legacy.size, 0, code);
      assert.equal(world.rings.length, 0, code);
    }
  });

  test("fcm: any other error keeps the token (and fails the ring when nothing else was reached)", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    world.fcmCode = "messaging/internal-error";
    await assert.rejects(dispatchIncomingCall("u-callee", event()), (error: any) => error.status === 502);
    assert.equal(world.pushRows[0].voipToken, "fcm-d");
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

  test("a ring someone started is kept as kind caller", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event());
    assert.equal(world.rings[0].kind, "caller");
  });

  test("a session_start ring (the start ring cron): the other side leaving never cancels it", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event(), { kind: "session_start" });
    assert.equal(world.rings[0].kind, "session_start");
    world.fcm = [];

    // the "caller" here is only the other side of the session, leaving or reconnecting
    await callerLeaves();
    assert.equal(await cancelCallerRings("mid-1", "u-caller"), 0);
    assert.equal(world.fcm.length, 0);
    assert.equal(world.notifications.length, 0);
    assert.equal(world.rings[0].endedAt, null);
  });

  test("a session_start ring still gets its missed call from the sweep when never answered", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event(), { kind: "session_start" });
    world.rings[0].ringedAt = new Date(Date.now() - 50_000);
    assert.deepEqual(await sweepExpiredRings(), { missed: 1, answered: 0, stale: 0 });
    assert.equal(world.notifications.length, 1);
    assert.equal(world.rings[0].endReason, "unanswered");

    // its own wording: the session is waiting, and the tap opens it
    assert.deepEqual(world.notifications[0], {
      userId: "u-callee",
      type: "instant",
      title: "مكالمة فائتة",
      description: "فاتتك جلستك مع أحمد — انضم الآن",
      category: "MISSED_CALL",
      targetId: "mid-1",
    });
  });

  test("a caller ring's missed call keeps the caller wording", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event());
    world.rings[0].ringedAt = new Date(Date.now() - 50_000);
    await sweepExpiredRings();
    assert.equal(world.notifications[0].description, "أحمد حاول الاتصال بك");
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

  test("one missed-call notice per person per meeting, whichever ring and path", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    // the instant booking's ring, then the start ring, then the recall: none answered
    ring({ id: "a", ringedAt: new Date(Date.now() - 10 * 60_000) });
    ring({ id: "b", ringedAt: new Date(Date.now() - 5 * 60_000) });
    assert.deepEqual(await sweepExpiredRings(), { missed: 2, answered: 0, stale: 0 });
    assert.equal(world.notifications.length, 1);

    // a caller ring cancelled by the webhook: still the same one notice
    await dispatchIncomingCall("u-callee", event());
    await callerLeaves();
    assert.equal(world.notifications.length, 1);
    assert.equal(world.rings.find((r) => r.callerId === "u-caller" && r.endReason === "cancelled")?.meetingId, "mid-1");

    // another meeting, or another person: their own notice
    ring({ meetingId: "mid-2" });
    ring({ calleeId: "u-other" });
    await sweepExpiredRings();
    assert.deepEqual(
      world.notifications.map((n) => [n.userId, n.targetId]).sort(),
      [["u-callee", "mid-1"], ["u-callee", "mid-2"], ["u-other", "mid-1"]],
    );
  });

  test("rings over an hour old close without a missed call", async () => {
    ring({ ringedAt: new Date(Date.now() - 2 * 60 * 60_000) });
    assert.deepEqual(await sweepExpiredRings(), { missed: 0, answered: 0, stale: 1 });
    assert.equal(world.rings[0].endReason, "expired");
    assert.equal(world.notifications.length, 0);
  });
});

// someone joining the room (the livekit webhook)
const joins = (identity: string, mid = "mid-1") =>
  webhookRoute.POST(
    new Request("https://shwerni.test/api/livekit/webhook", {
      method: "POST",
      headers: { Authorization: "signed" },
      body: JSON.stringify({ event: "participant_joined", room: { name: mid }, participant: { identity } }),
    }),
  );

describe("answered from any source: the callee's participant_joined", () => {
  test("the app (identity = the user id): the ring is answered, the caller leaving sends nothing", async () => {
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event());
    world.fcm = [];
    assert.equal((await joins("u-callee")).status, 200);
    assert.equal(world.rings[0].endReason, "answered");
    await callerLeaves();
    assert.equal(world.fcm.length, 0);
    assert.equal(world.notifications.length, 0);
  });

  test("the website's link (identity = the consultant's participant token): answered, no missed call", async () => {
    world.tokens.set("web-owner-token", "OWNER");
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event());
    world.fcm = [];
    await joins("web-owner-token");
    assert.equal(world.rings[0].endReason, "answered");
    await callerLeaves();
    assert.equal(world.fcm.length, 0);
    assert.equal(world.notifications.length, 0);
  });

  test("a client callee answering on the website's link (the client's token)", async () => {
    world.tokens.set("web-client-token", "USER");
    device("ExponentPushToken[d]", "fcm-d", "FCM", "u-caller");
    // the consultant rings the client
    await dispatchIncomingCall("u-caller", { ...event(), caller: { id: "u-callee", displayName: "المستشار" } });
    await joins("web-client-token");
    assert.equal(world.rings[0].endReason, "answered");
  });

  test("the caller's own join (app or website) doesn't answer the ring", async () => {
    world.tokens.set("web-client-token", "USER");
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event());
    await joins("u-caller");
    await joins("web-client-token");
    assert.equal(world.rings[0].endedAt, null);
  });

  test("a website session the webhook missed still counts at the sweep", async () => {
    world.rings.push({
      id: "r1", meetingId: "mid-1", calleeId: "u-callee", callerId: "u-caller", callerName: "سارة",
      ringedAt: new Date(Date.now() - 50_000), endedAt: null, endReason: null,
    });
    world.sessions.push({ meetingId: "mid-1", participant: "web-owner-token", role: "OWNER", joinedAt: new Date(Date.now() - 40_000), leftAt: new Date() });
    assert.deepEqual(await sweepExpiredRings(), { missed: 0, answered: 1, stale: 0 });
    assert.equal(world.notifications.length, 0);
  });
});

// the scheduled task runs after the call returns (outside a request: in the background)
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

describe("an instant order refunded while ringing", () => {
  const instantRinging = async () => {
    world.orders.set(9, { type: "INSTANT", author: "u-caller", meeting: [{ mid: "mid-9" }] });
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", { ...event("mid-9"), caller: { id: "u-caller", displayName: "أحمد" } });
    world.fcm = [];
  };

  test("the client's ring is cancelled: callEnded and the missed call", async () => {
    await instantRinging();
    scheduleInstantRingCancel(9);
    await settle();
    assert.equal(world.fcm.length, 1);
    assert.equal(world.fcm[0].data.messageType, "callEnded");
    assert.equal(world.notifications.length, 1);
    assert.equal(world.notifications[0].targetId, "mid-9");
    assert.equal(world.rings[0].endReason, "cancelled");
  });

  test("not an instant order: nothing", async () => {
    world.orders.set(9, { type: "SCHEDULED", author: "u-caller", meeting: [{ mid: "mid-9" }] });
    device("ExponentPushToken[d]", "fcm-d", "FCM");
    await dispatchIncomingCall("u-callee", event("mid-9"));
    world.fcm = [];
    scheduleInstantRingCancel(9);
    await settle();
    assert.equal(world.fcm.length, 0);
    assert.equal(world.rings[0].endedAt, null);
  });

  test("a failed lookup never throws: logged only", async () => {
    world.orderFail = true;
    assert.doesNotThrow(() => scheduleInstantRingCancel(9));
    await settle();
    assert.ok(world.logs.some((line) => line.includes("instant cancel failed")));
  });

  test("the moyasar refund webhook: the status changes first, the cancel follows, the refund succeeds", async () => {
    await instantRinging();
    const ok = await moyasarRefundWebhook({ id: "pay-9", invoice_id: "pid-9", status: "refunded", amount: 10_000, currency: "SAR", refunded: 10_000, refunded_at: null });
    assert.equal(ok, true);
    assert.deepEqual(world.statusChanges, [{ pid: "pid-9", status: "REFUND", rings: [null] }]);
    await settle();
    assert.equal(world.rings[0].endReason, "cancelled");
    assert.equal(world.fcm[0].data.messageType, "callEnded");
  });

  test("the tabby refund webhook: the same", async () => {
    await instantRinging();
    assert.equal(await tabbyRefundWebhook("pid-9"), true);
    assert.equal(world.statusChanges[0].status, "REFUND");
    await settle();
    assert.equal(world.rings[0].endReason, "cancelled");
  });

  test("the cancel failing never fails the refund", async () => {
    await instantRinging();
    world.orderFail = true;
    assert.equal(await moyasarRefundWebhook({ id: "pay-9", invoice_id: "pid-9", status: "refunded", amount: 10_000, currency: "SAR", refunded: 10_000, refunded_at: null }), true);
    assert.equal(await tabbyRefundWebhook("pid-9"), true);
    await settle();
    assert.equal(world.rings[0].endedAt, null);
  });
});
