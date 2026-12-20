/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the two new crons (the ring sweep, the consultant closures) check CRON_SECRET exactly like the
// existing ones: the real isCronRequest (lib/api/routes/cron-auth.ts), compared with the room call
// cron. an unauthorized call answers 401 before any database read
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const world = { reads: 0 };

// every database read is counted; a read answers nothing (an empty list, null or no rows changed)
const db: any = new Proxy(
  {},
  {
    get: (_target, key) => {
      if (typeof key === "symbol" || key === "then") return undefined;
      return new Proxy(
        {},
        {
          get: (_model, method) => async () => {
            world.reads++;
            if (method === "findMany") return [];
            if (String(method).startsWith("find")) return null;
            return { count: 0 };
          },
        },
      );
    },
  },
);
db.$queryRaw = async () => {
  world.reads++;
  return [];
};

stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/lib/api/room/firebase-admin", { messaging: () => ({ send: async () => "id" }) });
stubModule("@/lib/notifications/mobile/send-notification", { sendNotification: async () => ({}) });
stubModule("@/lib/notifications/mobile/mobile-push", { sendPushNotifications: async () => [] });
stubModule("@/lib/api/room/get-presence", { getPresence: async () => ({ online: false, onThisMeeting: false }) });
stubModule("@/lib/rate-limit", { rateLimit: async () => true });
stubModule("@/lib/notifications/site", { notificationSecurityOtp: async () => undefined });

const routes = {
  "mobile/room/rings (new)": require("@/app/api/cron/mobile/room/rings/route"),
  "consultants/closures (new)": require("@/app/api/cron/consultants/closures/route"),
  "mobile/room/call (existing)": require("@/app/api/cron/mobile/room/call/route"),
};

const request = (authorization?: string) =>
  new Request("https://shwerni.test/api/cron/x", {
    headers: authorization === undefined ? {} : { authorization },
  });

const originalError = console.error;
beforeEach(() => {
  world.reads = 0;
  process.env.CRON_SECRET = "cron-test-secret";
  console.error = () => undefined;
});
process.on("exit", () => {
  console.error = originalError;
});

describe("the new crons' CRON_SECRET check", () => {
  const refused: [string, string | undefined, string | undefined][] = [
    ["no header", undefined, "cron-test-secret"],
    ["a wrong secret", "Bearer wrong-secret", "cron-test-secret"],
    ["the secret without Bearer", "cron-test-secret", "cron-test-secret"],
    ["CRON_SECRET unset (Bearer undefined)", "Bearer undefined", undefined],
    ["CRON_SECRET empty", "Bearer ", ""],
  ];

  for (const [name, route] of Object.entries(routes)) {
    for (const [label, header, secret] of refused) {
      test(`${name}: ${label} → 401, no database read`, async () => {
        if (secret === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = secret;
        for (const method of ["GET", "POST"] as const) {
          const res = await route[method](request(header));
          assert.equal(res.status, 401);
          assert.deepEqual(await res.json(), { error: "unauthorized" });
        }
        assert.equal(world.reads, 0);
      });
    }

    // past the check it reads the database (a blank stand-in here, so the job itself may fail)
    test(`${name}: Bearer <CRON_SECRET> → past the check`, async () => {
      const res = await route.GET(request("Bearer cron-test-secret"));
      assert.notEqual(res.status, 401);
      assert.ok(world.reads > 0);
    });
  }
});
