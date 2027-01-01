import "server-only";

// prisma data
import {
  getAccountPhone,
  getOrderPaymentAudience,
  getOrderPaymentShown,
  type OrderPaymentShown,
} from "@/data/order/payment-view";

// lib
import { userServer } from "@/lib/auth/server";

// utils
import { samePhone } from "@/utils";
import { isDeletedId } from "@/utils/actor-id";

// the logged-in payer of a gift order: its author (a real account, never a guest's "temp"), or
// the account whose phone is the payer's (the Guest row)
async function isGiftPayer(order: { author: string; guest: { phone: string } | null }) {
  const user = await userServer();
  if (!user?.id) return false;
  if (order.author !== "temp" && user.id === order.author) return true;
  // a deleted account's order: a new account with the same phone never gets it
  if (!order.guest || isDeletedId(order.author)) return false;
  return samePhone(await getAccountPhone(user.id), order.guest.phone);
}

/**
 * the cost and payment method a client page (meeting, reschedule, next session) may show for an
 * order. an ordinary order: always, as before. a gift order: only to its payer, logged in; the
 * beneficiary, a link-only visitor and the consultant see the booking only. the fields are read
 * only when they may be shown, so they never reach the page otherwise
 * @param oid the order
 * @returns the shown fields, or null (not to be shown: no cost or method row)
 */
export async function orderPaymentForViewer(oid: number): Promise<OrderPaymentShown | null> {
  const audience = await getOrderPaymentAudience(oid);
  if (!audience) return null;
  if (audience.gift && !(await isGiftPayer(audience))) return null;
  return getOrderPaymentShown(oid);
}
