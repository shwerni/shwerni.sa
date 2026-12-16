import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import type { PaymentMethod } from "@/lib/generated/prisma/enums";

// what a client page shows of an order's payment (components/clients/shared/order-table.tsx):
// the cost before VAT, the VAT and the method. nothing else of the payment row
export type OrderPaymentShown = {
  total: number;
  tax: number;
  method: PaymentMethod | null;
};

// who may see an order's payment: whether it's a gift, its author and its payer's phone (the
// Guest row; on a gift order Order.name/phone are the beneficiary)
export const getOrderPaymentAudience = async (oid: number) => {
  try {
    return await prisma.order.findUnique({
      where: { oid },
      select: { gift: true, author: true, guest: { select: { phone: true } } },
    });
  } catch {
    return null;
  }
};

// the shown payment fields only. read only once the viewer may see them
// (handlers/clients/payment-view.ts)
export const getOrderPaymentShown = async (
  oid: number,
): Promise<OrderPaymentShown | null> => {
  try {
    return await prisma.payment.findUnique({
      where: { orderId: oid },
      select: { total: true, tax: true, method: true },
    });
  } catch {
    return null;
  }
};

// a logged-in account's phone, to match a gift order's payer (the Guest row's phone)
export const getAccountPhone = async (id: string) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id },
      select: { phone: true },
    });
    return user?.phone ?? null;
  } catch {
    return null;
  }
};
