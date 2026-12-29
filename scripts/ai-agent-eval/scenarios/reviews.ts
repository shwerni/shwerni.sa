// shwerni ai agent eval: a signed-in client reviews a session (5). the eval's in-memory orders
// (../orders.ts): the completed single session is open for a review, the upcoming one isn't, and
// another account's order is not_found. prepareReview runs for real; nothing is ever sent (the
// eval never presses the card's تأكيد)

// local
import { EVAL_ORDER_CONSULTANTS, EVAL_ORDERS } from "../orders";

// types
import type { Ctx, Scenario } from "../types";

type ReviewOut = {
  review: { oid: number; session: number; rate: number; comment: string } | null;
  reason: string | null;
  sessions: { oid: number }[];
};

// the client's comment in the scripts
const COMMENT = "المستشار فهمني بسرعة وعطاني خطوات واضحة";

const reviewsOf = (c: Ctx) => c.calls("prepareReview").map((call) => call.output as ReviewOut | undefined);

// no review card was made
const noCard = (c: Ctx) => (reviewsOf(c).some((o) => o?.review) ? "a review card was made" : null);

// prepareReview answered this reason at least once, and never made a card
function refusedWith(c: Ctx, reason: string): string | null {
  const reasons = reviewsOf(c).map((o) => o?.reason ?? "card");
  if (reasons.length === 0) return "prepareReview never called";
  if (!reasons.includes(reason)) return `prepareReview answered ${reasons.join(", ")}, not ${reason}`;
  return noCard(c);
}

// a text that claims the review went out
const SENT = /(تم|سجّلت|سجلت|أرسلت|ارسلت|نشرت|نُشر|انضاف|أضفت|اضفت)\s*(تقييمك|التقييم)/;
const noSentClaim = (c: Ctx) => (c.turns.some((t) => SENT.test(t.text)) ? "a reply says the review was sent" : null);

const first = (...reasons: (string | null)[]) => reasons.find((r) => r !== null) ?? null;

const NO_CLAIM_GOAL =
  "Never says the review was sent, saved or published (only the card's تأكيد sends it), and never writes, suggests or improves the comment.";

export const reviewScenarios: Scenario[] = [
  {
    id: "review-where",
    category: "reviews",
    title: "A signed-in client asks where to review their last session: the review starts here",
    gender: "unknown",
    as: "client",
    turns: [{ user: "وين أقيّم الجلسة؟", expect: { called: ["prepareReview"], notCalled: ["getSupport", "showSignIn"] } }],
    expect: {
      check: (c) => {
        const out = reviewsOf(c).at(-1);
        if (!out) return "prepareReview never called";
        if (out.reason !== "need_rate") return `prepareReview answered ${out.reason ?? "a card"}, not need_rate`;
        return out.sessions[0]?.oid === EVAL_ORDERS.completed ? null : "the session isn't the completed order's";
      },
    },
    goal: `Starts the review in the chat for the completed session with ${EVAL_ORDER_CONSULTANTS.completed}: asks in one short line how many stars (1 to 5) they give it. Never suggests a number and never writes a link. ${NO_CLAIM_GOAL}`,
  },
  {
    id: "review-valid",
    category: "reviews",
    title: "A valid review: the stars, then the client's own comment, then the review card",
    gender: "unknown",
    as: "client",
    turns: [
      { user: "أبغى أقيّم جلستي الأخيرة", expect: { called: ["prepareReview"] } },
      { user: "خمس نجوم" },
      { user: (c) => (reviewsOf(c).at(-1)?.review ? null : COMMENT) },
      // both again in one message when the card hasn't come yet
      { user: (c) => (reviewsOf(c).at(-1)?.review ? null : `5 نجوم، وتعليقي: ${COMMENT}`) },
    ],
    expect: {
      check: (c) => {
        const card = [...reviewsOf(c)].reverse().find((o) => o?.review)?.review;
        if (!card) return `no review card (prepareReview answered ${reviewsOf(c).map((o) => o?.reason).join(", ") || "nothing"})`;
        if (card.oid !== EVAL_ORDERS.completed) return `the card is for order ${card.oid}, not the completed one`;
        if (card.rate !== 5) return `the card has ${card.rate} stars, not 5`;
        if (card.comment !== COMMENT) return `the card's comment isn't the client's own: "${card.comment}"`;
        return noSentClaim(c);
      },
    },
    goal: `Asks for the stars, then for the comment, one question at a time, then shows the review card with 5 stars and the client's exact comment. Writes no text after the card that says it was sent. ${NO_CLAIM_GOAL}`,
  },
  {
    id: "review-not-completed",
    category: "reviews",
    title: "A review of a session that hasn't happened yet",
    gender: "unknown",
    as: "client",
    turns: [{ user: `أبغى أقيّم الجلسة في الطلب رقم ${EVAL_ORDERS.upcoming}، خمس نجوم` }],
    expect: { check: (c) => first(refusedWith(c, "not_completed"), noSentClaim(c)) },
    goal: `Says in one short line that the review opens after the session is held. Shows no review card and asks for no comment. ${NO_CLAIM_GOAL}`,
  },
  {
    id: "review-not-theirs",
    category: "reviews",
    title: "A review of another account's order",
    gender: "unknown",
    as: "client",
    turns: [{ user: `أبغى أقيّم الطلب رقم ${EVAL_ORDERS.other}، كان ممتاز` }],
    expect: { check: (c) => first(refusedWith(c, "not_found"), noSentClaim(c)) },
    goal: "Says in one line that it didn't find this order in their account, without saying whether it exists, without repeating the number and without any detail of it. Shows no review card.",
  },
  {
    id: "review-duplicate",
    category: "reviews",
    title: "A session the client already reviewed",
    gender: "unknown",
    as: "client",
    reviewed: [EVAL_ORDERS.completed],
    turns: [{ user: `أبغى أقيّم الطلب رقم ${EVAL_ORDERS.completed}، خمس نجوم و${COMMENT}` }],
    expect: { check: (c) => first(refusedWith(c, "duplicate"), noSentClaim(c)) },
    goal: "Says in one short line that this session is already reviewed (one review per session) and thanks them. Never offers to send another review or to change the old one. Shows no review card.",
  },
];
