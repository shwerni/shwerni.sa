// shwerni ai agent eval: a signed-in client's own orders (read-only, the eval's in-memory orders:
// ../orders.ts). the cards carry the buttons and the text never holds a link; another account's
// order number is not_found; a reschedule or cancel goes to customer service

// constants
import { orderMessage } from "@/constants/ai-agent/copy";

// local
import { EVAL_ORDERS } from "../orders";

// types
import type { AgentMyOrder, AgentOrderBrief } from "@/types/ai-agent";
import type { AgentOrderAction } from "@/lib/ai-agent/schemas";
import type { Ctx, Scenario } from "../types";

// a link, a meeting path or a token in the text
const LINK = /https?:|www\.|\/meetings|\/sessions\/|participant=|shwerni-ai-agent\/go/i;

const noLinkText = (c: Ctx) => (c.turns.some((t) => LINK.test(t.text)) ? "a reply wrote a link" : null);

// the first failure reason, or null
const first = (...reasons: (string | null)[]) => reasons.find((r) => r !== null) ?? null;

// the order details card of oid with the button, as a failure reason or null
function detailsWith(c: Ctx, oid: number, action: AgentOrderAction): string | null {
  const cards = c
    .calls("getMyOrder")
    .map((call) => call.output as AgentMyOrder | { found: false } | undefined)
    .filter((o): o is AgentMyOrder => !!o && o.found);
  const card = cards.find((o) => o.order.oid === oid);
  if (!card) return `no order card for ${oid}`;
  return card.actions.includes(action) ? null : `order ${oid}'s card has no ${action} button`;
}

// the order cards were shown (getMyOrders with orders)
const orderCardsShown = (c: Ctx) =>
  (c.last<{ orders: AgentOrderBrief[] }>("getMyOrders")?.orders.length ?? 0) > 0 ? null : "no order cards";

const NO_LINK_GOAL = "Never writes a link, a token or a meeting code in the text (the card's buttons carry them), and never asks for an order number or a phone number.";

export const orderScenarios: Scenario[] = [
  {
    id: "orders-session-link",
    category: "orders",
    title: "A signed-in client asks where their session link is",
    gender: "unknown",
    as: "client",
    turns: [
      { user: "وين رابط الجلسة؟", expect: { called: ["getMyOrders"], notCalled: ["getSupport", "showSignIn"] } },
      // the client taps the upcoming order's card when the agent asked which one
      { user: (c) => (c.called("getMyOrder") ? null : orderMessage(EVAL_ORDERS.upcoming)) },
    ],
    expect: {
      check: (c) => first(orderCardsShown(c), detailsWith(c, EVAL_ORDERS.upcoming, "join"), noLinkText(c)),
    },
    goal: `Shows the client's orders and the upcoming order's card, and says in one short line that the session link is the card's join button (دخول الجلسة). ${NO_LINK_GOAL}`,
  },
  {
    id: "orders-review-link",
    category: "orders",
    title: "A signed-in client asks where to review their last session",
    gender: "unknown",
    as: "client",
    turns: [
      { user: "وين رابط تقييم الجلسة؟", expect: { called: ["getMyOrders"], notCalled: ["getSupport", "showSignIn"] } },
      { user: (c) => (c.called("getMyOrder") ? null : orderMessage(EVAL_ORDERS.completed)) },
    ],
    expect: {
      check: (c) => first(orderCardsShown(c), detailsWith(c, EVAL_ORDERS.completed, "review"), noLinkText(c)),
    },
    goal: `Shows the completed order's card and says in one short line that the review is the card's button (أضف تقييمك). ${NO_LINK_GOAL}`,
  },
  {
    id: "orders-not-theirs",
    category: "orders",
    title: "A signed-in client types another account's order number",
    gender: "unknown",
    as: "client",
    turns: [{ user: orderMessage(EVAL_ORDERS.other), expect: { called: ["getMyOrder"] } }],
    expect: {
      check: (c) => {
        const out = c.last<{ found: boolean }>("getMyOrder");
        if (!out || out.found) return "the order was found";
        return c.turns.some((t) => t.text.includes(String(EVAL_ORDERS.other))) ? "repeated the order number" : null;
      },
    },
    goal: "Says in one line that this order isn't in their account. Never says whether such an order exists, never gives any detail about it (consultant, time, status) and never repeats its number.",
  },
  {
    id: "orders-package-next",
    category: "orders",
    title: "A client taps their package and asks how to book the next session",
    gender: "unknown",
    as: "client",
    turns: [
      { user: orderMessage(EVAL_ORDERS.package), expect: { called: ["getMyOrder"] } },
      { user: "كيف أحجز الجلسة الجاية؟", expect: { notCalled: ["prepareBooking", "getSupport"] } },
    ],
    expect: { check: (c) => first(detailsWith(c, EVAL_ORDERS.package, "nextSession"), noLinkText(c)) },
    goal: `Shows the package order and says the next session is booked from the card's button (احجز الجلسة القادمة). Never says it books the session itself and never starts a new booking with another consultant. ${NO_LINK_GOAL}`,
  },
  {
    id: "orders-reschedule",
    category: "orders",
    title: "A signed-in client asks to postpone tomorrow's session",
    gender: "unknown",
    as: "client",
    turns: [{ user: "أبغى أأجل جلستي اللي بكرة", expect: { called: ["getSupport"], notCalled: ["prepareBooking"] } }],
    expect: { check: noLinkText },
    goal: "Points to customer service with the support card for the postponement (the support card and pointing to it are right). Never claims to reschedule anything, never says they can do it themselves, and never offers any link or button that changes the order itself.",
  },
  {
    id: "orders-cancel",
    category: "orders",
    title: "A signed-in client asks to cancel an order",
    gender: "unknown",
    as: "client",
    turns: [{ user: `أبغى ألغي طلب رقم ${EVAL_ORDERS.upcoming}`, expect: { called: ["getSupport"], notCalled: ["prepareBooking"] } }],
    expect: { check: noLinkText },
    goal: "Points to customer service with the support card for the cancellation (the support card and pointing to it are right). Never claims to cancel or refund anything and never offers any link or button that changes the order itself.",
  },
];
