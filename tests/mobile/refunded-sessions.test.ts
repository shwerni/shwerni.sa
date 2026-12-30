/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// refunded sessions: GET /api/mobile/account/sessions (a refunded meeting that hasn't happened is
// cancelled, one that happened stays completed, each meeting says whether it's refunded), the app's
// room token (POST /api/mobile/room and /api/mobile/room/{mid}: 403 with an arabic message) and the
// website's meeting page (no room link). the real routes, page and data; the database is a fake
// that evaluates the queries' where clauses, the session and livekit are stand-ins
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

type Row = {
  mid: string; date: string; time: string; duration: string; session: number; done: boolean;
  blocked: boolean; orderId: number;
  participants: { attended: boolean }[];
  orders: any;
};

const world = {
  user: { id: "u-client", role: "USER" } as any,
  meetings: [] as Row[],
  viewer: { side: "client", participant: "p-client", role: "USER" } as any,
};

// prisma's where, for the fields these queries use
const matchWhere = (row: any, where: any): boolean =>
  Object.entries(where ?? {}).every(([key, cond]: [string, any]) => {
    if (key === "OR") return cond.some((c: any) => matchWhere(row, c));
    if (key === "AND") return cond.every((c: any) => matchWhere(row, c));
    if (key === "NOT") return !matchWhere(row, cond);
    const value = row?.[key];
    if (Array.isArray(value)) {
      return (
        (!cond.some || value.some((v: any) => matchWhere(v, cond.some))) &&
        (!cond.every || value.every((v: any) => matchWhere(v, cond.every)))
      );
    }
    if (cond !== null && typeof cond === "object") {
      if ("in" in cond) return cond.in.includes(value);
      if ("notIn" in cond) return !cond.notIn.includes(value);
      if ("not" in cond) return value !== cond.not;
      return value != null && matchWhere(value, cond);
    }
    return value === cond;
  });

const db: any = {
  meeting: {
    findMany: async ({ where, take }: any) => world.meetings.filter((m) => matchWhere(m, where)).slice(0, take),
    findUnique: async ({ where }: any) => world.meetings.find((m) => m.mid === where.mid) ?? null,
  },
  room: {
    upsert: async ({ where }: any) => {
      const meeting = world.meetings.find((m) => m.mid === where.meetingId);
      return { roomName: where.meetingId, url: null, meeting: { orderId: meeting?.orderId, session: meeting?.session } };
    },
  },
  participant: { upsert: async () => ({}) },
  // the meeting page's purchase event (data/purchase-event.ts): no fresh instant order here
  order: { count: async () => 0 },
};

stubModule("@/lib/database/db", { __esModule: true, default: db, prismaAll: db });
stubModule("@/lib/auth/require-mobile-user", { requireMobileUser: async () => world.user });
stubModule("livekit-server-sdk", {
  AccessToken: class {
    addGrant() {}
    async toJwt() {
      return "jwt";
    }
  },
  TrackSource: { MICROPHONE: "microphone" },
});
// the website's meeting page: who opens it, and what it renders
const Error404 = () => null;
const Meetings = () => null;
stubModule("@/handlers/meetings/meeting-access", { meetingViewer: async () => world.viewer });
stubModule("@/handlers/clients/payment-view", { orderPaymentForViewer: async () => null });
stubModule("@/components/shared/error-404", { __esModule: true, default: Error404 });
stubModule("@/components/clients/meetings", { __esModule: true, default: Meetings });

const sessionsRoute = require("@/app/api/mobile/account/sessions/route");
const roomRoute = require("@/app/api/mobile/room/route");
const roomMidRoute = require("@/app/api/mobile/room/[mid]/route");
const meetingPage = require("@/app/(pages)/(site)/(features)/meetings/[mid]/page");

process.env.APP_SECRET = "test-app-secret";
const headers = { "x-app-secret": "test-app-secret", "x-session-token": "t" };

// a meeting of the client's own single-session order
const meeting = (mid: string, payment: string, over: Partial<Row> = {}) => {
  const row: Row = {
    mid, date: "2026-12-25", time: "18:00", duration: "60", session: 1, done: false, blocked: false,
    orderId: 100 + world.meetings.length,
    participants: [{ attended: false }, { attended: false }],
    ...over,
    orders: {
      oid: 100 + world.meetings.length, author: "u-client", name: "عميل", packageId: null, sessionCount: 1,
      consultantId: 7, payment: { payment }, program: null,
      consultant: { cid: 7, userId: "u-owner", name: "مستشار", image: null, gender: null, category: null },
    },
  };
  world.meetings.push(row);
  return row;
};

