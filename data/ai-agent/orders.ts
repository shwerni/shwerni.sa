import "server-only";

// shwerni ai agent: the signed-in client's own orders (getMyOrders, getMyOrder and the link checker).
// ownership is always inside the query (ownedOrderWhere), from the session's user id and the
// account's verified phone read here, never from the model, the message or the history:
// - an order the account booked (author = the user id)
// - an old guest order (author "temp" or "") whose phone is the account's verified phone
// - a gift whose beneficiary (Order.phone) is the account's verified phone, booked from any account
// an order outside these is never read, so it looks exactly like an order that doesn't exist

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { PaymentState, SessionType, UserRole } from "@/lib/generated/prisma/enums";
import type { Prisma } from "@/lib/generated/prisma/client";

// constants
import { ORDER_CANDIDATES } from "@/constants/ai-agent/limits";

// utils
import { toAccountPhone } from "@/utils/phone";
import { DELETED_ID_PREFIX, isDeletedId } from "@/utils/actor-id";

// the author of an order booked without an account (the web's guest checkout, discover)
const GUEST_AUTHORS = ["temp", ""];

// who asks: the session's user id and the account's phone when it is verified (else null)
export type AgentOrderOwner = { userId: string; phone: string | null };

/**
 * every way an order may have stored this account's phone: orders keep the phone as the form sent
 * it (+966…, 966…, 05…), accounts as 9665XXXXXXXX (toAccountPhone)
 * @param phone the account's phone
 */
export function phoneVariants(phone: string): string[] {
  const account = toAccountPhone(phone);
  if (!account) return [];
  if (account.startsWith("966")) {
    const local = account.slice(3);
    return [account, `+${account}`, `00${account}`, `0${local}`, local];
  }
  return [account, `+${account}`, `00${account}`];
}

/**
 * the orders this owner may see (the where clause of every read here)
 * @param owner the session's user and the account's verified phone
 */
export function ownedOrderWhere(owner: AgentOrderOwner): Prisma.OrderWhereInput {
  const phones = owner.phone ? phoneVariants(owner.phone) : [];
  return {
    OR: [
      { author: owner.userId },
      ...(phones.length > 0
        ? [
            { author: { in: GUEST_AUTHORS }, phone: { in: phones } },
            // never a deleted account's ("del_"): its records belong to nobody
            { gift: true, phone: { in: phones }, NOT: { author: { startsWith: DELETED_ID_PREFIX } } },
          ]
        : []),
    ],
  };
}

/**
 * the same rule as ownedOrderWhere, on a row already read (the eval's in-memory orders)
 * @param owner the session's user and the account's verified phone
 * @param order the order's author, phone and gift flag
 */
export function ownsOrder(owner: AgentOrderOwner, order: { author: string; phone: string; gift: boolean }): boolean {
  if (order.author === owner.userId) return true;
  const phones = owner.phone ? phoneVariants(owner.phone) : [];
  if (!phones.includes(order.phone)) return false;
  return GUEST_AUTHORS.includes(order.author) || (order.gift && !isDeletedId(order.author));
}

/**
 * the owner paid for a gift someone else attends: they see the order, never its links
 * @param owner the session's user and the account's verified phone
 * @param order the order's author, phone and gift flag
 */
export function isPayerOnly(owner: AgentOrderOwner, order: { author: string; phone: string; gift: boolean }): boolean {
  if (!order.gift || order.author !== owner.userId) return false;
  const phones = owner.phone ? phoneVariants(owner.phone) : [];
  return !phones.includes(order.phone);
}

// the fields the order tools read. the client's participant token (the join link's access) is
// read only for the link checker's redirect; no tool output carries it
const ORDER_SELECT = {
  oid: true,
  author: true,
  phone: true,
  gift: true,
  session: true,
  sessionCount: true,
  consultant: { select: { cid: true, name: true, centerId: true } },
  payment: { select: { payment: true } },
  meeting: {
    select: {
      mid: true,
      session: true,
      date: true,
      time: true,
      duration: true,
      done: true,
      participants: {
        select: { role: true, participant: true, attended: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { session: "asc" },
  },
} satisfies Prisma.OrderSelect;

type OrderRow = Prisma.OrderGetPayload<{ select: typeof ORDER_SELECT }>;

// one order as the tools read it
export type AgentOrderRow = {
  oid: number;
  gift: boolean;
  // a package or a program (SessionType MULTIPLE)
  multiple: boolean;
  sessionCount: number;
  paid: "PAID" | "REFUND";
  // the owner paid for a gift someone else attends
  payerOnly: boolean;
  consultant: { cid: number; name: string; platform: boolean };
  meetings: {
    mid: string;
    session: number;
    date: string;
    time: string;
    duration: number;
    done: boolean;
    // every participant attended (and there is at least one)
    attended: boolean;
    // the client's participant token (the oldest USER row), null without one
    token: string | null;
  }[];
};

// a read row to the tools' shape
function toAgentOrder(owner: AgentOrderOwner, row: OrderRow): AgentOrderRow | null {
  const paid = row.payment?.payment;
  if (paid !== PaymentState.PAID && paid !== PaymentState.REFUND) return null;
  return {
    oid: row.oid,
    gift: row.gift,
    multiple: row.session === SessionType.MULTIPLE,
    sessionCount: row.sessionCount,
    paid,
    payerOnly: isPayerOnly(owner, row),
    consultant: { cid: row.consultant.cid, name: row.consultant.name, platform: row.consultant.centerId === null },
    meetings: row.meeting.map((m) => ({
      mid: m.mid,
      session: m.session,
      date: m.date,
      time: m.time,
      duration: Number.parseInt(m.duration, 10) || 0,
      done: m.done,
      attended: m.participants.length > 0 && m.participants.every((p) => p.attended),
      token: m.participants.find((p) => p.role === UserRole.USER)?.participant ?? null,
    })),
  };
}

/**
 * the session's user and the account's phone, only when it is verified (an unverified phone never
 * opens a guest order or a gift)
 * @param userId the session's user id
 */
async function orderOwner(userId: string): Promise<AgentOrderOwner> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { phone: true, phoneVerified: true, deletedAt: true },
  });
  const verified = !!user?.phone && !!user.phoneVerified && !user.deletedAt;
  return { userId, phone: verified ? user.phone : null };
}

/**
 * the owner's latest paid orders (ORDER_CANDIDATES, newest first); the tool picks the cards
 * @param userId the session's user id
 */
export async function getAgentOrders(userId: string): Promise<AgentOrderRow[]> {
  const owner = await orderOwner(userId);
  const rows = await prisma.order.findMany({
    where: { AND: [ownedOrderWhere(owner), { payment: { payment: PaymentState.PAID } }] },
    select: ORDER_SELECT,
    orderBy: { created_at: "desc" },
    take: ORDER_CANDIDATES,
  });
  return rows.map((row) => toAgentOrder(owner, row)).filter((o) => o !== null);
}

/**
 * one of the owner's paid or refunded orders, or null: not theirs and not existing are the same
 * @param userId the session's user id
 * @param oid the order number (a pick among the owner's orders only)
 */
export async function getAgentOrder(userId: string, oid: number): Promise<AgentOrderRow | null> {
  const owner = await orderOwner(userId);
  const row = await prisma.order.findFirst({
    where: {
      AND: [ownedOrderWhere(owner), { oid }, { payment: { payment: { in: [PaymentState.PAID, PaymentState.REFUND] } } }],
    },
    select: ORDER_SELECT,
  });
  return row ? toAgentOrder(owner, row) : null;
}
