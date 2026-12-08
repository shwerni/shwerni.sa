/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// consultant of the month: the setting's parser, the cached getter (the database and next's cache
// are recorders) and the label, rendered alone and inside the grid card
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// ---------------------------------------------------------------------------------------------
// the world
// ---------------------------------------------------------------------------------------------
const world = {
  // the settings row's value; undefined = no row
  value: undefined as unknown,
  // published, approved platform consultants
  published: new Set<number>([7, 8]),
  settingReads: 0,
  consultantWheres: [] as any[],
  tags: [] as string[],
  fail: false,
};

const db = {
  setting: {
    findUnique: async ({ where }: any) => {
      world.settingReads++;
      if (world.fail) throw new Error("db down");
      assert.deepEqual(where, { category_subKey: { category: "marketing", subKey: "consultantOfMonth" } });
      return world.value === undefined ? null : { value: world.value };
    },
  },
  consultant: {
    // answers in its own (cid) order, like the database would; the getter keeps the stored order
    findMany: async ({ where }: any) => {
      world.consultantWheres.push(where);
      const filtered =
        where.centerId === null && where.status === true && where.statusA === "PUBLISHED" && where.approved === "APPROVED";
      if (!filtered) return [];
      return [...where.cid.in].filter((cid: number) => world.published.has(cid)).sort((a: number, b: number) => a - b).map((cid: number) => ({ cid }));
    },
  },
};
stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("next/cache", {
  cacheTag: (...tags: string[]) => world.tags.push(...tags),
  cacheLife: () => undefined,
  revalidateTag: () => undefined,
});

const { parseConsultantOfMonth } = require("@/utils/consultant-of-month");
const { getConsultantOfMonthCids } = require("@/data/consultant-of-month");
const { ConsultantOfMonthBadge, ConsultantOfMonthContextProvider } = require("@/components/clients/shared/consultant-of-month");
const { ConsultantGridCard } = require("@/components/clients/shared/consultant-grid-card");

const LABEL = "مستشار الشهر";

beforeEach(() => {
  world.value = undefined;
  world.published = new Set([7, 8]);
  world.settingReads = 0;
  world.consultantWheres = [];
  world.tags = [];
  world.fail = false;
});

