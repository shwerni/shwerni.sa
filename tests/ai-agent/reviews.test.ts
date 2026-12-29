/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// shwerni ai agent: a client's review of a completed session. the order's checks come first and
// agree with the order card's review rule (own order, paid, completed, within the review days, a
// platform consultant, not a gift they only paid for), one review per session (the info line's
// marks, the whatsapp flow's reviews counted too), the comment only in the client's own words,
// the confirm checks everything again and sends once through the whatsapp flow's own function, and
// the typed «تأكيد» sends only the latest reply's card
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------------------------
// the world (reset before each test)
// ---------------------------------------------------------------------------------------------
type Line = { id: string; cid: number; line: string };

const world = {
  // the reviews' info lines in the database
  lines: [] as Line[],
  created: [] as any[],
  ai: { status: true, comment: null as string | null },
  orderCid: 7 as number | null,
  users: new Map<string, string>(),
  money: new Map<string, number>(),
  moneyDown: false,
  lookupsBlocked: false,
};

// the review table's info lines, like the raw query: the order's prefix, the consultant's reviews
const like = (text: string, pattern: string) => text.startsWith(pattern.replace(/%$/, ""));

// ---------------------------------------------------------------------------------------------
// stand-ins
// ---------------------------------------------------------------------------------------------
stubModule("@/lib/database/db", {
  __esModule: true,
  default: {
    order: { findUnique: async () => (world.orderCid === null ? null : { consultantId: world.orderCid }) },
    user: {
      findUnique: async ({ where }: any) => (world.users.has(where.phone) ? { id: world.users.get(where.phone) } : null),
    },
    review: {
      create: async ({ data }: any) => {
        world.created.push(data);
        world.lines.push(...data.info.map((line: string) => ({ id: `r${world.created.length}`, cid: data.consultantId, line })));
        return data;
      },
    },
    $queryRaw: async (_strings: TemplateStringsArray, cid: number, prefix: string) =>
      world.lines.filter((l) => l.cid === cid && like(l.line, prefix)).map((l) => ({ id: l.id, line: l.line })),
  },
});
stubModule("@/lib/api/ai/ai", {
  aiAcceptReview: async (comment: string) => ({ status: world.ai.status, comment: world.ai.comment ?? comment }),
});
stubModule("@/lib/rate-limit", {
  rateLimit: async () => !world.lookupsBlocked,
  moneyRateLimit: async (key: string, { limit }: { limit: number }) => {
    if (world.moneyDown) return "unavailable";
    const count = (world.money.get(key) ?? 0) + 1;
    world.money.set(key, count);
    return count <= limit ? "allowed" : "limited";
  },
  getClientIp: async () => "1.2.3.4",
});

const { acceptWhatsappReview } = require("@/data/review");
const { getOrderReviewMarks } = require("@/data/ai-agent/reviews");
const {
  alreadyReviewed,
  clientTexts,
  confirmAgentReview,
  ownComment,
  prepareAgentReview,
  reviewName,
  reviewReplyParts,
  reviewVerdict,
  typedReview,
} = require("@/lib/ai-agent/reviews");
const { orderLink } = require("@/lib/ai-agent/orders");
const { createAgentTools } = require("@/lib/ai-agent/tools");
const { timeZone } = require("@/utils/date");
const { REVIEW_CARD, REVIEW_ERRORS } = require("@/constants/ai-agent/copy");
const { addDays, format, parseISO } = require("date-fns");

// ---------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------
const ME = "user-1";
const now = () => timeZone();
const day = (offset: number) => format(addDays(parseISO(now().date), offset), "yyyy-MM-dd");

const meeting = (over: Partial<any> = {}) => ({
  mid: "m1",
  session: 1,
  date: day(-2),
  time: "10:00",
  duration: 60,
  done: true,
  attended: true,
  token: "tok-1",
  ...over,
});

const order = (over: Partial<any> = {}) => ({
  oid: 100,
  gift: false,
  multiple: false,
  sessionCount: 1,
  paid: "PAID",
  payerOnly: false,
  consultant: { cid: 7, name: "أ. نورة", platform: true },
  meetings: [meeting()],
  ...over,
});

// a package of 4: sessions 1 and 2 done, session 3 tomorrow
const pkg = () =>
  order({
    oid: 300,
    multiple: true,
    sessionCount: 4,
    meetings: [
      meeting({ session: 1, date: day(-6) }),
      meeting({ session: 2, date: day(-2) }),
      meeting({ session: 3, date: day(1), done: false, attended: false }),
    ],
  });

