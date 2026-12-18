/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// GET / PATCH /api/mobile/settings/notifications (the app's docs/api/notification-settings.md): the
// real routes, data layer and schema; the database table and the mobile session are recorders
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const { Prisma } = require("@/lib/generated/prisma/client");

const world = {
  user: { id: "user-1" } as { id: string } | null,
  rows: new Map<string, any>(),
  calls: [] as string[],
  fail: null as null | "missing-table",
};

const defaults = { messages: true, reminders: true, reminderLead: 60, promotions: false, newBookings: true };

const missingTable = () =>
  new Prisma.PrismaClientKnownRequestError("table missing", { code: "P2021", clientVersion: "7" });

const pick = (row: any) => ({
  userId: row.userId, messages: row.messages, reminders: row.reminders,
  reminderLead: row.reminderLead, promotions: row.promotions, newBookings: row.newBookings,
});
const defined = (data: any) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));

const notificationSetting = {
  findUnique: async ({ where }: any) => {
    world.calls.push("findUnique");
    if (world.fail) throw missingTable();
    const row = world.rows.get(where.userId);
    return row ? pick(row) : null;
  },
  create: async ({ data }: any) => {
    world.calls.push("create");
    const row = { ...defaults, ...defined(data) };
    world.rows.set(data.userId, row);
    return pick(row);
  },
  upsert: async ({ where, create, update }: any) => {
    world.calls.push("upsert");
    if (world.fail) throw missingTable();
    const current = world.rows.get(where.userId);
    const row = current ? { ...current, ...defined(update) } : { ...defaults, ...defined(create) };
    world.rows.set(where.userId, row);
    return pick(row);
  },
};

stubModule("@/lib/database/db", { __esModule: true, default: { notificationSetting } });
stubModule("@/lib/auth/require-mobile-user", {
  requireMobileUser: async () => {
    if (!world.user) {
      const { HttpError } = require("@/lib/api/http-error");
      throw new HttpError("unauthorized", 401);
    }
    return world.user;
  },
});

const route = require("@/app/api/mobile/settings/notifications/route");

process.env.APP_SECRET = "test-app-secret";
const call = (method: "GET" | "PATCH", body?: unknown) =>
  route[method](
    new Request("https://shwerni.test/api/mobile/settings/notifications", {
      method,
      ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
      headers: { "content-type": "application/json", "x-app-secret": "test-app-secret", "x-session-token": "t" },
    }) as any,
    { params: Promise.resolve({}) },
  );

beforeEach(() => {
  world.user = { id: "user-1" };
  world.rows = new Map();
  world.calls = [];
  world.fail = null;
});

describe("GET settings/notifications", () => {
  test("401 without a session", async () => {
    world.user = null;
    const res = await call("GET");
    assert.equal(res.status, 401);
    assert.deepEqual(world.calls, []);
  });

  test("the first GET creates the row with the defaults (offers off) and answers it", async () => {
    const res = await call("GET");
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), defaults);
    assert.deepEqual(world.calls, ["findUnique", "create"]);
    assert.deepEqual(world.rows.get("user-1"), { ...defaults, userId: "user-1" });
  });

  test("a later GET reads the row and creates nothing", async () => {
    world.rows.set("user-1", { ...defaults, userId: "user-1", promotions: true, reminderLead: 1440 });
    const res = await call("GET");
    assert.deepEqual(await res.json(), { ...defaults, promotions: true, reminderLead: 1440 });
    assert.deepEqual(world.calls, ["findUnique"]);
  });

  test("the user comes from the session: another account's row is never read", async () => {
    world.rows.set("user-2", { ...defaults, userId: "user-2", messages: false });
    const res = await call("GET");
    assert.equal((await res.json()).messages, true);
    assert.equal(world.rows.has("user-1"), true);
  });

  test("before the schema push (no table): 404, which the app reads as not deployed", async () => {
    world.fail = "missing-table";
    const res = await call("GET");
    assert.equal(res.status, 404);
  });
});

describe("PATCH settings/notifications", () => {
  test("401 without a session", async () => {
    world.user = null;
    const res = await call("PATCH", { promotions: true });
    assert.equal(res.status, 401);
  });

  test("a subset creates the row with the defaults for the rest and answers the full settings", async () => {
    const res = await call("PATCH", { promotions: true });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ...defaults, promotions: true });
    assert.deepEqual(world.calls, ["upsert"]);
  });

  test("an existing row changes only the sent fields", async () => {
    world.rows.set("user-1", { ...defaults, userId: "user-1", promotions: true });
    const res = await call("PATCH", { reminderLead: 15, messages: false });
    assert.deepEqual(await res.json(), { ...defaults, promotions: true, reminderLead: 15, messages: false });
  });

  test("unknown fields are dropped, a userId in the body included", async () => {
    const res = await call("PATCH", { newBookings: false, userId: "user-2", admin: true });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ...defaults, newBookings: false });
    assert.equal(world.rows.has("user-2"), false);
  });

  test("400 for a bad body: a lead not offered, a non-boolean, no json", async () => {
    for (const body of [{ reminderLead: 30 }, { reminderLead: "60" }, { messages: "yes" }, "not json", [true]]) {
      const res = await call("PATCH", body);
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.deepEqual(world.calls, []);
  });

  test("before the schema push (no table): 404", async () => {
    world.fail = "missing-table";
    const res = await call("PATCH", { promotions: true });
    assert.equal(res.status, 404);
  });
});