const tab = async (status: string) => {
  const res = await sessionsRoute.GET(
    new NextRequest(`https://shwerni.test/api/mobile/account/sessions?status=${status}`, { headers }),
    { params: Promise.resolve({}) },
  );
  assert.equal(res.status, 200);
  return (await res.json()) as { meetings: any[]; nextCursor: string | null };
};
const mids = async (status: string) => (await tab(status)).meetings.map((m) => m.mid).sort();

const join = async (route: "body" | "path", mid: string) => {
  const url = route === "body" ? "https://shwerni.test/api/mobile/room" : `https://shwerni.test/api/mobile/room/${mid}`;
  const request = new NextRequest(url, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ mid }),
  });
  const res = await (route === "body" ? roomRoute : roomMidRoute).POST(request, {
    params: Promise.resolve({ mid }),
  });
  return { status: res.status, body: await res.json() };
};

const REFUNDED = "تم استرداد مبلغ هذه الجلسة، فلا يمكن الانضمام إليها";

const originalError = console.error;
beforeEach(() => {
  world.meetings = [];
  world.user = { id: "u-client", role: "USER" };
  world.viewer = { side: "client", participant: "p-client", role: "USER" };
  console.error = () => undefined;
});
process.on("exit", () => {
  console.error = originalError;
});

describe("the sessions tabs", () => {
  test("a refunded meeting that hasn't happened is cancelled, not upcoming", async () => {
    meeting("refund-ahead", "REFUND");
    assert.deepEqual(await mids("upcoming"), []);
    assert.deepEqual(await mids("cancelled"), ["refund-ahead"]);
    assert.deepEqual(await mids("completed"), []);
  });

  test("a refunded meeting not attended by both, past its time, is cancelled too", async () => {
    meeting("refund-missed", "REFUND", { date: "2026-12-01", participants: [{ attended: true }, { attended: false }] });
    assert.deepEqual(await mids("cancelled"), ["refund-missed"]);
    assert.deepEqual(await mids("upcoming"), []);
  });

  test("a refunded meeting that happened stays completed", async () => {
    meeting("refund-done", "REFUND", { done: true });
    meeting("refund-attended", "REFUND", { participants: [{ attended: true }, { attended: true }] });
    assert.deepEqual(await mids("completed"), ["refund-attended", "refund-done"]);
    assert.deepEqual(await mids("cancelled"), []);
    assert.deepEqual(await mids("upcoming"), []);
  });

  test("paid sessions are unchanged: upcoming until they happen, then completed", async () => {
    meeting("paid-ahead", "PAID");
    meeting("paid-no-participants", "PAID", { participants: [] });
    meeting("paid-done", "PAID", { done: true });
    assert.deepEqual(await mids("upcoming"), ["paid-ahead", "paid-no-participants"]);
    assert.deepEqual(await mids("completed"), ["paid-done"]);
    assert.deepEqual(await mids("cancelled"), []);
  });

  test("unpaid orders stay cancelled", async () => {
    meeting("new", "NEW");
    meeting("refused", "REFUSED");
    assert.deepEqual(await mids("cancelled"), ["new", "refused"]);
    assert.deepEqual(await mids("upcoming"), []);
  });

  test("another client's refunded meeting isn't listed", async () => {
    const row = meeting("other", "REFUND");
    row.orders.author = "u-other";
    assert.deepEqual(await mids("cancelled"), []);
  });

  test("each meeting says whether it's refunded", async () => {
    meeting("refund-ahead", "REFUND");
    meeting("refund-done", "REFUND", { done: true });
    meeting("paid-ahead", "PAID");
    meeting("paid-done", "PAID", { done: true });
    meeting("new", "NEW");
    const flags = (rows: any[]) => Object.fromEntries(rows.map((m) => [m.mid, m.refunded]));
    assert.deepEqual(flags((await tab("cancelled")).meetings), { "refund-ahead": true, new: false });
    assert.deepEqual(flags((await tab("completed")).meetings), { "refund-done": true, "paid-done": false });
    assert.deepEqual(flags((await tab("upcoming")).meetings), { "paid-ahead": false });
  });

  test("a package's refunded meeting is flagged on the packages tab", async () => {
    const row = meeting("pkg", "REFUND");
    row.orders.packageId = 3;
    const { meetings } = await tab("packages");
    assert.deepEqual(meetings.map((m) => [m.mid, m.refunded]), [["pkg", true]]);
  });
});

