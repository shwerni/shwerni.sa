/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// consultant of the month in the app: consultantOfMonth on the consultant objects of the 4 app routes
// (home list, paginated list, profile, online). the real routes (through the app-secret check);
// the data functions and the cached getter are recorders
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

const world = { month: null as number | null };

const card = (cid: number) => ({ cid, name: `c${cid}`, title: "t", image: null, category: "FAMILY", rate: 4, gender: "MALE", cost30: 150, created_at: new Date(0), reviews: 1, years: 2, specialties: [] });

stubModule("@/data/consultant-of-month", { getConsultantOfMonthCid: async () => world.month });
stubModule("@/data/consultant", {
  getPuslishedConsultantsForHome: async () => [card(7), card(8)],
  getConsultants: async () => ({ items: [card(7), card(8)], total: 2, pages: 1, page: 1 }),
  getConsultant: async (cid: number) => (cid === 7 || cid === 8 ? card(cid) : null),
});
stubModule("@/data/online", { getConsultantsOnline: async () => [{ ...card(7), userId: "u7" }, { ...card(8), userId: "u8" }] });
stubModule("@/lib/api/realtime/internal", { getRealtimeOnlineIds: async () => ["u7", "u8"] });
stubModule("@/lib/auth/require-mobile-user", { requireMobileUser: async () => ({ id: "user-1" }) });

const home = require("@/app/api/mobile/consultants/route");
const list = require("@/app/api/mobile/consultants/list/route");
const profile = require("@/app/api/mobile/consultants/consultant/route");
const online = require("@/app/api/mobile/online/route");

process.env.APP_SECRET = "month-test";
const call = async (route: any, url: string) => {
  const res = await route.GET(
    new NextRequest(`https://x${url}`, { headers: { "x-app-secret": "month-test" } }) as any,
    { params: Promise.resolve({}) },
  );
  assert.equal(res.status, 200);
  return res.json();
};
// cid → consultantOfMonth of every consultant object a route returns
const flags = async () => ({
  home: (await call(home, "/api/mobile/consultants")).map((c: any) => [c.cid, c.consultantOfMonth]),
  list: (await call(list, "/api/mobile/consultants/list")).items.map((c: any) => [c.cid, c.consultantOfMonth]),
  profile7: (await call(profile, "/api/mobile/consultants/consultant?cid=7")).consultantOfMonth,
  profile8: (await call(profile, "/api/mobile/consultants/consultant?cid=8")).consultantOfMonth,
  online: (await call(online, "/api/mobile/online")).consultants.map((c: any) => [c.cid, c.consultantOfMonth]),
});

beforeEach(() => {
  world.month = null;
});

test("the chosen consultant is true in all 4 routes, everyone else false", async () => {
  world.month = 7;
  assert.deepEqual(await flags(), {
    home: [[7, true], [8, false]],
    list: [[7, true], [8, false]],
    profile7: true,
    profile8: false,
    online: [[7, true], [8, false]],
  });
});

test("no consultant of the month: false for everyone", async () => {
  assert.deepEqual(await flags(), {
    home: [[7, false], [8, false]],
    list: [[7, false], [8, false]],
    profile7: false,
    profile8: false,
    online: [[7, false], [8, false]],
  });
});

test("the online route still never sends the consultant's user id", async () => {
  world.month = 7;
  const body = await call(online, "/api/mobile/online");
  assert.ok(body.consultants.every((c: any) => !("userId" in c)));
});
