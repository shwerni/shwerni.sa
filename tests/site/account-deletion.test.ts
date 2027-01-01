/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the account deletion: every record stays and moves to one "del_" id, only the login goes, and the
// login then fails; the unverified sign-ups' purge never takes an account that holds any row; and the
// list of user id columns is complete. the real functions and their sql, on tables in memory
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

type Row = Record<string, any>;

const CODE = "12345";
let tables: Record<string, Row[]> = {};
let failOn = "";
const rowsOf = (table: string) => (tables[table] ??= []);

// the raw sql of data/user-references.ts, nothing else
const execute = (sql: string, ...values: any[]) => {
  if (failOn && sql.includes(`"${failOn}"`)) throw new Error("boom");
  const update = /^UPDATE "([^"]+)" SET "([^"]+)" = (\$1|array_replace)/.exec(sql);
  if (update) {
    const [, table, column, kind] = update;
    const [to, from] = values;
    for (const row of rowsOf(table)) {
      if (kind === "$1") {
        if (row[column] === from) row[column] = to;
      } else row[column] = (row[column] ?? []).map((id: string) => (id === from ? to : id));
    }
    return 0;
  }
  const remove = /^DELETE FROM "([^"]+)" WHERE "([^"]+)" = \$1$/.exec(sql);
  assert.ok(remove, sql);
  tables[remove[1]] = rowsOf(remove[1]).filter((row) => row[remove[2]] !== values[0]);
  return 0;
};

const query = (sql: string, ids: string[]) =>
  sql.split("\nUNION\n").flatMap((part) => {
    const plain = /^SELECT "([^"]+)" AS id FROM "([^"]+)" WHERE/.exec(part);
    const list = /^SELECT item AS id FROM "([^"]+)", unnest\("([^"]+)"\)/.exec(part);
    assert.ok(plain || list, part);
    const held = plain
      ? rowsOf(plain[2]).map((row) => row[plain[1]])
      : rowsOf(list![1]).flatMap((row) => row[list![2]] ?? []);
    return held.filter((id) => ids.includes(id)).map((id) => ({ id }));
  });

const db: any = {
  $queryRaw: async (strings: TemplateStringsArray) =>
    strings.join("").includes("AS upcoming") ? [{ upcoming: false }] : [],
  $queryRawUnsafe: async (sql: string, ids: string[]) => query(sql, ids),
  $executeRawUnsafe: async (sql: string, ...values: any[]) => execute(sql, ...values),
  // all or nothing
  $transaction: async (run: any) => {
    const before = structuredClone(tables);
    try {
      return await run(db);
    } catch (error) {
      tables = before;
      throw error;
    }
  },
  user: {
    findUnique: async ({ where }: any) => {
      const user = rowsOf("users").find((row) => row.id === where.id);
      if (!user) return null;
      return { ...user, _count: { Consultant: rowsOf("consultants").filter((c) => c.userId === user.id).length } };
    },
    findUniqueOrThrow: async ({ where }: any) => rowsOf("users").find((row) => row.id === where.id),
    findMany: async ({ where }: any) =>
      rowsOf("users").filter(
        (row) =>
          row.phoneVerified === where.phoneVerified &&
          row.deletedAt === where.deletedAt &&
          row.role === where.role &&
          row.created_at < where.created_at.lt &&
          (!where.id || where.id.in.includes(row.id)),
      ),
    delete: async ({ where }: any) => {
      tables.users = rowsOf("users").filter((row) => row.id !== where.id);
    },
    deleteMany: async ({ where }: any) => {
      tables.users = rowsOf("users").filter((row) => !where.id.in.includes(row.id));
    },
  },
  wallet: {
    findUnique: async ({ where }: any) => rowsOf("wallets").find((row) => row.userId === where.userId) ?? null,
  },
  refundRequest: { findFirst: async () => null },
  mobileVerification: {
    findFirst: async () => ({
      id: "v1",
      value: `${createHash("sha256").update(`u1:${CODE}`).digest("hex")}:0`,
      expiresAt: new Date(Date.now() + 60_000),
    }),
    deleteMany: async () => ({ count: 1 }),
  },
  verificationToken: { deleteMany: async () => ({ count: 0 }) },
  accountDeletion: { create: async ({ data }: any) => void rowsOf("account_deletions").push(data) },
};

stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/lib/notifications/site", { notificationSecurityOtp: async () => undefined });
stubModule("@/lib/rate-limit", { rateLimit: async () => true });

const { deleteAccount } = require("@/handlers/clients/account-deletion");
const { removeUnverifiedUsers } = require("@/data/user");
const { isAccountDeleted, isWebLoginRevoked } = require("@/data/account-state");
const { isDeletedId } = require("@/utils/actor-id");
const {
  HOLDING_REFERENCES,
  KEPT_LIST_REFERENCES,
  KEPT_REFERENCES,
  LOGIN_REFERENCES,
} = require("@/data/user-references");

const user = (id: string, over: Row = {}): Row => ({
  id, role: "USER", phone: "966551234567", phoneVerified: new Date(), deletedAt: null,
  created_at: new Date("2026-01-01"), ...over,
});

const originals = { log: console.log, error: console.error };
process.on("exit", () => Object.assign(console, originals));
beforeEach(() => {
  console.log = () => undefined;
  console.error = () => undefined;
  failOn = "";
  // one row of u1 and one of u2 in every column that is kept or deleted
  tables = { users: [user("u1"), user("u2", { phone: "966552222222" })] };
  for (const { table, column } of [...KEPT_REFERENCES, ...LOGIN_REFERENCES]) {
    rowsOf(table).push({ [column]: "u1", credit: 0 }, { [column]: "u2", credit: 0 });
  }
  for (const { table, column } of KEPT_LIST_REFERENCES) rowsOf(table).push({ [column]: ["u2", "u1"] });
  for (const { table } of HOLDING_REFERENCES) rowsOf(table);
});

const counts = () =>
  Object.fromEntries(
    [...KEPT_REFERENCES, ...KEPT_LIST_REFERENCES].map(({ table }: any) => [table, rowsOf(table).length]),
  );

describe("deleting an account", () => {
  test("no business row is lost, and all of them point to one del_ id", async () => {
    const before = counts();
    assert.deepEqual(await deleteAccount("u1", CODE), { deleted: true });
    assert.deepEqual(counts(), before);

    const moved = new Set<string>();
    for (const { table, column } of KEPT_REFERENCES) {
      const ids = rowsOf(table).map((row) => row[column]).filter((id) => id !== undefined);
      assert.deepEqual(ids.filter((id) => id === "u1"), [], `${table}.${column}`);
      const deleted = ids.filter(isDeletedId);
      assert.equal(deleted.length, 1, `${table}.${column}`);
      moved.add(deleted[0]);
      assert.ok(ids.includes("u2"), `${table}.${column}: another account's row changed`);
    }
    for (const { table, column } of KEPT_LIST_REFERENCES) {
      const [first, second] = rowsOf(table)[0][column];
      assert.equal(first, "u2");
      moved.add(second);
    }
    assert.equal(moved.size, 1);
    assert.match([...moved][0], /^del_c[0-9a-z]{24}$/);
    // the log holds the ids only
    assert.deepEqual(rowsOf("account_deletions"), [
      { oldUserId: "u1", deletedId: [...moved][0], triggeredBy: "user" },
    ]);
  });

  test("the login is gone: no users row, no session or token, and a live web session is refused", async () => {
    assert.equal(await isAccountDeleted("u2"), false);
    await deleteAccount("u1", CODE);
    assert.deepEqual(rowsOf("users").map((row) => row.id), ["u2"]);
    for (const { table, column } of LOGIN_REFERENCES) {
      assert.deepEqual(rowsOf(table).map((row) => row[column]), ["u2"], table);
    }
    assert.equal(await isAccountDeleted("u1"), true);
    assert.equal(await isWebLoginRevoked("u1", Date.now()), true);
  });

  test("a failure on the way changes nothing", async () => {
    const before = structuredClone(tables);
    failOn = LOGIN_REFERENCES.at(-1).table;
    await assert.rejects(deleteAccount("u1", CODE), /boom/);
    assert.deepEqual(tables, before);
  });

  test("a consultant is always refused, with the support message", async () => {
    rowsOf("consultants").push({ userId: "u1" });
    const before = structuredClone(tables);
    await assert.rejects(
      deleteAccount("u1", CODE),
      (error: any) =>
        error.status === 403 &&
        error.message === "لإغلاق حساب المستشار يرجى التواصل مع الدعم لتسوية المستحقات",
    );
    assert.deepEqual(tables, before);
  });
});

