/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: the exposure counts (getAgentRecentShows, data/ai-agent/consultants.ts, and
// recentShows, lib/ai-agent/recommend.ts) with the prisma client stubbed. the query reads only the
// cids of the shown cards of saved search replies in the window, never a message's text or owner;
// the counts are cached per instance and a failed read counts as none
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const world = {
  raw: [] as { sql: string; values: unknown[] }[],
  rows: [] as { cid: number; shows: number }[],
  fail: false,
};

const db: any = {
  $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
    world.raw.push({ sql: strings.join("?"), values });
    if (world.fail) throw new Error("db down");
    return world.rows;
  },
};

stubModule("@/lib/database/db", { __esModule: true, default: db });

const { getAgentRecentShows } = require("@/data/ai-agent/consultants");
const { clearRecentShows, recentShows } = require("@/lib/ai-agent/recommend");
const { EXPOSURE_CACHE_MINUTES, EXPOSURE_DAYS, VISIBLE_CONSULTANT_CARDS } = require("@/constants/ai-agent/limits");

beforeEach(() => {
  world.raw = [];
  world.rows = [];
  world.fail = false;
  clearRecentShows();
});

describe("getAgentRecentShows", () => {
  test("counts the cids of the shown cards of saved assistant search replies in the window", async () => {
    await getAgentRecentShows(3, 3);
    const { sql, values } = world.raw[0];
    assert.match(sql, /SELECT \(c\.card->>'cid'\)::int AS cid, COUNT\(\*\)::int AS shows/);
    assert.match(sql, /FROM "ai_agent_messages" m/);
    assert.match(sql, /m\.role = 'ASSISTANT'::"AiAgentRole"/);
    assert.match(sql, /p\.part->>'type' = 'tool-searchConsultants'/);
    assert.match(sql, /m\."createdAt" >= now\(\) - make_interval\(days => \?::int\)/);
    assert.match(sql, /c\.n <= \?::int/);
    assert.deepEqual(values, [3, 3]);
  });

  test("never reads a message's text, its conversation or its owner", async () => {
    await getAgentRecentShows(3, 3);
    const { sql } = world.raw[0];
    for (const field of ["text", "conversationId", "userId", "guestKey", "ai_agent_conversations"]) {
      assert.ok(!sql.includes(field), field);
    }
  });
});

describe("recentShows", () => {
  test("reads the window and the shown cards once per cache period", async () => {
    world.rows = [{ cid: 7, shows: 12 }];
    const t = 1_000_000;
    assert.equal((await recentShows(t)).get(7), 12);
    assert.deepEqual(world.raw[0].values, [EXPOSURE_DAYS, VISIBLE_CONSULTANT_CARDS]);
    await recentShows(t + 60_000);
    assert.equal(world.raw.length, 1);
    await recentShows(t + EXPOSURE_CACHE_MINUTES * 60_000);
    assert.equal(world.raw.length, 2);
  });

  test("a failed read counts as none", async () => {
    world.fail = true;
    assert.equal((await recentShows()).size, 0);
  });
});
