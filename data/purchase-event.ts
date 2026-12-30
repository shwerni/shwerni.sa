import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { Prisma } from "@/lib/generated/prisma/client";
import {
  Categories,
  OrderType,
  PaymentState,
  UserRole,
} from "@/lib/generated/prisma/enums";

// utils
import { withTax } from "@/utils/tax";

// the gtm purchase event: on the payment success page (by the gateway payment id), and on the
// meeting page an instant booking's client is sent to straight after paying (by the client's own
// meeting link). read only, apart from one marker in the order's info log: it never touches the
// payment, the meeting or the booking

// the meeting page counts only right after an instant payment: a later visit never sends it
const INSTANT_LANDING_WINDOW_MS = 60 * 60_000;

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

// which order: the success page's gateway payment id, or the meeting page's client link
export type PurchaseBy = { pid: string } | { mid: string; participant: string };

// an instant order paid within the window (paidAt is written before its room exists)
const freshInstant = (): Prisma.OrderWhereInput => ({
  type: OrderType.INSTANT,
  payment: {
    is: {
      payment: PaymentState.PAID,
      paidAt: { gte: new Date(Date.now() - INSTANT_LANDING_WINDOW_MS) },
    },
  },
});

const orderWhere = (by: PurchaseBy): Prisma.OrderWhereInput =>
  "pid" in by
    ? { payment: { is: { pid: by.pid } } }
    : {
        ...freshInstant(),
        // the client's own token on this meeting: never the consultant's
        meeting: {
          some: {
            mid: by.mid,
            participants: {
              some: { participant: by.participant, role: UserRole.USER },
            },
          },
        },
      };

/**
 * the meeting page: is this an instant order whose purchase event may still go out (paid within
 * the window, not handed out yet)? only then the page mounts the tracking. the claim checks again
 * @param oid the meeting's order
 */
export async function hasInstantPurchaseToSend(oid: number): Promise<boolean> {
  try {
    const count = await prisma.order.count({
      where: {
        oid,
        ...freshInstant(),
        NOT: { info: { has: PURCHASE_EVENT_SENT } },
      },
    });
    return count > 0;
  } catch {
    return false;
  }
}

/**
 * the purchase event of one order, handed out once per order wherever it's asked (the success
 * page, its instant review screen, the instant meeting page): the marker goes into the order's
 * info log in the same statement that checks for it and for PAID, so of every caller (a refresh,
 * another device, another page) only the one that wrote it gets the event
 * @param by the gateway payment id from the success page's url, or the client's meeting link
 */
export async function claimPurchaseEvent(
  by: PurchaseBy,
): Promise<PurchaseClaim> {
  const order = await prisma.order.findFirst({
    where: orderWhere(by),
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