// ---------------------------------------------------------------------------------------------
describe("the setting's value", () => {
  test("{ cids: [8, 7] } → [8, 7], in the stored order", () => {
    assert.deepEqual(parseConsultantOfMonth({ cids: [8, 7] }), { cids: [8, 7], issue: null });
  });

  test("up to 5; a repeat is dropped", () => {
    assert.deepEqual(parseConsultantOfMonth({ cids: [1, 2, 3, 4, 5] }), { cids: [1, 2, 3, 4, 5], issue: null });
    assert.deepEqual(parseConsultantOfMonth({ cids: [7, 8, 7] }), { cids: [7, 8], issue: null });
  });

  test("the older { cid: 7 } → [7]", () => {
    assert.deepEqual(parseConsultantOfMonth({ cid: 7 }), { cids: [7], issue: null });
  });

  test("no row, null or an empty list → none, without an issue", () => {
    assert.deepEqual(parseConsultantOfMonth(undefined), { cids: [], issue: null });
    assert.deepEqual(parseConsultantOfMonth(null), { cids: [], issue: null });
    assert.deepEqual(parseConsultantOfMonth({ cids: [] }), { cids: [], issue: null });
  });

  test("anything else → none, with an issue", () => {
    const bad = [
      {}, { cid: "7" }, { cid: 0 }, { cid: -3 }, { cid: 1.5 }, 7, "7", [], [7],
      { cids: 7 }, { cids: ["7"] }, { cids: [0] }, { cids: [7, 1.5] }, { cids: [1, 2, 3, 4, 5, 6] },
    ];
    for (const value of bad) {
      const out = parseConsultantOfMonth(value);
      assert.deepEqual(out.cids, [], JSON.stringify(value));
      assert.ok(out.issue, JSON.stringify(value));
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("the cached getter", () => {
  test("the chosen published platform consultants → their cids in the stored order, tagged with the setting and each", async () => {
    world.value = { cids: [8, 7] };
    assert.deepEqual(await getConsultantOfMonthCids(), [8, 7]);
    assert.deepEqual(world.tags, ["consultant-of-month", "consultant:8", "consultant:7"]);
    assert.deepEqual(world.consultantWheres, [
      { cid: { in: [8, 7] }, centerId: null, status: true, statusA: "PUBLISHED", approved: "APPROVED" },
    ]);
  });

  test("the older { cid } → that one", async () => {
    world.value = { cid: 7 };
    assert.deepEqual(await getConsultantOfMonthCids(), [7]);
    assert.deepEqual(world.tags, ["consultant-of-month", "consultant:7"]);
  });

  test("unpublished, unapproved, a center consultant or missing → left out (the others stay)", async () => {
    // the where filters them out (the recorder only answers published platform consultants)
    world.value = { cids: [9, 7] };
    assert.deepEqual(await getConsultantOfMonthCids(), [7]);
    // still tagged with 9: publishing him again refreshes the list
    assert.deepEqual(world.tags, ["consultant-of-month", "consultant:9", "consultant:7"]);
    world.value = { cid: 9 };
    assert.deepEqual(await getConsultantOfMonthCids(), []);
  });

  test("empty or invalid → none, with no consultant query", async () => {
    for (const value of [undefined, null, { cids: [] }, { cid: "7" }, { cid: 0 }, { cids: [1, 2, 3, 4, 5, 6] }]) {
      world.value = value;
      world.consultantWheres = [];
      assert.deepEqual(await getConsultantOfMonthCids(), []);
      assert.equal(world.consultantWheres.length, 0);
    }
  });

  test("a database error → none (not thrown)", async () => {
    world.fail = true;
    assert.deepEqual(await getConsultantOfMonthCids(), []);
  });

  test("cached: the loader is a \"use cache\" function with the consultant-of-month tag", () => {
    const source = fs.readFileSync(path.join(process.cwd(), "data/consultant-of-month.ts"), "utf8");
    assert.match(source, /const loadConsultantsOfMonth = async \(\): Promise<number\[\]> => \{\s+"use cache";\s+cacheTag\(CONSULTANT_OF_MONTH_TAG\);/);
    assert.match(source, /^import "server-only";/);
  });
});

// ---------------------------------------------------------------------------------------------
describe("the label", () => {
  const badge = (chosen: number[] | "none", cid: number) =>
    renderToStaticMarkup(
      chosen === "none"
        ? React.createElement(ConsultantOfMonthBadge, { cid })
        : React.createElement(ConsultantOfMonthContextProvider, { cids: chosen }, React.createElement(ConsultantOfMonthBadge, { cid })),
    );

  test("shown on each chosen consultant only", () => {
    assert.ok(badge([7], 7).includes(LABEL));
    assert.ok(badge([7], 7).includes("<svg"));
    assert.equal(badge([7], 8), "");
    assert.ok(badge([8, 7, 3], 7).includes(LABEL));
    assert.ok(badge([8, 7, 3], 8).includes(LABEL));
    assert.equal(badge([8, 7, 3], 9), "");
  });

  test("nothing when empty, or without a provider", () => {
    assert.equal(badge([], 7), "");
    assert.equal(badge("none", 7), "");
  });

  test("inside the grid card: only his card gets it", () => {
    const consultant = (cid: number) =>
      ({ cid, name: "x", image: null, gender: "MALE", category: "FAMILY", rate: 0, years: 2, review_count: 0 }) as any;
    const card = (chosen: number[], cid: number) =>
      renderToStaticMarkup(
        React.createElement(ConsultantOfMonthContextProvider, { cids: chosen }, React.createElement(ConsultantGridCard, { consultant: consultant(cid) })),
      );
    assert.ok(card([7], 7).includes(LABEL));
    assert.ok(card([3, 7], 7).includes(LABEL));
    assert.ok(!card([7], 8).includes(LABEL));
    assert.ok(!card([], 7).includes(LABEL));
    // with no choice, his card is the same markup as with others chosen
    assert.equal(card([], 8), card([7, 3], 8));
  });
});