// the client's own orders (another account's never reach the source: ownership is its query)
let mine: any[] = [];
const orders = {
  list: async () => mine.filter((o) => o.paid === "PAID"),
  one: async (_userId: string, oid: number) => mine.find((o) => o.oid === oid) ?? null,
};
const reviews = {
  marks: getOrderReviewMarks,
  submit: require("@/lib/ai-agent/reviews").dbReviewSource.submit,
};
const deps = () => ({ orders, reviews });

const CLIENT = { mode: "client", userId: ME, name: "نورة العتيبي", phone: "966551234567", guestKey: null, ip: "1.2.3.4", cid: null };

const COMMENT = "كانت جلسة مفيدة جدا وفهمت مشكلتي";
const TEXTS = [`أعطيها 5 وتعليقي: ${COMMENT}`];

const prepare = (input: any, texts: string[] = TEXTS, client: any = CLIENT) => prepareAgentReview(input, client, texts, deps());
const confirm = (body: any, client: any = CLIENT) => confirmAgentReview(body, client, deps());

// a saved review line of the agent for one session of an order
const markSession = (oid: number, session: number, cid = 7) =>
  world.lines.push({ id: `old-${oid}-${session}`, cid, line: `order: #${oid} | session ${session} | ai agent | accepted by Ai(true): x` });
// the whatsapp flow's line (no session)
const markWhatsapp = (oid: number, cid = 7) =>
  world.lines.push({ id: `wa-${oid}-${world.lines.length}`, cid, line: `order: #${oid} | accepted by Ai(true): x` });

beforeEach(() => {
  world.lines = [];
  world.created = [];
  world.ai = { status: true, comment: null };
  world.orderCid = 7;
  world.users = new Map();
  world.money = new Map();
  world.moneyDown = false;
  world.lookupsBlocked = false;
  mine = [order(), pkg()];
});

