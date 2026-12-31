/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// guest browsing in the app: five reads answer without a session (the viewer's own fields empty),
// still behind the app secret, and the article writes still ask for one. the real routes and session
// helpers; better auth, the account state and the data functions are recorders
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const world = {
  session: null as { user: { id: string; name: string } } | null,
  deleted: false,
  viewers: [] as (string | null)[],
  writes: [] as string[],
};

stubModule("@/lib/auth/mobile-auth", { mobileAuth: { api: { getSession: async () => world.session } } });
stubModule("@/data/account-state", { isAccountDeleted: async () => world.deleted });
stubModule("@/data/consultant-of-month", { getConsultantOfMonthCids: async () => [] });
stubModule("@/data/consultant", {
  getConsultant: async (cid: number, userId: string | null) => {
    world.viewers.push(userId);
    return { cid, name: "c", isFavorite: userId === "user-1" };
  },
});
stubModule("@/data/mobile/next-slots", { getNextSlots: async () => [{ cid: 7, date: "2027-01-01", time: "16:00" }] });
stubModule("@/data/mobile/articles", { getMobileArticles: async () => ({ items: [], page: 1, pages: 1 }) });
stubModule("@/data/article", {
  getArticleByAid: async (aid: number) => ({
    aid, title: "t", article: "<p>x</p>", image: null, category: "FAMILY", created_at: new Date(0),
    read: 1, specialties: [], faqs: [], consultant: null, consultantId: null,
  }),
  getArticleLikes: async (_aid: number, userId: string | null) => {
    world.viewers.push(userId);
    return { count: 3, liked: userId === "user-1" };
  },
  incrementArticleRead: async () => {},
  getArticleComments: async () => [],
  addArticleComment: async () => {
    world.writes.push("comment");
    return { success: true };
  },
  toggleArticleLike: async () => {
    world.writes.push("like");
    return { success: true };
  },
});
stubModule("@/lib/rate-limit", { rateLimit: async () => true });
const server = require("next/server");
stubModule("next/server", { ...server, NextRequest: server.NextRequest, NextResponse: server.NextResponse, after: () => {} });

const profile = require("@/app/api/mobile/consultants/consultant/route");
const slots = require("@/app/api/mobile/consultants/next-slots/route");
const articles = require("@/app/api/mobile/articles/route");
const article = require("@/app/api/mobile/articles/[aid]/route");
const comments = require("@/app/api/mobile/articles/[aid]/comments/route");
const like = require("@/app/api/mobile/articles/[aid]/like/route");

process.env.APP_SECRET = "guest-test";

const call = (handler: any, path: string, { secret = "guest-test", method = "GET", body }: any = {}) =>
  handler(
    new NextRequest(`https://x/api/mobile/${path}`, {
      method,
      headers: { ...(secret ? { "x-app-secret": secret } : {}), "x-session-token": "t" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }) as any,
    { params: Promise.resolve({ aid: "5" }) },
  );

const READS: [string, any, string][] = [
  ["consultants/consultant", profile.GET, "consultants/consultant?cid=7"],
  ["consultants/next-slots", slots.GET, "consultants/next-slots?cids=7"],
  ["articles", articles.GET, "articles"],
  ["articles/{aid}", article.GET, "articles/5"],
  ["articles/{aid}/comments", comments.GET, "articles/5/comments"],
];

beforeEach(() => {
  world.session = null;
  world.deleted = false;
  world.viewers = [];
  world.writes = [];
});

describe("the five guest reads", () => {
  for (const [name, handler, path] of READS) {
    test(`${name}: 200 without a session, 401 without the app secret`, async () => {
      assert.equal((await call(handler, path)).status, 200);
      assert.equal((await call(handler, path, { secret: null })).status, 401);
      assert.equal((await call(handler, path, { secret: "wrong" })).status, 401);
    });
  }

  test("a guest's own fields are empty, a member's are theirs", async () => {
    assert.equal((await (await call(profile.GET, "consultants/consultant?cid=7")).json()).isFavorite, false);
    assert.deepEqual((await (await call(article.GET, "articles/5")).json()).likes, { count: 3, liked: false });
    assert.deepEqual(world.viewers, [null, null]);

    world.session = { user: { id: "user-1", name: "n" } };
    assert.equal((await (await call(profile.GET, "consultants/consultant?cid=7")).json()).isFavorite, true);
    assert.equal((await (await call(article.GET, "articles/5")).json()).likes.liked, true);
  });

  test("a deleted account's session reads as a guest", async () => {
    world.session = { user: { id: "user-1", name: "n" } };
    world.deleted = true;
    assert.equal((await call(article.GET, "articles/5")).status, 200);
    assert.deepEqual(world.viewers, [null]);
  });
});

test("the article writes still ask for a session", async () => {
  const body = { comment: "تعليق طويل", rate: 5 };
  assert.equal((await call(comments.POST, "articles/5/comments", { method: "POST", body })).status, 401);
  assert.equal((await call(like.POST, "articles/5/like", { method: "POST" })).status, 401);
  assert.deepEqual(world.writes, []);
});
