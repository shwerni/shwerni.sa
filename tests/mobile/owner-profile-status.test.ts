/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// PATCH /api/mobile/owner/profile and the consultant's state. Consultant.status is the consultant's
// own show / hide switch (PATCH /owner/profile/visibility); the admin's review is `approved`. an app
// edit leaves both as they are: a pending owner stays pending, a hidden profile stays hidden. the
// real route and handler; the database, the settings and the session are recorders
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

type Row = {
  cid: number; userId: string; name: string; approved: string; statusA: string; status: boolean;
  centerId: number | null; cost30: number; cost45: number; cost60: number; costs: unknown; durations: number[];
};

const world = { row: null as Row | null, writes: [] as any[] };

const row = (over: Partial<Row> = {}): Row => ({
  cid: 7, userId: "user-1", name: "مستشار تجربة", approved: "PENDING", statusA: "HOLD", status: true,
  centerId: null, cost30: 150, cost45: 200, cost60: 250, costs: {}, durations: [], ...over,
});

const consultantDb = {
  findUnique: async () => (world.row ? { ...world.row, packages: [] } : null),
  update: async ({ data }: any) => {
    world.writes.push({ op: "update", data });
    // undefined leaves a column as it is, like prisma
    const changed = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
    world.row = { ...world.row!, ...changed };
    return world.row;
  },
  create: async ({ data }: any) => ({ cid: 8, centerId: null, ...data }),
};
const tx = { consultant: consultantDb, bankAccount: { findUnique: async () => null, upsert: async () => ({}) } };
const db: any = { consultant: consultantDb, $transaction: async (fn: any) => fn(tx), bankAccount: tx.bankAccount };

const settings = {
  catalog: [{ minutes: 30, min: 120 }, { minutes: 45, min: 155 }, { minutes: 60, min: 175 }],
  defaultDurations: [30, 60],
  maxPackageDiscountPercent: 40,
  daftraDefaultProductId: null,
};

stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/data/admin/settings/pricing", { getPricingSettings: async () => structuredClone(settings) });
stubModule("@/data/admin/settings/finance", { getTaxCommission: async () => ({ commission: 60, tax: 15 }), getFinanceConfig: async () => null });
stubModule("@/data/blocked", { CheckIsBlocked: async () => false });
// the ai review would publish an approved owner's edit; off here, so the edit goes to review
stubModule("@/lib/api/ai/ai", { aiAcceptOwners: async () => false });
stubModule("@/lib/api/telegram/templates/owner", { sendReviewerNotification: async () => undefined });
stubModule("next/cache", { revalidateTag: () => undefined, revalidatePath: () => undefined, cacheTag: () => undefined, cacheLife: () => undefined });
stubModule("@/lib/auth/require-approved-owner", { requireMobileOwner: async () => ({ id: "user-1" }), requireApprovedOwner: async () => ({ id: "user-1", cid: 7 }) });
stubModule("@/data/consultant", {
  getOwnerbyAuthor: async () => (world.row ? { ...world.row } : null),
  getOwnerApprovalByUser: async () => (world.row ? { approved: world.row.approved, cid: world.row.cid } : null),
});

// a valid saudi iban (bank 80) with its mod-97 check digits
const IBAN = (() => {
  const bban = "80" + "000000608010167519";
  const digits = (bban + "SA00").replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let mod = 0;
  for (const d of digits) mod = (mod * 10 + Number(d)) % 97;
  return `SA${String(98 - mod).padStart(2, "0")}${bban}`;
})();

stubModule("@/data/mobile/owner-profile", {
  getOwnerProfileRow: async () =>
    world.row ? { ...world.row, created_at: new Date("2024-01-01"), bankAccount: { holderName: "صاحب الحساب", iban: IBAN, bankCode: "80" } } : null,
  ownsUploads: async () => true,
  getOwnerPhone: async () => "966500000000",
  ownerRowExists: async () => !!world.row,
  toOwnerProfile: (r: any) => ({ cid: r.cid }),
});

const profileRoute = require("@/app/api/mobile/owner/profile/route");
const { saveConsultant } = require("@/handlers/conusltant/owner/profile");

process.env.APP_SECRET = "test-app-secret";
const patch = () =>
  profileRoute.PATCH(
    new Request("https://shwerni.test/api/mobile/owner/profile", {
      method: "PATCH",
      body: JSON.stringify({
        name: "مستشار تجربة", title: "مستشار أسري معتمد", category: "FAMILY", gender: "MALE",
        nabout: "نبذة قصيرة عن المستشار", neducation: ["بكالوريوس علم النفس"], nexperiences: ["خبرة عشر سنوات"],
        preference: "BOTH", years: 10, image: "https://x/i.png", cv: "https://x/cv.pdf", edu: "https://x/edu.pdf", cert: "",
        costs: { 30: 150, 60: 250 },
      }),
      headers: { "content-type": "application/json", "x-app-secret": "test-app-secret" },
    }) as any,
    { params: Promise.resolve({}) },
  );

const lastUpdate = () => world.writes.filter((w) => w.op === "update").at(-1)?.data;

beforeEach(() => {
  world.row = row();
  world.writes = [];
});

describe("PATCH /owner/profile keeps the consultant's state", () => {
  test("a pending owner stays pending after an edit", async () => {
    const res = await patch();
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { approval: "PENDING", cid: 7 });

    const data = lastUpdate();
    assert.equal("approved" in data, false, "the edit never writes the approval");
    assert.equal(data.status, undefined, "the edit leaves the visibility switch as it is");
    assert.equal(world.row!.approved, "PENDING");
    assert.equal(world.row!.statusA, "HOLD");
  });

  test("a hidden pending owner stays hidden", async () => {
    world.row = row({ status: false });
    const res = await patch();
    assert.equal(res.status, 200);
    assert.equal(world.row!.status, false);
    assert.equal(world.row!.approved, "PENDING");
  });

  test("an approved owner who hid the profile stays hidden and approved (the edit goes to review)", async () => {
    world.row = row({ approved: "APPROVED", statusA: "PUBLISHED", status: false });
    const res = await patch();
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { approval: "APPROVED", cid: 7 });
    assert.equal(world.row!.status, false);
    assert.equal(world.row!.approved, "APPROVED");
    // the website's review-on-edit rule, unchanged: not accepted by the ai → HOLD
    assert.equal(world.row!.statusA, "HOLD");
  });

  test("the website's save is unchanged: an edit turns the profile visible again", async () => {
    world.row = row({ status: false });
    const result = await saveConsultant(
      "user-1", "966500000000",
      { name: "مستشار تجربة", title: "مستشار أسري معتمد", category: "FAMILY", gender: "MALE", costs: { 30: 150, 60: 250 },
        nabout: "نبذة قصيرة عن المستشار", neducation: ["بكالوريوس علم النفس"], nexperiences: ["خبرة عشر سنوات"], preference: "BOTH" },
      "", "https://x/cv.pdf", "https://x/edu.pdf", "",
      "نبذة قصيرة عن المستشار", ["خبرة عشر سنوات"], ["بكالوريوس علم النفس"], "BOTH", new Date("2015-01-01").toISOString(),
      { holderName: "صاحب الحساب", holderNameEn: "Test Person", iban: IBAN },
    );
    assert.equal(result.state, true);
    assert.equal(lastUpdate().status, true);
    assert.equal(world.row!.approved, "PENDING");
  });
});