describe("the unverified sign-ups' purge", () => {
  test("never a user with a row in any table, only the empty ones", async () => {
    const all = [...KEPT_REFERENCES, ...KEPT_LIST_REFERENCES, ...LOGIN_REFERENCES, ...HOLDING_REFERENCES];
    const unverified = { phoneVerified: null };
    tables = {
      users: [
        user("empty", unverified),
        user("verified"),
        user("legacy-deleted", { ...unverified, deletedAt: new Date() }),
        ...all.map((_, index) => user(`held-${index}`, unverified)),
      ],
    };
    all.forEach(({ table, column }, index) => {
      const list = KEPT_LIST_REFERENCES.some((ref: any) => ref.table === table);
      rowsOf(table).push({ [column]: list ? [`held-${index}`] : `held-${index}` });
    });

    assert.deepEqual(await removeUnverifiedUsers(new Date()), { count: 1 });
    const left = rowsOf("users").map((row) => row.id);
    assert.equal(left.length, all.length + 2);
    assert.ok(!left.includes("empty"));
  });

  test("at most 200 in one run", async () => {
    tables = { users: Array.from({ length: 250 }, (_, i) => user(`e${i}`, { phoneVerified: null })) };
    assert.deepEqual(await removeUnverifiedUsers(new Date()), { count: 200 });
    assert.equal(rowsOf("users").length, 50);
  });
});

// columns named like a user id that never hold a client's: staff only, or another kind of id
const NOT_CLIENTS = [
  "ai_agent_chat_access_logs.adminUserId",
  "ai_agent_flags.adminUserId",
  "center_bank_accounts.reviewedById",
  "dues_transfer_exports.createdById",
  "dues_transfer_exports.voidedById",
  "dues_transfer_rows.voidedById",
  "experience_certificates.author",
  "orders.daftraSkipById",
  "participants.participant",
  "pre_consultations.advisor",
  "shift_slots.agentId",
  "shift_slots.updatedById",
  "shift_templates.agentId",
  "shift_templates.createdById",
];

test("every column that holds a user id is in data/user-references.ts", () => {
  const dir = path.resolve(__dirname, "../../prisma/models");
  const schema = readdirSync(dir).map((file) => readFileSync(path.join(dir, file), "utf8")).join("\n");
  const named = /^(userId|users|author|advisor|participant|agentId|adminUserId|actorId|callerId|calleeId|blockerId|blockedId|\w+ById)$/;

  const found: string[] = [];
  for (const [, model, body] of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    const table = /@@map\("([^"]+)"\)/.exec(body)?.[1] ?? model;
    for (const line of body.split("\n")) {
      const field = /^\s+(\w+)\s+String(\?|\[\])?(\s|$)/.exec(line);
      if (!field || !named.test(field[1])) continue;
      found.push(`${table}.${/[^@]@map\("([^"]+)"\)/.exec(line)?.[1] ?? field[1]}`);
    }
  }
  const listed = [...KEPT_REFERENCES, ...KEPT_LIST_REFERENCES, ...LOGIN_REFERENCES, ...HOLDING_REFERENCES].map(
    ({ table, column }: any) => `${table}.${column}`,
  );
  assert.deepEqual(found.sort(), [...listed, ...NOT_CLIENTS].sort());
});
