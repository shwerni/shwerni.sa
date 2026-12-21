// packages
import { randomUUID } from "node:crypto";
import http2 from "node:http2";
import jwt from "jsonwebtoken";

// utils
import { HttpError } from "@/lib/api/http-error";
import { messaging } from "@/lib/api/room/firebase-admin";

// data
import { recordRing } from "@/data/mobile/call-rings";
import { dropVoipToken, voipDevices, type VoipDevice } from "@/data/mobile/voip-devices";

// prisma types
import { VoipTokenType } from "@/lib/generated/prisma/enums";

// constants
import type { CallRingKind } from "@/constants/calls";

// shape expected by expo-callkit-telecom's native voip push parsing
interface IncomingCallEvent {
  eventId: string;
  serverCallId: string;
  hasVideo: boolean;
  startedAt: string;
  caller: {
    id: string;
    displayName: string;
    avatarUrl?: string;
  };
  // the ios call screen's keypad: always off (dispatchIncomingCall sets it on every ring)
  supportsDTMF?: boolean;
}

// ends a ringing call on the device (the app's callEnded contract): eventId a new uuid per push,
// serverCallId the meeting id as on the ring
interface CallEndedPush {
  eventId: string;
  serverCallId: string;
  reason?: "remoteEnded" | "unanswered";
}

// the apns provider settings; without any of them apns is skipped quietly (fcm still goes out)
const apnsConfigured = () =>
  !!(
    process.env.APNS_AUTH_KEY &&
    process.env.APNS_KEY_ID &&
    process.env.APNS_TEAM_ID &&
    process.env.APNS_BUNDLE_ID
  );

// apns requires a fresh es256 jwt signed with the .p8 auth key, valid up
// to 1hr — cached so we don't resign on every single push
let cachedApnsToken: { token: string; issuedAt: number } | null = null;

const getApnsAuthToken = () => {
  const now = Math.floor(Date.now() / 1000);
  if (cachedApnsToken && now - cachedApnsToken.issuedAt < 1800) {
    return cachedApnsToken.token;
  }

  const token = jwt.sign({}, process.env.APNS_AUTH_KEY!.replace(/\\n/g, "\n"), {
    algorithm: "ES256",
    issuer: process.env.APNS_TEAM_ID,
    header: { alg: "ES256", kid: process.env.APNS_KEY_ID! },
  });

  cachedApnsToken = { token, issuedAt: now };
  return token;
};

type ApnsEnv = "production" | "sandbox";

const APNS_HOSTS: Record<ApnsEnv, string> = {
  production: "https://api.push.apple.com",
  sandbox: "https://api.sandbox.push.apple.com",
};

// apns answer: http status plus apple's reason string on failure (e.g. BadDeviceToken)
interface ApnsResult {
  status: number;
  reason: string | null;
}

// apns' provider api requires http/2 specifically — node's global fetch
// isn't guaranteed to negotiate http/2, so this uses node:http2 directly
// rather than risk a silent protocol downgrade
const sendApnsVoipPush = (
  env: ApnsEnv,
  deviceToken: string,
  payload: { incomingCall: IncomingCallEvent } | { callEnded: CallEndedPush },
) =>
  new Promise<ApnsResult>((resolve, reject) => {
    const client = http2.connect(APNS_HOSTS[env]);
    client.on("error", reject);

    const req = client.request({
      ":method": "POST",
      ":path": `/3/device/${deviceToken}`,
      authorization: `bearer ${getApnsAuthToken()}`,
      "apns-topic": `${process.env.APNS_BUNDLE_ID}.voip`,
      "apns-push-type": "voip",
      "apns-priority": "10",
      // deliver now or never: a call push that arrives after the call is useless
      "apns-expiration": "0",
    });

    let status = 0;
    req.on("response", (headers) => {
      status = Number(headers[":status"]);
    });

    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      client.close();
      let reason: string | null = null;
      try {
        reason = body ? ((JSON.parse(body) as { reason?: string }).reason ?? null) : null;
      } catch {
        reason = body || null;
      }
      resolve({ status, reason });
    });
    req.on("error", (err) => {
      client.close();
      reject(err);
    });

    req.end(JSON.stringify(payload));
  });

const isBadDeviceToken = (result: ApnsResult) =>
  result.status === 400 && result.reason === "BadDeviceToken";

// what one device push came to: delivered, the token removed (apple refused it), or not sent
// (apns isn't configured)
type PushOutcome = "sent" | "gone" | "skipped";

/**
 * send a voip push through the configured apns environment (APNS_ENV, sandbox by default). a
 * token of the other environment (development builds register sandbox tokens) answers
 * BadDeviceToken, so that's retried once on the other one; a 410, or BadDeviceToken on both,
 * removes the token. errors carry the status and apple's reason only, never the token or the key
 */
const sendApnsVoipWithFallback = async (
  userId: string,
  deviceToken: string,
  payload: { incomingCall: IncomingCallEvent } | { callEnded: CallEndedPush },
): Promise<PushOutcome> => {
  if (!apnsConfigured()) return "skipped";

  const primary: ApnsEnv =
    process.env.APNS_ENV === "production" ? "production" : "sandbox";

  let result = await sendApnsVoipPush(primary, deviceToken, payload);

  if (isBadDeviceToken(result)) {
    const other: ApnsEnv = primary === "production" ? "sandbox" : "production";
    result = await sendApnsVoipPush(other, deviceToken, payload);
  }

  // token no longer active for this app: drop it so we stop ringing a dead device
  if (result.status === 410 || isBadDeviceToken(result)) {
    await dropVoipToken(userId, deviceToken);
    return "gone";
  }

  if (result.status < 200 || result.status >= 300) {
    throw new Error(`apns voip push failed: ${result.status} ${result.reason ?? ""}`);
  }

  return "sent";
};

