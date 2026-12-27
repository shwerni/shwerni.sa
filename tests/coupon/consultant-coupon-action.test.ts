/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the consultant's coupon action (actions/site.ts createConsultantsCoupon): the session's own cid,
// never the one sent, and the form's rules (consultantCouponRules) checked on the server, so a
// direct call can't create what the form refuses
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const world = { cid: 7 as number | null, created: [] as any[][] };

// the database is never reached: the data function is a stand-in
const noop = async () => undefined;
stubModule("@/lib/database/db", new Proxy({}, { get: (_t, k) => (k === "__esModule" ? false : new Proxy({}, { get: () => noop })) }));
stubModule("@/data/coupon", {
  createConsultantsCoupon: async (...args: any[]) => (world.created.push(args), { code: args[1] }),
  deleteConsultantsCoupon: noop,
  getCouponByCode: noop,
});
stubModule("@/lib/auth/guards", {
  ownConsultantCid: async () => world.cid,
  sessionUser: async () => null,
  isConsultant: async () => false,
});
stubModule("@/lib/bot-protection", { checkHuman: async () => true });

const { createConsultantsCoupon } = require("@/actions/site");

beforeEach(() => {
  world.cid = 7;
  world.created = [];
});

// the form's call: code, discount, limits, start, end, public
const FORM = ["SH2025", 20, 5, "2026-12-27", "2027-01-10", true] as const;

test("createConsultantsCoupon: the form's rules on the server, the session's cid", async () => {
  // a valid call is passed on exactly, with the session cid (not the sent 999)
  assert.deepEqual(await createConsultantsCoupon(999, ...FORM), { code: "SH2025" });
  assert.deepEqual(world.created, [[7, ...FORM]]);
  // the edges the form allows (50%, a limit of 1, an iso start, no end date): still created
  assert.ok(await createConsultantsCoupon(999, "AB12CD", 50, 1, "2026-12-27T09:00:00.000Z", null, false));
  assert.equal(world.created.length, 2);

  // what the form refuses: nothing created
  world.created = [];
  for (const [name, args] of [
    ["discount over 50", ["SH2025", 51, 5, "2026-12-27", null, true]],
    ["discount 0", ["SH2025", 0, 5, "2026-12-27", null, true]],
    ["discount as text", ["SH2025", "20", 5, "2026-12-27", null, true]],
    ["short code", ["SH20", 20, 5, "2026-12-27", null, true]],
    ["long code", ["SH20255", 20, 5, "2026-12-27", null, true]],
    ["negative limits", ["SH2025", 20, -3, "2026-12-27", null, true]],
    ["limits as text", ["SH2025", 20, "0", "2026-12-27", null, true]],
    ["bad start", ["SH2025", 20, 5, "not a date", null, true]],
    ["bad end", ["SH2025", 20, 5, "2026-12-27", "soon", true]],
    ["missing start", ["SH2025", 20, 5, undefined, null, true]],
    ["visibility as text", ["SH2025", 20, 5, "2026-12-27", null, "PUBLIC"]],
  ] as const) {
    assert.equal(await createConsultantsCoupon(7, ...args), null, name);
  }
  assert.equal(world.created.length, 0);

  // not a consultant: nothing created
  world.cid = null;
  assert.equal(await createConsultantsCoupon(7, ...FORM), null);
  assert.equal(world.created.length, 0);
});

test("createConsultantsCoupon: unlimited (limit 0) and no end date (null) are accepted and passed on", async () => {
  // the form's "استخدام بدون حدود" sends 0, "بدون تاريخ انتهاء" sends null
  assert.ok(await createConsultantsCoupon(999, "SH2025", 20, 0, "2026-12-27", "2027-01-10", true));
  assert.ok(await createConsultantsCoupon(999, "SH2026", 20, 5, "2026-12-27", null, true));
  assert.ok(await createConsultantsCoupon(999, "SH2027", 20, 0, "2026-12-27", null, false));
  assert.deepEqual(world.created, [
    [7, "SH2025", 20, 0, "2026-12-27", "2027-01-10", true],
    [7, "SH2026", 20, 5, "2026-12-27", null, true],
    [7, "SH2027", 20, 0, "2026-12-27", null, false],
  ]);
});

test("createConsultantsCoupon: the code is saved trimmed and upper case, the way checkout reads it", async () => {
  // typed in lower case, with spaces around, or pasted with an rtl mark: stored in capitals
  assert.ok(await createConsultantsCoupon(999, "sh2025", 20, 5, "2026-12-27", null, true));
  assert.ok(await createConsultantsCoupon(999, "  Ab12cD ", 20, 5, "2026-12-27", null, true));
  assert.ok(await createConsultantsCoupon(999, "\u200Fsave20", 20, 5, "2026-12-27", null, true));
  assert.deepEqual(
    world.created.map((args) => args[1]),
    ["SH2025", "AB12CD", "SAVE20"],
  );

  // the length is checked after the trim: still 6 characters, and a code that isn't text is refused
  world.created = [];
  assert.equal(await createConsultantsCoupon(7, " sh20 ", 20, 5, "2026-12-27", null, true), null);
  assert.equal(await createConsultantsCoupon(7, 202512, 20, 5, "2026-12-27", null, true), null);
  assert.equal(world.created.length, 0);
});

test("consultantCouponRules: gives back the normalized code", () => {
  const { consultantCouponRules } = require("@/schemas/consultant");
  const parsed = consultantCouponRules.safeParse({ code: " eval20 ", discount: 20, limits: 0, starts_at: new Date(), expires_at: null });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.code, "EVAL20");
});