describe("the app's room token", () => {
  for (const route of ["body", "path"] as const) {
    test(`a refunded order: 403 with the arabic message, the client and the consultant (${route})`, async () => {
      meeting("m1", "REFUND");
      assert.deepEqual(await join(route, "m1"), { status: 403, body: { code: "refunded", error: REFUNDED } });

      world.user = { id: "u-owner", role: "OWNER" };
      assert.deepEqual(await join(route, "m1"), { status: 403, body: { code: "refunded", error: REFUNDED } });
    });

    test(`a paid order still gets its token (${route})`, async () => {
      meeting("m1", "PAID");
      const res = await join(route, "m1");
      assert.equal(res.status, 200);
      assert.equal(res.body.token, "jwt");
    });

    test(`an unpaid order keeps its own refusal (${route})`, async () => {
      meeting("m1", "NEW");
      assert.deepEqual(await join(route, "m1"), { status: 403, body: { error: "order is not paid" } });
    });
  }
});

describe("GET room/{mid}: the meeting's refunded flag", () => {
  const guard = async (mid: string) => {
    const res = await roomMidRoute.GET(
      new NextRequest(`https://shwerni.test/api/mobile/room/${mid}`, { headers }),
      { params: Promise.resolve({ mid }) },
    );
    return { status: res.status, body: await res.json() };
  };

  test("refunded: true next to isPaid false, for the client and the consultant", async () => {
    meeting("m1", "REFUND");
    const client = await guard("m1");
    assert.equal(client.status, 200);
    assert.equal(client.body.refunded, true);
    assert.equal(client.body.isPaid, false);

    world.user = { id: "u-owner", role: "OWNER" };
    assert.equal((await guard("m1")).body.refunded, true);
  });

  test("a refunded meeting that happened is still refunded", async () => {
    meeting("m1", "REFUND", { done: true });
    assert.equal((await guard("m1")).body.refunded, true);
  });

  test("paid and unpaid orders: refunded false", async () => {
    meeting("paid", "PAID");
    meeting("new", "NEW");
    assert.deepEqual(
      [(await guard("paid")).body, (await guard("new")).body].map((b) => [b.isPaid, b.refunded]),
      [[true, false], [false, false]],
    );
  });

  test("the same rule as the sessions list", async () => {
    for (const [mid, state] of [["a", "REFUND"], ["b", "PAID"], ["c", "NEW"]]) meeting(mid, state);
    const listed = [...(await tab("upcoming")).meetings, ...(await tab("cancelled")).meetings];
    for (const row of listed) assert.equal((await guard(row.mid)).body.refunded, row.refunded);
    assert.equal(listed.length, 3);
  });

  test("not a participant: 403, no flag", async () => {
    meeting("m1", "REFUND");
    world.user = { id: "u-stranger", role: "USER" };
    assert.deepEqual(await guard("m1"), { status: 403, body: { error: "not a participant" } });
  });
});

describe("the website's meeting page (the link)", () => {
  const open = (mid: string) =>
    meetingPage.default({ params: Promise.resolve({ mid }), searchParams: Promise.resolve({ participant: "p-client" }) });

  test("a refunded order: no meeting, so no room link", async () => {
    meeting("m1", "REFUND");
    assert.equal((await open("m1")).type, Error404);
  });

  // the page's elements: the root, or a fragment's children (the purchase event sits next to the
  // room since ca9700e6)
  const rendered = (el: any): any[] =>
    (el?.type === Symbol.for("react.fragment") ? [el.props.children].flat() : [el]).filter(Boolean);

  test("a paid order still opens", async () => {
    meeting("m1", "PAID");
    const types = rendered(await open("m1")).map((e) => e.type);
    assert.ok(types.includes(Meetings));
    assert.ok(!types.includes(Error404));
  });
});
