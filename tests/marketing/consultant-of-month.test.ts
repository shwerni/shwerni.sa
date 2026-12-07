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
  published: new Set<number>([7]),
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
    findFirst: async ({ where }: any) => {
      world.consultantWheres.push(where);
      const ok =
        where.centerId === null && where.status === true && where.statusA === "PUBLISHED" &&
        where.approved === "APPROVED" && world.published.has(where.cid);
      return ok ? { cid: where.cid } : null;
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
const { getConsultantOfMonthCid } = require("@/data/consultant-of-month");
const { ConsultantOfMonthBadge, ConsultantOfMonthContextProvider } = require("@/components/clients/shared/consultant-of-month");
const { ConsultantGridCard } = require("@/components/clients/shared/consultant-grid-card");

const LABEL = "مستشار الشهر";

beforeEach(() => {
  world.value = undefined;
  world.published = new Set([7]);
  world.settingReads = 0;
  world.consultantWheres = [];
  world.tags = [];
  world.fail = false;
});

// ---------------------------------------------------------------------------------------------
describe("the setting's value", () => {
  test("{ cid: 7 } → 7", () => {
    assert.deepEqual(parseConsultantOfMonth({ cid: 7 }), { cid: 7, issue: null });
  });

  test("no row or null → none, without an issue", () => {
    assert.deepEqual(parseConsultantOfMonth(undefined), { cid: null, issue: null });
    assert.deepEqual(parseConsultantOfMonth(null), { cid: null, issue: null });
  });

  test("anything else → none, with an issue", () => {
    for (const bad of [{}, { cid: "7" }, { cid: 0 }, { cid: -3 }, { cid: 1.5 }, 7, "7", []]) {
      const out = parseConsultantOfMonth(bad);
      assert.equal(out.cid, null, JSON.stringify(bad));
      assert.ok(out.issue, JSON.stringify(bad));
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("the cached getter", () => {
  test("the chosen published platform consultant → his cid, tagged with the setting and him", async () => {
    world.value = { cid: 7 };
    assert.equal(await getConsultantOfMonthCid(), 7);
    assert.deepEqual(world.tags, ["consultant-of-month", "consultant:7"]);
    assert.deepEqual(world.consultantWheres, [
      { cid: 7, centerId: null, status: true, statusA: "PUBLISHED", approved: "APPROVED" },
    ]);
  });

  test("unpublished, unapproved, a center consultant or missing → none", async () => {
    // the where filters them out (the recorder only answers published platform consultants)
    world.value = { cid: 9 };
    assert.equal(await getConsultantOfMonthCid(), null);
    assert.equal(world.consultantWheres.length, 1);
  });

  test("empty or invalid → none, with no consultant query", async () => {
    for (const value of [undefined, null, { cid: "7" }, { cid: 0 }]) {
      world.value = value;
      world.consultantWheres = [];
      assert.equal(await getConsultantOfMonthCid(), null);
      assert.equal(world.consultantWheres.length, 0);
    }
  });

  test("a database error → none (not thrown)", async () => {
    world.fail = true;
    assert.equal(await getConsultantOfMonthCid(), null);
  });

  test("cached: the loader is a \"use cache\" function with the consultant-of-month tag", () => {
    const source = fs.readFileSync(path.join(process.cwd(), "data/consultant-of-month.ts"), "utf8");
    assert.match(source, /const loadConsultantOfMonth = async \(\): Promise<number \| null> => \{\s+"use cache";\s+cacheTag\(CONSULTANT_OF_MONTH_TAG\);/);
    assert.match(source, /^import "server-only";/);
  });
});

// ---------------------------------------------------------------------------------------------
describe("the label", () => {
  const badge = (chosen: number | null | "none", cid: number) =>
    renderToStaticMarkup(
      chosen === "none"
        ? React.createElement(ConsultantOfMonthBadge, { cid })
        : React.createElement(ConsultantOfMonthContextProvider, { cid: chosen }, React.createElement(ConsultantOfMonthBadge, { cid })),
    );

  test("shown on the chosen consultant only", () => {
    assert.ok(badge(7, 7).includes(LABEL));
    assert.ok(badge(7, 7).includes("<svg"));
    assert.equal(badge(7, 8), "");
  });

  test("nothing when empty, or without a provider", () => {
    assert.equal(badge(null, 7), "");
    assert.equal(badge("none", 7), "");
  });

  test("inside the grid card: only his card gets it", () => {
    const consultant = (cid: number) =>
      ({ cid, name: "x", image: null, gender: "MALE", category: "FAMILY", rate: 0, years: 2, review_count: 0 }) as any;
    const card = (chosen: number | null, cid: number) =>
      renderToStaticMarkup(
        React.createElement(ConsultantOfMonthContextProvider, { cid: chosen }, React.createElement(ConsultantGridCard, { consultant: consultant(cid) })),
      );
    assert.ok(card(7, 7).includes(LABEL));
    assert.ok(!card(7, 8).includes(LABEL));
    assert.ok(!card(null, 7).includes(LABEL));
    // with no choice, his card is the same markup as with someone else chosen
    assert.equal(card(null, 8), card(7, 8));
  });
});
