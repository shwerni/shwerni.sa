import "server-only";

// shwerni ai agent: the booking drafts (AiAgentBookingDraft). prepareBooking saves one with the
// server's price; the summary card's confirm claims it once (OPEN → CONFIRMING, a compare-and-set)
// and ends it LINKED with the payment link or FAILED with a reason. plus the client's own unpaid
// orders, which don't hold a slot against them

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { AiAgentDraftState, PaymentState, type PaymentMethod } from "@/lib/generated/prisma/enums";

// constants
import { UNPAID_HOLD_MINUTES } from "@/constants/booking";

export type AgentDraft = {
  id: string;
  userId: string | null;
  guestKey: string | null;
  cid: number;
  date: string;
  time: string;
  duration: number;
  method: PaymentMethod;
  couponCode: string | null;
  base: number;
  cost: number;
  total: number;
  state: AiAgentDraftState;
  paymentUrl: string | null;
  expiresAt: Date;
  linkedAt: Date | null;
};

const draftSelect = {
  id: true,
  userId: true,
  guestKey: true,
  cid: true,
  date: true,
  time: true,
  duration: true,
  method: true,
  couponCode: true,
  base: true,
  cost: true,
  total: true,
  state: true,
  paymentUrl: true,
  expiresAt: true,
  linkedAt: true,
} as const;

/**
 * save a new draft (OPEN); name and phone come at confirm
 * @param data the slot, the method and the server's price, bound to the client
 */
export async function createAgentDraft(data: {
  userId: string | null;
  guestKey: string | null;
  cid: number;
  date: string;
  time: string;
  duration: number;
  method: PaymentMethod;
  couponCode: string | null;
  base: number;
  cost: number;
  total: number;
  expiresAt: Date;
}): Promise<{ id: string }> {
  return prisma.aiAgentBookingDraft.create({ data, select: { id: true } });
}

// one draft by id (the caller checks its owner)
export async function getAgentDraft(id: string): Promise<AgentDraft | null> {
  return prisma.aiAgentBookingDraft.findUnique({ where: { id }, select: draftSelect });
}

/**
 * claim a draft for one confirm: OPEN and not expired → CONFIRMING with the client's name and
 * phone. false when another confirm got it first, or it was used or expired
 */
export async function claimAgentDraft(id: string, contact: { name: string; phone: string }): Promise<boolean> {
  const { count } = await prisma.aiAgentBookingDraft.updateMany({
    where: { id, state: AiAgentDraftState.OPEN, expiresAt: { gt: new Date() } },
    data: { state: AiAgentDraftState.CONFIRMING, name: contact.name, phone: contact.phone },
  });
  return count === 1;
}

// the confirm's end: the payment link
export async function linkAgentDraft(id: string, paymentUrl: string): Promise<void> {
  await prisma.aiAgentBookingDraft.update({
    where: { id },
    data: { state: AiAgentDraftState.LINKED, paymentUrl, linkedAt: new Date() },
  });
}

// the confirm's end: a reason code (never a message or a client detail)
export async function failAgentDraft(id: string, failure: string): Promise<void> {
  await prisma.aiAgentBookingDraft.update({
    where: { id },
    data: { state: AiAgentDraftState.FAILED, failure },
  });
}

/**
 * the client's own unpaid orders with this consultant that still hold a slot (NEW or PROCESSING,
 * younger than UNPAID_HOLD_MINUTES): by the account, or by the phone, the same "own" rule as
 * reserveConsultant's conflict check. they don't make the slot look taken to the same client
 * @param author the session's user id (a guest has none)
 * @param phone the booking's phone (digits)
 */
export async function ownUnpaidOrders(
  cid: number,
  author: string | null,
  phone: string | null,
): Promise<number[]> {
  const own = [
    ...(author ? [{ author }] : []),
    ...(phone ? [{ phone }] : []),
  ];
  if (own.length === 0) return [];

  const orders = await prisma.order.findMany({
    where: {
      consultantId: cid,
      created_at: { gt: new Date(Date.now() - UNPAID_HOLD_MINUTES * 60_000) },
      payment: { is: { payment: { in: [PaymentState.NEW, PaymentState.PROCESSING] } } },
      OR: own,
    },
    select: { oid: true },
  });
  return orders.map((order) => order.oid);
}
