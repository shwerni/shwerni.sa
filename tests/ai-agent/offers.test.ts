/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: getAgentCoupons (data/ai-agent/offers.ts) with the prisma client stubbed. the
// platform-wide coupons come first, then the consultants' by highest discount and soonest end; the
// total counts every match, not just the shown ones; a name or a category narrows the consultants'
// coupons only, and only listable consultants count
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// every call recorded; each read answers from the world
const world = {
  calls: [] as { method: string; args: any }[],
  raw: [] as { sql: string; values: unknown[] }[],
  platform: [] as any[],
  consultants: [] as any[],
  platformCount: 0,
  consultantCount: 0,
  nameCids: [] as number[],
};

const isPlatform = (args: any) => args.where.consultantId === null;

const db: any = {
  coupon: {
    findMany: async (args: any) => {
      world.calls.push({ method: "findMany", args });
      return (isPlatform(args) ? world.platform : world.consultants).slice(0, args.take);
    },
    count: async (args: any) => {
      world.calls.push({ method: "count", args });
      return isPlatform(args) ? world.platformCount : world.consultantCount;
    },
  },
  $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
    world.raw.push({ sql: strings.join("?"), values });
    return world.nameCids.map((cid) => ({ cid }));
  },
};

stubModule("@/lib/database/db", { __esModule: true, default: db });

const { getAgentCoupons } = require("@/data/ai-agent/offers");

const coupon = (code: string, consultantId: number | null, discount = 10) => ({
  code,
  discount,
  expires_at: null,
  consultantId,
  consultant: consultantId ? { name: `مستشار ${consultantId}` } : null,
});

const reads = (method: string, platform: boolean) =>
  world.calls.filter((c) => c.method === method && isPlatform(c.args) === platform);

beforeEach(() => {
  world.calls = [];
  world.raw = [];
  world.platform = [coupon("SAVE10", null), coupon("MELKAH", null)];
  world.consultants = Array.from({ length: 5 }, (_, i) => coupon(`CONS0${i}`, 100 + i, 50 - i * 5));
  world.platformCount = 2;
  world.consultantCount = 72;
  world.nameCids = [];
});

describe("getAgentCoupons", () => {
  test("platform-wide first, then the consultants', cut to the limit; the total is every match", async () => {
    const { coupons, total } = await getAgentCoupons(5);
    assert.deepEqual(
      coupons.map((c: any) => c.code),
      ["SAVE10", "MELKAH", "CONS00", "CONS01", "CONS02"],
    );
    assert.equal(total, 74);
  });

  test("both lists read by highest discount, then the soonest end (no end last), then the newest", async () => {
    await getAgentCoupons(5);
    for (const platform of [true, false]) {
      const [read] = reads("findMany", platform);
      assert.deepEqual(read.args.orderBy, [
        { discount: "desc" },
        { expires_at: { sort: "asc", nulls: "last" } },
        { created_at: "desc" },
      ]);
      assert.equal(read.args.take, 5);
    }
  });

  test("live public platform coupons only, and a listable consultant's: the same where for the count", async () => {
    await getAgentCoupons(5);
    const [list] = reads("findMany", false);
    const [count] = reads("count", false);
    assert.deepEqual(list.args.where, count.args.where);
    const where = list.args.where;
    assert.equal(where.status, "PUBLISHED");
    assert.equal(where.visibility, "PUBLIC");
    assert.equal(where.centerId, null);
    assert.deepEqual(where.consultantId, { not: null });
    assert.deepEqual(where.consultant, {
      is: { status: true, statusA: "PUBLISHED", approved: "APPROVED", centerId: null },
    });
    // started and not ended (a null end date never ends)
    assert.equal(where.AND.length, 2);
    assert.deepEqual(where.AND[0].OR[0], { starts_at: null });
    assert.deepEqual(where.AND[1].OR[0], { expires_at: null });

    const [platform] = reads("count", true);
    assert.equal(platform.args.where.consultantId, null);
    assert.equal(platform.args.where.consultant, undefined);
  });

  test("a category narrows the consultants' coupons; platform-wide ones stay", async () => {
    await getAgentCoupons(5, { category: "FAMILY" });
    const [list] = reads("findMany", false);
    assert.equal(list.args.where.consultant.is.category, "FAMILY");
    assert.equal(reads("findMany", true)[0].args.where.consultant, undefined);
    assert.equal(world.raw.length, 0);
  });

  test("a name: consultants matched like searchConsultants, their coupons only, still bookable ones", async () => {
    world.nameCids = [41, 42];
    await getAgentCoupons(5, { consultantName: "د. سارة" });
    assert.equal(world.raw.length, 1);
    const { sql, values } = world.raw[0];
    assert.match(sql, /translate\(lower\(c\."name"\)/);
    // the folded name, without the title
    assert.ok(values.includes("%ساره%"), String(values));
    for (const read of [reads("findMany", false)[0], reads("count", false)[0]]) {
      assert.deepEqual(read.args.where.consultantId, { in: [41, 42] });
      // the bookable rule is the coupon query's, by name or not
      assert.deepEqual(read.args.where.consultant, {
        is: { status: true, statusA: "PUBLISHED", approved: "APPROVED", centerId: null },
      });
    }
  });

  test("a name no one has: no consultant coupons (in: []), platform-wide ones stay", async () => {
    world.nameCids = [];
    await getAgentCoupons(5, { consultantName: "غير موجود" });
    assert.deepEqual(reads("findMany", false)[0].args.where.consultantId, { in: [] });
    assert.equal(reads("findMany", true).length, 1);
  });
});
