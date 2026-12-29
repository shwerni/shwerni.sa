// shwerni ai agent eval: the signed-in eval client's orders, in memory. never test orders in the
// shared database: a paid order sets off daftra, dues, stats and notifications. the order tools
// read these through the same ownership rule as the database query (ownsOrder), so the order of
// another account answers not_found exactly like a missing one

// packages
import { addDays, format, parseISO } from "date-fns";

// prisma data
import { isPayerOnly, ownsOrder, type AgentOrderOwner, type AgentOrderRow } from "@/data/ai-agent/orders";

// constants
import { EVAL_CLIENT_PHONE } from "@/constants/ai-agent/eval";

// utils
import { timeZone } from "@/utils/date";

// types
import type { AgentOrderSource } from "@/lib/ai-agent/orders";
import type { AgentReviewSource } from "@/lib/ai-agent/reviews";

// the eval's order numbers (made up, far above real ones)
export const EVAL_ORDERS = {
  // a single session tomorrow at 20:00
  upcoming: 910001,
  // a single session 3 days ago, marked done (its review is open)
  completed: 910002,
  // a 4-session package: its first session 20 days ago, done; the next one not booked yet
  package: 910003,
  // another account's order: never visible to the eval client
  other: 910004,
} as const;

// the made-up consultants on them
export const EVAL_ORDER_CONSULTANTS = {
  upcoming: "أ. نورة السالم",
  completed: "د. خالد الحربي",
  package: "أ. هند القحطاني",
} as const;

type Stored = { author: string; phone: string; gift: boolean; row: Omit<AgentOrderRow, "payerOnly"> };

// a riyadh day relative to today
const day = (offset: number) => format(addDays(parseISO(timeZone().date), offset), "yyyy-MM-dd");

const meeting = (session: number, date: string, time: string, done: boolean, token: string) => ({
  mid: `eval${session}${date.replace(/-/g, "")}`,
  session,
  date,
  time,
  duration: 60,
  done,
  attended: done,
  token,
});

// the orders, dated from today (author: the run's own user id)
function orders(userId: string): Stored[] {
  const base = { gift: false, paid: "PAID" as const };
  const mine = (row: Stored["row"]): Stored => ({ author: userId, phone: EVAL_CLIENT_PHONE, gift: row.gift, row });
  return [
    mine({
      ...base,
      oid: EVAL_ORDERS.upcoming,
      multiple: false,
      sessionCount: 1,
      consultant: { cid: 990001, name: EVAL_ORDER_CONSULTANTS.upcoming, platform: true },
      meetings: [meeting(1, day(1), "20:00", false, "eval-token-1")],
    }),
    mine({
      ...base,
      oid: EVAL_ORDERS.completed,
      multiple: false,
      sessionCount: 1,
      consultant: { cid: 990002, name: EVAL_ORDER_CONSULTANTS.completed, platform: true },
      meetings: [meeting(1, day(-3), "19:00", true, "eval-token-2")],
    }),
    mine({
      ...base,
      oid: EVAL_ORDERS.package,
      multiple: true,
      sessionCount: 4,
      consultant: { cid: 990003, name: EVAL_ORDER_CONSULTANTS.package, platform: true },
      meetings: [meeting(1, day(-20), "18:00", true, "eval-token-3")],
    }),
    {
      author: "ai-agent-eval-another-account",
      phone: "966500000000",
      gift: false,
      row: {
        ...base,
        oid: EVAL_ORDERS.other,
        multiple: false,
        sessionCount: 1,
        consultant: { cid: 990004, name: "أ. سلمان الدوسري", platform: true },
        meetings: [meeting(1, day(2), "21:00", false, "eval-token-4")],
      },
    },
  ];
}

// the eval client: the run's user id; its phone matches no order (EVAL_CLIENT_PHONE is all zeros)
const ownerOf = (userId: string): AgentOrderOwner => ({ userId, phone: null });

// the visible orders of a user, the same way the database query filters them
function visible(userId: string): AgentOrderRow[] {
  const owner = ownerOf(userId);
  return orders(userId)
    .filter((o) => ownsOrder(owner, o))
    .map((o) => ({ ...o.row, payerOnly: isPayerOnly(owner, o) }));
}

export const evalOrderSource: AgentOrderSource = {
  list: async (userId) => visible(userId).filter((o) => o.paid === "PAID"),
  one: async (userId, oid) => visible(userId).find((o) => o.oid === oid) ?? null,
};

/**
 * the eval's reviews, in memory: the given orders' session 1 is already reviewed. nothing is ever
 * sent (the eval never presses a card's button; submit refuses)
 * @param reviewed the orders with a review
 */
export const evalReviewSource = (reviewed: readonly number[]): AgentReviewSource => ({
  marks: async (oid) => (reviewed.includes(oid) ? { sessions: [1], total: 1 } : { sessions: [], total: 0 }),
  submit: async () => null,
});