// fcm's answer for a token that no longer reaches a device (the app was uninstalled, the token
// expired) or was never a valid one
const FCM_DEAD_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

const isDeadFcmToken = (error: unknown) =>
  FCM_DEAD_TOKEN_CODES.has((error as { code?: unknown } | null)?.code as string);

// fcm data message — no "notification" key, so it's delivered as a plain
// data payload the module parses natively before js runs. uses the
// shared messaging instance (initialized on first use) — a bare getMessaging()
// call has no default app to fall back to unless initializeApp() ran
// somewhere else in this same execution, which it won't in a cron's
// own serverless invocation. a dead token is removed, like apns' 410
const sendFcmVoipPush = async (
  userId: string,
  deviceToken: string,
  payload: { incomingCall: IncomingCallEvent } | { callEnded: CallEndedPush },
): Promise<PushOutcome> => {
  const messageType = "incomingCall" in payload ? "incomingCall" : "callEnded";
  try {
    await messaging().send({
      token: deviceToken,
      data:
        "incomingCall" in payload
          ? { messageType, incomingCall: JSON.stringify(payload.incomingCall) }
          : { messageType, callEnded: JSON.stringify(payload.callEnded) },
      android: { priority: "high" },
    });
  } catch (error) {
    if (!isDeadFcmToken(error)) throw error;
    await dropVoipToken(userId, deviceToken);
    return "gone";
  }
  return "sent";
};

// one device, through its transport
const pushToDevice = (
  userId: string,
  device: VoipDevice,
  payload: { incomingCall: IncomingCallEvent } | { callEnded: CallEndedPush },
) =>
  device.type === VoipTokenType.APNS_VOIP
    ? sendApnsVoipWithFallback(userId, device.token, payload)
    : sendFcmVoipPush(userId, device.token, payload);

// a failed device push in the logs: the transport and the error's message, never the token
const logPushFailure = (label: string, device: VoipDevice, reason: unknown) =>
  console.error(
    `[${label}] ${device.type}`,
    reason instanceof Error ? reason.message : "unknown error",
  );

// rings every voip device of the callee (each device's register-token token and the room/token
// one) — returns false if there's no device on file (never opened the app / never granted push)
// or none was reached (apple refused the token, which is removed, or apns isn't configured),
// rather than throwing, since a caller not being reachable isn't itself an error. throws only
// when nothing was reached and a push failed. a reached ring is kept (call-rings) for the
// cancel and the missed call
export const dispatchIncomingCall = async (
  userId: string,
  event: IncomingCallEvent,
  // what started it: someone ringing (the default), or the session-start cron
  options: { kind?: CallRingKind } = {},
): Promise<boolean> => {
  const devices = await voipDevices(userId);
  if (devices.length === 0) return false;

  // no keypad on the call screen (expo-callkit-telecom 1.0.1 defaults it to true), both transports
  const incomingCall: IncomingCallEvent = { ...event, supportsDTMF: false };
  const results = await Promise.allSettled(
    devices.map((device) => pushToDevice(userId, device, { incomingCall })),
  );

  let failed = false;
  results.forEach((result, i) => {
    if (result.status === "rejected") {
      failed = true;
      logPushFailure("voip-push-error", devices[i], result.reason);
    }
  });

  const rung = results.some((result) => result.status === "fulfilled" && result.value === "sent");
  if (!rung) {
    if (failed) throw new HttpError("failed to ring the other participant", 502);
    return false;
  }

  // the ring's record never fails the ring (e.g. the table isn't there yet)
  await recordRing({
    meetingId: event.serverCallId,
    calleeId: userId,
    callerId: event.caller.id,
    callerName: event.caller.displayName,
    kind: options.kind ?? "caller",
  }).catch((error: unknown) =>
    console.error(
      "[call-ring] record failed",
      error instanceof Error ? error.message : "unknown error",
    ),
  );

  return true;
};

// the devices a callEnded may go to: every android (fcm) device, and an ios device only when its
// token came through register-token's voipToken (app builds with the ios cancel patch). an ios
// token only from room/token (older builds) never gets it: there it shows "Invalid Call"
export const endsRingOnDevice = (device: VoipDevice) =>
  device.type === VoipTokenType.FCM || device.source === "device";

/**
 * end a still-ringing call on the callee's devices (the same channel as the ring). the caller
 * (call-ring.ts) checks first that the ring is active. failures are logged, never thrown
 * @returns how many devices it reached
 */
export const dispatchCallEnded = async (
  userId: string,
  serverCallId: string,
  reason: CallEndedPush["reason"] = "remoteEnded",
): Promise<number> => {
  const devices = (await voipDevices(userId)).filter(endsRingOnDevice);

  const results = await Promise.allSettled(
    devices.map((device) =>
      pushToDevice(userId, device, {
        callEnded: { eventId: randomUUID(), serverCallId, reason },
      }),
    ),
  );

  let sent = 0;
  results.forEach((result, i) => {
    if (result.status === "rejected") logPushFailure("call-ended-error", devices[i], result.reason);
    else if (result.value === "sent") sent++;
  });
  return sent;
};