// ---------------------------------------------------------------------------------------------
// the shared function
// ---------------------------------------------------------------------------------------------
describe("acceptWhatsappReview", () => {
  test("the whatsapp call is unchanged: its info line, the phone's user, ai on 4+", async () => {
    world.users.set("966500000001", "u-wa");
    world.ai = { status: true, comment: "تعليق مصحح" };
    assert.equal(await acceptWhatsappReview(55, "سارة", "966500000001", 5, "تعليق"), true);
    const r = world.created[0];
    assert.equal(r.author, "u-wa");
    assert.equal(r.comment, "تعليق مصحح");
    assert.equal(r.status, "PUBLISHED");
    assert.match(r.info[0], /^order: #55 \| accepted by Ai\(true\): /);
  });

  test("the agent's origin: the session and the source in the info line, the session's author", async () => {
    world.ai = { status: false, comment: null };
    await acceptWhatsappReview(55, "نورة", "", 4, "تعليق", { session: 2, source: "ai agent", author: ME });
    const r = world.created[0];
    assert.equal(r.author, ME);
    assert.equal(r.status, "HOLD");
    assert.match(r.info[0], /^order: #55 \| session 2 \| ai agent \| refused by Ai\(false\): /);
  });

  test("below 4 stars: on hold, no ai, the same order part", async () => {
    await acceptWhatsappReview(55, "نورة", "", 2, "تعليق", { session: 1, source: "ai agent", author: ME });
    assert.equal(world.created[0].status, "HOLD");
    assert.match(world.created[0].info[0], /^order: #55 \| session 1 \| ai agent \| not qualified\| modified: /);
  });

  test("the marks: an order's sessions and its reviews, never another order's (12 vs 123)", async () => {
    markSession(12, 1);
    markWhatsapp(12);
    markSession(123, 2);
    const marks = await getOrderReviewMarks(12, 7);
    assert.deepEqual(marks, { sessions: [1], total: 2 });
    assert.deepEqual(await getOrderReviewMarks(12, 8), { sessions: [], total: 0 });
  });
});

// ---------------------------------------------------------------------------------------------
// the rules
// ---------------------------------------------------------------------------------------------
describe("the rules", () => {
  test("the verdict agrees with the order card's review button", () => {
    const cases = [
      order(),
      order({ paid: "REFUND" }),
      order({ payerOnly: true }),
      order({ consultant: { cid: 7, name: "x", platform: false } }),
      order({ meetings: [meeting({ done: false, attended: false })] }),
      order({ meetings: [meeting({ date: day(1), done: false, attended: false })] }),
      order({ meetings: [meeting({ date: day(-10) })] }),
      order({ meetings: [meeting({ date: day(-11) })] }),
    ];
    for (const o of cases)
      assert.equal(reviewVerdict(o, 1, now()) === "ok", orderLink(o, "review", 1, now()) !== null, JSON.stringify(o.meetings));
    assert.equal(reviewVerdict(cases[1], 1, now()), "not_paid");
    assert.equal(reviewVerdict(cases[2], 1, now()), "not_allowed");
    assert.equal(reviewVerdict(cases[4], 1, now()), "not_completed");
    assert.equal(reviewVerdict(cases[7], 1, now()), "too_late");
  });

  test("one review per session: a single order takes one in all; a package one per completed session", () => {
    const single = order();
    assert.equal(alreadyReviewed(single, 1, { sessions: [], total: 0 }, now()), false);
    assert.equal(alreadyReviewed(single, 1, { sessions: [], total: 1 }, now()), true);
    const p = pkg();
    assert.equal(alreadyReviewed(p, 2, { sessions: [1], total: 1 }, now()), false);
    assert.equal(alreadyReviewed(p, 1, { sessions: [1], total: 1 }, now()), true);
    // two whatsapp reviews for two completed sessions: nothing left
    assert.equal(alreadyReviewed(p, 2, { sessions: [], total: 2 }, now()), true);
  });

  test("the comment: only the client's own words, spaces and wrapping quotes aside", () => {
    assert.equal(ownComment(`«${COMMENT}»`, TEXTS), COMMENT);
    assert.equal(ownComment("كانت جلسة  مفيدة\nجدا", TEXTS), "كانت جلسة مفيدة جدا");
    // the model's own words, a fixed spelling, or too short
    assert.equal(ownComment("جلسة رائعة ومفيدة", TEXTS), null);
    assert.equal(ownComment("كانت جلسة مفيدة جداً", TEXTS), null);
    assert.equal(ownComment("كا", TEXTS), null);
  });

  test("the client's texts: user messages only", () => {
    const texts = clientTexts([
      { role: "system", content: "x" },
      { role: "user", content: "أبغى  أقيم" },
      { role: "assistant", content: [{ type: "text", text: COMMENT }] },
      { role: "user", content: [{ type: "text", text: "تمام" }] },
    ]);
    assert.deepEqual(texts, ["أبغى أقيم", "تمام"]);
  });

  test("the name: the first name, at most 12 letters, else the fallback", () => {
    assert.equal(reviewName({ name: "نورة العتيبي" }), "نورة");
    assert.equal(reviewName({ name: "عبدالرحمنالطويلجدا" }), "عبدالرحمنالط");
    assert.equal(reviewName({ name: null }), "عميل");
  });
});

// ---------------------------------------------------------------------------------------------
// prepareReview
// ---------------------------------------------------------------------------------------------
describe("prepareReview", () => {
  test("a valid review: the card with the client's own comment and first name", async () => {
    const out = await prepare({ oid: 100, rate: 5, comment: COMMENT });
    assert.equal(out.reason, null);
    assert.deepEqual(
      { ...out.review, dateLabel: undefined },
      { oid: 100, session: 1, consultant: "أ. نورة", dateLabel: undefined, rate: 5, comment: COMMENT, name: "نورة" },
    );
  });

  test("the order checks come before the stars: someone else's, not completed, too late, refunded", async () => {
    mine.push(order({ oid: 101, meetings: [meeting({ date: day(1), done: false, attended: false })] }));
    mine.push(order({ oid: 102, meetings: [meeting({ date: day(-15) })] }));
    mine.push(order({ oid: 103, paid: "REFUND" }));
    assert.equal((await prepare({ oid: 999 })).reason, "not_found");
    assert.equal((await prepare({ oid: 101 })).reason, "not_completed");
    assert.equal((await prepare({ oid: 102 })).reason, "too_late");
    assert.equal((await prepare({ oid: 103 })).reason, "not_paid");
    for (const oid of [999, 101, 102, 103]) assert.equal((await prepare({ oid, rate: 5, comment: COMMENT })).review, null);
  });

  test("then what is missing: the stars, then the comment, then the comment's words", async () => {
    assert.equal((await prepare({ oid: 100 })).reason, "need_rate");
    assert.equal((await prepare({ oid: 100, rate: 4 })).reason, "need_comment");
    assert.equal((await prepare({ oid: 100, rate: 4, comment: "جلسة رائعة ومفيدة" })).reason, "comment");
  });

  test("a duplicate: the agent's mark, or a whatsapp review of a single order", async () => {
    markSession(100, 1);
    assert.equal((await prepare({ oid: 100, rate: 5, comment: COMMENT })).reason, "duplicate");
    world.lines = [];
    markWhatsapp(100);
    assert.equal((await prepare({ oid: 100, rate: 5, comment: COMMENT })).reason, "duplicate");
  });

  test("a package: the client picks among its completed sessions, never an upcoming one", async () => {
    const out = await prepare({ oid: 300 });
    assert.equal(out.reason, "pick_session");
    assert.deepEqual(out.sessions.map((s: any) => s.session), [2, 1]);
    assert.equal((await prepare({ oid: 300, session: 3 })).reason, "not_completed");
    assert.equal((await prepare({ oid: 300, session: 4 })).reason, "not_completed");
    // one reviewed: the other is the only one left
    markSession(300, 2);
    const left = await prepare({ oid: 300, rate: 4, comment: COMMENT });
    assert.equal(left.review.session, 1);
  });

  test("no order named: one open session goes straight on; several are a pick; none is none", async () => {
    mine = [order()];
    assert.equal((await prepare({ rate: 5, comment: COMMENT })).review.oid, 100);
    mine = [order(), pkg()];
    const pick = await prepare({});
    assert.equal(pick.reason, "pick_session");
    assert.deepEqual(pick.sessions.map((s: any) => `${s.oid}:${s.session}`).sort(), ["100:1", "300:1", "300:2"]);
    mine = [order({ meetings: [meeting({ date: day(1), done: false, attended: false })] })];
    assert.equal((await prepare({})).reason, "none");
  });

  test("the daily order lookups and the guest backstop", async () => {
    world.lookupsBlocked = true;
    assert.equal((await prepare({ oid: 100 })).reason, "limit");
    world.lookupsBlocked = false;
    assert.equal((await prepare({ oid: 100 }, TEXTS, { ...CLIENT, mode: "guest", userId: null })).reason, "not_found");
  });

  test("the tool reads the comment from the turn's own user messages", async () => {
    const tools = createAgentTools(CLIENT, { orders, reviews });
    const exec = (input: any, messages: any[]) => tools.prepareReview.execute(input, { toolCallId: "t1", messages });
    const typed = [{ role: "user", content: COMMENT }];
    assert.equal((await exec({ oid: 100, rate: 5, comment: COMMENT }, typed)).review.comment, COMMENT);
    // the comment only the assistant wrote
    const written = [{ role: "assistant", content: COMMENT }, { role: "user", content: "اكتبه انت" }];
    assert.equal((await exec({ oid: 100, rate: 5, comment: COMMENT }, written)).reason, "comment");
  });
});

// ---------------------------------------------------------------------------------------------
// the confirm
// ---------------------------------------------------------------------------------------------
describe("confirm", () => {
  const body = (over: any = {}) => ({ oid: 100, session: 1, rate: 5, comment: COMMENT, ...over });

  test("sends once through the shared function: the session's author, the info line's session", async () => {
    assert.deepEqual(await confirm(body()), { ok: true });
    assert.equal(world.created.length, 1);
    const r = world.created[0];
    assert.equal(r.author, ME);
    assert.equal(r.name, "نورة");
    assert.equal(r.rate, 5);
    assert.equal(r.consultantId, 7);
    assert.match(r.info[0], /^order: #100 \| session 1 \| ai agent \| /);
    // the same session again: the order's reviews say duplicate
    assert.equal((await confirm(body())).reason, "duplicate");
    assert.equal(world.created.length, 1);
  });

  test("every order check again: someone else's, not completed, too late, a center consultant", async () => {
    mine.push(order({ oid: 101, meetings: [meeting({ done: false, attended: false })] }));
    mine.push(order({ oid: 102, meetings: [meeting({ date: day(-11) })] }));
    mine.push(order({ oid: 104, consultant: { cid: 7, name: "x", platform: false } }));
    assert.equal((await confirm(body({ oid: 999 }))).reason, "not_found");
    assert.equal((await confirm(body({ oid: 101 }))).reason, "not_completed");
    assert.equal((await confirm(body({ oid: 102 }))).reason, "too_late");
    assert.equal((await confirm(body({ oid: 104 }))).reason, "not_allowed");
    assert.equal((await confirm(body({ oid: 300, session: 3 }))).reason, "not_completed");
    assert.equal(world.created.length, 0);
  });

  test("the input and the session: stars 1-5, a comment, a signed-in client", async () => {
    assert.equal((await confirm(body({ rate: 6 }))).reason, "invalid_input");
    assert.equal((await confirm(body({ rate: 4.5 }))).reason, "invalid_input");
    assert.equal((await confirm(body({ comment: " " }))).reason, "invalid_input");
    assert.equal((await confirm(body(), { ...CLIENT, mode: "guest", userId: null })).reason, "sign_in");
    assert.equal((await confirm(body(), { ...CLIENT, mode: "consultant", cid: 7 })).reason, "sign_in");
    assert.equal(world.created.length, 0);
  });

  test("one send per session at a time, the day's cap, and a counter that can't answer", async () => {
    world.money.set("ai-agent:review-lock:100:1", 1);
    assert.equal((await confirm(body())).reason, "rate_limited");
    world.money = new Map([["ai-agent:reviews:user-1", 3]]);
    assert.equal((await confirm(body())).reason, "limit");
    world.money = new Map();
    world.moneyDown = true;
    assert.equal((await confirm(body())).reason, "limiter_unavailable");
    assert.equal(world.created.length, 0);
  });

  test("a failed save is a server error, never a sent review", async () => {
    world.orderCid = null;
    const out = await confirm(body());
    assert.deepEqual(out, { ok: false, reason: "server_error", message: REVIEW_ERRORS.server_error });
  });

  test("a package: each completed session once", async () => {
    assert.deepEqual(await confirm(body({ oid: 300, session: 2 })), { ok: true });
    assert.deepEqual(await confirm(body({ oid: 300, session: 1 })), { ok: true });
    assert.equal((await confirm(body({ oid: 300, session: 1 }))).reason, "duplicate");
    assert.equal(world.created.length, 2);
  });
});

// ---------------------------------------------------------------------------------------------
// the typed confirm
// ---------------------------------------------------------------------------------------------
describe("typed confirm", () => {
  const card = (review: any) => ({
    id: "a1",
    role: "assistant",
    parts: [{ type: "tool-prepareReview", toolCallId: "t1", state: "output-available", input: {}, output: { review, reason: null, sessions: [] } }],
  });
  const user = (text: string) => ({ id: `u-${text}`, role: "user", parts: [{ type: "text", text }] });
  const REVIEW = { oid: 100, session: 1, consultant: "أ. نورة", dateLabel: "أمس", rate: 5, comment: COMMENT, name: "نورة" };

  test("«تأكيد» on the latest reply's card sends it, with the card's key", async () => {
    const note = await typedReview("تأكيد", [user("x"), card(REVIEW), user("تأكيد")], CLIENT, deps());
    assert.deepEqual(note, { key: "100:1", result: { ok: true } });
    assert.equal(world.created.length, 1);
    const parts = reviewReplyParts(note);
    assert.deepEqual(parts[0], { text: REVIEW_CARD.done });
    assert.deepEqual(parts.at(-1), { reviewResult: note });
  });

  test("never: another word, an older card, no card, or another mode", async () => {
    assert.equal(await typedReview("أبغى أغير التعليق", [card(REVIEW), user("أبغى أغير التعليق")], CLIENT, deps()), null);
    assert.equal(await typedReview("لا", [card(REVIEW), user("لا")], CLIENT, deps()), null);
    const later = { id: "a2", role: "assistant", parts: [{ type: "text", text: "تمام" }] };
    assert.equal(await typedReview("تأكيد", [card(REVIEW), user("x"), later, user("تأكيد")], CLIENT, deps()), null);
    assert.equal(await typedReview("تأكيد", [user("تأكيد")], CLIENT, deps()), null);
    assert.equal(await typedReview("تأكيد", [card(REVIEW), user("تأكيد")], { ...CLIENT, mode: "guest", userId: null }, deps()), null);
    assert.equal(world.created.length, 0);
  });

  test("a card from the history is checked again like the button: a duplicate is refused", async () => {
    markSession(100, 1);
    const note = await typedReview("نعم", [card(REVIEW), user("نعم")], CLIENT, deps());
    assert.equal(note.result.reason, "duplicate");
    assert.deepEqual(reviewReplyParts(note)[0], { text: REVIEW_ERRORS.duplicate });
    assert.equal(world.created.length, 0);
  });

  test("a limit's reply carries the support card", async () => {
    world.money = new Map([["ai-agent:reviews:user-1", 3]]);
    const note = await typedReview("تأكيد", [card(REVIEW), user("تأكيد")], CLIENT, deps());
    assert.deepEqual(reviewReplyParts(note).map((p: any) => Object.keys(p)[0]), ["text", "card", "reviewResult"]);
  });
});
