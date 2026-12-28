/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// the /coupons page (getCoupons, data/coupon.ts) and the agent's getActiveOffers
// (getAgentCoupons, data/ai-agent/offers.ts) read coupons with one consultant rule:
// bookableConsultantWhere (lib/booking/bookable-consultant.ts), the same object, so their counts
// can't drift apart. coupons of a consultant who can't be booked (inactive, hidden, on hold,
// flagged, rejected or a center's) are on neither
import { test } from "node:test";
import assert from "node:assert/strict";

// every coupon read's where, recorded
const wheres: any[] = [];
const coupon = {
  findMany: async (args: any) => {
    wheres.push(args.where);
    return [];
  },
  count: async (args: any) => {
    wheres.push(args.where);
    return 0;
  },
};
stubModule("@/lib/database/db", { __esModule: true, default: { coupon }, prismaAll: { coupon } });

const { getCoupons } = require("@/data/coupon");
const { getAgentCoupons } = require("@/data/ai-agent/offers");
const { bookableConsultantWhere } = require("@/lib/booking/bookable-consultant");

test("the page and the agent use the same bookable-consultant rule object", async () => {
  // the rule itself: active, published, approved, not a center's
  assert.deepEqual(bookableConsultantWhere, {
    status: true,
    statusA: "PUBLISHED",
    approved: "APPROVED",
    centerId: null,
  });

  // the page without a search: platform-wide, or a bookable consultant's (the very same object)
  await getCoupons(1, "");
  const page = wheres.splice(0);
  assert.equal(page.length, 2);
  for (const where of page) {
    const [consultantRule] = where.AND;
    assert.deepEqual(consultantRule.OR[0], { consultantId: null });
    assert.equal(consultantRule.OR[1].consultant.is, bookableConsultantWhere);
  }

  // the page with a search: a bookable consultant with that name only
  await getCoupons(1, "سارة");
  const searched = wheres.splice(0);
  for (const where of searched) {
    const { is } = where.AND[0].consultant;
    assert.deepEqual(is, { ...bookableConsultantWhere, name: { contains: "سارة", mode: "insensitive" } });
  }

  // the agent: the same rule on the consultants' coupons (count and list)
  await getAgentCoupons(5);
  const agent = wheres.splice(0).filter((w) => w.consultantId !== null);
  assert.equal(agent.length, 2);
  for (const where of agent) assert.deepEqual(where.consultant.is, bookableConsultantWhere);
});
