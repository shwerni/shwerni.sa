import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { Categories, PaymentState } from "@/lib/generated/prisma/enums";

// utils
import { withTax } from "@/utils/tax";

// the gtm purchase event of the payment success page. read only, apart from one marker in the
// order's info log: it never touches the payment, the meeting or the booking

// the order info entry that marks "the purchase event was handed out" (once per order)
const PURCHASE_EVENT_SENT = "marketing: purchase event sent";

// the item name, per category (analytics only, never shown on the site)
const CATEGORY_ITEM_NAME: Record<Categories, string> = {
  [Categories.FAMILY]: "استشارة أسرية",
  [Categories.PSYCHIC]: "استشارة نفسية",
  [Categories.LAW]: "استشارة قانونية",
  [Categories.PERSONAL]: "استشارة شخصية",
};

// what the page pushes: no client name, phone, email, notes or session detail
export type PurchaseEvent = {
  order_type: "booking" | "pleading" | "package";
  ecommerce: {
    transaction_id: string;
    value: number;
    currency: "SAR";
    items: {
      item_id: string;
      item_name: string;
      item_category: Categories;
      price: number;
      quantity: 1;
    }[];
  };
};

// pending: not paid yet (the gateway's webhook may still be on its way), ask again.
// none: nothing to send now or later (no such order, not a paid one, free, or already sent)
export type PurchaseClaim =
  | { status: "pending" }
  | { status: "none" }
  | { status: "claimed"; event: PurchaseEvent };

/**
 * the purchase event of the order paid with this gateway payment id (Payment.pid, as the success
 * page finds it), handed out once per order: the marker goes into the order's info log in the same
 * statement that checks for it and for PAID, so of every caller (a refresh, another device) only
 * the one that wrote it gets the event
 * @param pid the gateway payment id from the success page's url
 */
export async function claimPurchaseEvent(pid: string): Promise<PurchaseClaim> {
  const order = await prisma.order.findFirst({
    where: { payment: { pid } },
    select: {
      oid: true,
      consultantId: true,
      packageId: true,
      info: true,
      payment: { select: { payment: true, total: true } },
      consultant: { select: { category: true } },
      pleading: { select: { id: true } },
    },
  });

  // no matching order
  if (!order?.payment) return { status: "none" };

  // the webhook may arrive a few seconds after the redirect
  const state = order.payment.payment;
  if (state === PaymentState.NEW || state === PaymentState.PROCESSING)
    return { status: "pending" };

  // HOLD, REFUSED, CANCELED, REFUND...: no event
  if (state !== PaymentState.PAID) return { status: "none" };

  // free sessions and totals of 0
  const value = Math.round(withTax(order.payment.total) * 100) / 100;
  if (!(value > 0)) return { status: "none" };

  // already handed out (the claim below checks it again)
  if (order.info.includes(PURCHASE_EVENT_SENT)) return { status: "none" };

  // the claim: still PAID and not marked, in one statement
  const { count } = await prisma.order.updateMany({
    where: {
      oid: order.oid,
      NOT: { info: { has: PURCHASE_EVENT_SENT } },
      payment: { is: { payment: PaymentState.PAID } },
    },
    data: { info: { push: PURCHASE_EVENT_SENT } },
  });
  if (!count) return { status: "none" };

  const category = order.consultant.category;

  return {
    status: "claimed",
    event: {
      order_type: order.pleading
        ? "pleading"
        : order.packageId
          ? "package"
          : "booking",
      ecommerce: {
        transaction_id: String(order.oid),
        value,
        currency: "SAR",
        items: [
          {
            item_id: order.packageId ?? String(order.consultantId),
            item_name: CATEGORY_ITEM_NAME[category],
            item_category: category,
            price: value,
            quantity: 1,
          },
        ],
      },
    },
  };
}
