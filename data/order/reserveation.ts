import "server-only";
// prisma db
import prisma, { prismaAll } from "@/lib/database/db";

// packages
import { createHash } from "node:crypto";
import {
  endOfDay,
  endOfMonth,
  parse,
  startOfDay,
  startOfMonth,
} from "date-fns";

// prisma data
import { addWalletCredit, payPartiallyByWallet } from "@/data/wallet";
import { logBookedMeeting } from "@/data/meeting-log";

// lib
import { telegramAdmin } from "@/lib/api/telegram/telegram";

// hooks
import {
  onPaymentHold,
  onPaymentRefund,
  onPaymentSuccess,
  type PaidOptions,
} from "@/handlers/admin/order/payment";

// utils
import {
  orderInfoLabel,
  orderPriceLabel,
  withoutParticipantTokens,
} from "@/utils";
import { dateToString } from "@/utils/date";
import { paidSplit } from "@/utils/order-split";
import { dateTimeToString } from "@/utils/time";
import { logInvalidForm } from "@/utils/invalid-form";

import {
  CenterState,
  OrderOrigin,
  OrderType,
  PaymentState,
  UserRole,
} from "@/lib/generated/prisma/enums";
import { Prisma } from "@/lib/generated/prisma/client";
import { holdInstantPaymentIfTaken } from "@/data/instant-payment";
import { isClosingConsultant } from "@/data/consultant-closure";

// constants
import { UNPAID_HOLD_MINUTES } from "@/constants/booking";
import { PACKAGE_SESSION_MINUTES } from "@/constants/pricing";

// booking lock
import { lockConsultantBookings } from "@/data/booking/lock";
import type { DbTx } from "@/lib/database/tx";

// lib
import { startsNear } from "@/lib/booking/free-slot-where";

import { ReservationFormType, reservationSchema } from "@/schemas";

// reserve a new order (meeting) with owner
export const reserveConsultant = async (
  formdata: ReservationFormType,
  total: number,
  tax: number, // server-resolved — do not read from formdata.finance
  commissionRate: number, // server-resolved platform default commission
  origin: OrderOrigin = OrderOrigin.PLATFORM,
  commissionOverride?: number, // pleading orders: the server-resolved pleading share wins
  originalTotal?: number, // server-resolved price before the coupon (pre-tax) → Payment.originalTotal
) => {
  try {
    // parse
    const parsed = reservationSchema.safeParse(formdata);

    // validate (the refused fields are logged, never their values)
    if (!parsed.success) {
      logInvalidForm("reserve_consultant", parsed.error);
      return {
        state: false,
        code: "invalid",
        message: "بيانات النموذج غير صالحة، برجاء مراجعتها والمحاولة مرة أخرى",
      };
    }

    // data
    const data = parsed.data;

    // check time conflict (the booking client's own unpaid orders don't count against them)
    const conflict = await checkMeetingTimeConflict(
      data.cid,
      data.time,
      dateToString(data.date),
      { author: data.user, phone: data.phone },
    );

    if (conflict)
      return {
        state: false,
        code: "conflict",
        message: `هذا الموعد (${dateToString(data.date)} - ${data.time}) تم حجزه بالفعل، برجاء اختيار وقت آخر`,
      };

    // get owner data (unfiltered: booking works for center consultants too)
    const owner = await prismaAll.consultant.findFirst({
      where: { cid: data.cid },
      select: {
        name: true,
        commission: true,
        centerId: true,
        center: { select: { platformRate: true, status: true } },
      },
    });

    if (!owner || !owner.name)
      return {
        state: false,
        code: "owner_missing",
        message: "هذا المستشار غير متاح حالياً",
      };

    // a center consultant is bookable only while the center is published (no preview exception)
    if (owner.center && owner.center.status !== CenterState.PUBLISHED)
      return {
        state: false,
        code: "owner_missing",
        message: "هذا المستشار غير متاح حالياً",
      };

    // a consultant who asked to close the account takes no new booking
    if (await isClosingConsultant(data.cid))
      return {
        state: false,
        code: "owner_missing",
        message: "هذا المستشار غير متاح حالياً",
      };

    const { name, commission, centerId, center } = owner;

    // commission: a center order snapshots the center's % (100 - platformRate, centers spec §7.1);
    // otherwise the consultant's own rate, falling back to the SERVER default —
    // never the client's claimed rate
    // a pleading order passes its own share (finance/pleadingCommission), which wins over all
    const oCommission =
      commissionOverride !== undefined
        ? commissionOverride
        : center
          ? 100 - center.platformRate
          : commission
            ? commission
            : commissionRate;

    // client name
    const clinetName =
      data.hasBeneficiary && data.beneficiaryName
        ? data.beneficiaryName
        : data.name;

    // client phone
    const clientPhone =
      data.hasBeneficiary && data.beneficiaryPhone
        ? data.beneficiaryPhone
        : data.phone;

    // collaboration info
    const collaborator = await prisma.collaboration.findUnique({
      where: { id: data.collaboration ?? "" },
      select: { id: true, status: true },
    });

    // create new reservation: under the consultant's booking lock, the slot is checked again and
    // the order created in one transaction, so two bookings of one slot can't both pass the check
    const order = await prisma.$transaction(async (tx) => {
      await lockConsultantBookings(tx, data.cid);
      const taken = await checkMeetingTimeConflict(
        data.cid,
        data.time,
        dateToString(data.date),
        { author: data.user, phone: data.phone },
        tx,
      );
      if (taken) return null;

      return tx.order.create({
        data: {
          origin,
          author: data.user,
          consultantId: data.cid,
          centerId, // from the consultant, never from client input
          name: clinetName,
          phone: clientPhone,
          type: data.type,
          session: data.sessionType,
          sessionCount: data.sessions,
          packageId: data.package, // Pay() already validated ownership/activity
          meeting: {
            create: {
              session: 1,
              date: dateToString(data.date),
              time: data.time,
              // a package session is always PACKAGE_SESSION_MINUTES, whatever the form sent
              duration: data.package ? String(PACKAGE_SESSION_MINUTES) : data.duration,
            },
          },
          payment: {
            create: {
              total,
              originalTotal,
              commission: oCommission,
              tax, // server-resolved, matches what `total` was computed with
              payment: PaymentState.NEW,
              ...(origin === OrderOrigin.APP && { method: data.method }),
            },
          },
          info: [
            orderInfoLabel(
              null,
              "new",
              PaymentState.NEW,
              total,
              tax,
              oCommission,
              name,
              data.cid,
            ),
            ...(originalTotal !== undefined
              ? [orderPriceLabel("new", originalTotal, total)]
              : []),
          ],
          ...(data.hasBeneficiary
            ? {
                guest: {
                  create: {
                    name: data.name,
                    phone: data.phone,
                  },
                },
                gift: true,
              }
            : {}),
          ...(collaborator && collaborator.status
            ? { collaboratorId: collaborator.id }
            : {}),
        },
        include: {
          payment: true,
          meeting: {
            include: { participants: true },
          },
          consultant: {
            select: { userId: true, name: true, phone: true },
          },
        },
      });
    });

    // taken between the first check and the lock (another booking of this slot won)
    if (!order)
      return {
        state: false,
        code: "conflict",
        message: `هذا الموعد (${dateToString(data.date)} - ${data.time}) تم حجزه بالفعل، برجاء اختيار وقت آخر`,
      };

    // meeting log: the booking's first meeting (customer). it never throws
    await logBookedMeeting(order);

    if (data.notes && data.notes.trim().length > 0)
      await prisma.orderMessage.create({
        data: {
          content: data.notes.trim(),
          sender: UserRole.USER,
          orderId: order.oid,
          meetingId: order.meeting[0].mid,
        },
      });

    return { state: true, order };
  } catch (err) {
    console.error("reserveConsultant:", err);
    return {
      state: false,
      code: "error",
      message: "حدث خطأ أثناء إنشاء الطلب، برجاء المحاولة مرة أخرى",
    };
  }
};

// get reservation
export const checkMeetingTimeConflict = async (
  cid: number,
  time: string,
  date: string,
  // the booking client: their own unpaid orders don't hold the slot against them (back from the
  // payment screen and booking the same time again)
  own?: { author?: string | null; phone?: string | null },
  // the booking's transaction when called under lockConsultantBookings (data/booking/lock.ts)
  db: Pick<DbTx, "$queryRaw"> = prisma,
  // a reschedule's own meeting: it doesn't conflict with its new slot (a package's other
  // sessions still do)
  exceptMeeting?: string,
) => {
  try {
    // the same rule as the slot lists (lib/booking/free-slot-where.ts): another start within
    // CONFLICT_WINDOW_MINUTES, compared as real date-times so it works across midnight
    const near = (row: { date: Prisma.Sql; time: Prisma.Sql }) =>
      startsNear({ date, time }, row);

    const ownAuthor = own?.author && own.author !== "temp" ? own.author : null;
    const ownPhone = own?.phone || null;
    const notOwn = Prisma.sql`NOT (
      (${ownAuthor}::text IS NOT NULL AND o.author = ${ownAuthor}::text)
      OR (${ownPhone}::text IS NOT NULL AND o.phone = ${ownPhone}::text)
    )`;

    // check if order conflict: a paid order, or another client's unpaid order younger than
    // UNPAID_HOLD_MINUTES (it holds the slot while its client pays)
    const conflict = await db.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (
        SELECT 1
        FROM orders o
        JOIN meetings m ON o.oid = m."orderId"
        JOIN payments p ON p."orderId" = o.oid
        WHERE o."consultantId" = ${cid}
          AND ${near({ date: Prisma.sql`m.date`, time: Prisma.sql`m.time` })}
          ${exceptMeeting ? Prisma.sql`AND m.mid <> ${exceptMeeting}` : Prisma.empty}
          AND (
            p.payment = 'PAID'
            OR (
              p.payment IN ('NEW', 'PROCESSING')
              AND o.created_at > now() - make_interval(mins => ${UNPAID_HOLD_MINUTES}::int)
              AND ${notOwn}
            )
          )
      ) as exists
    `;

    // check if freesession
    const free = await db.$queryRaw<{ exists: boolean }[]>`
    SELECT EXISTS (
    SELECT 1
    FROM "free_sessions" fs
    WHERE fs."consultantId" = ${cid}
      AND ${near({ date: Prisma.sql`fs.date`, time: Prisma.sql`fs.time` })}
      ) as exists
    `;

    // no conflict
    return conflict[0].exists || free[0].exists;
  } catch {
    return false;
  }
};

// checks if this consultant has a paid session starting within the next
// 30 minutes, used to block them from going online for instant bookings
export const checkUpcomingPaidSession = async (cid: number) => {
  try {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    const nowHHMM = now.toTimeString().slice(0, 5);
    const in30 = new Date(now.getTime() + 30 * 60 * 1000);
    const in30HHMM = in30.toTimeString().slice(0, 5);

    const result = await prisma.$queryRaw<{ exists: boolean }[]>`
      SELECT EXISTS (
        SELECT 1
        FROM orders o
        JOIN meetings m ON o.oid = m."orderId"
        JOIN payments p ON p."orderId" = o.oid
        WHERE o."consultantId" = ${cid}
          AND m.date = ${today}
          AND m.time >= ${nowHHMM}
          AND m.time <= ${in30HHMM}
          AND p.payment = 'PAID'
      ) as exists
    `;

    return result[0]?.exists ?? false;
  } catch {
    return false;
  }
};

// get reservation
export const getReservationById = async (id: string) => {
  try {
    // get order
    const order = await prisma.order.findFirst({ where: { id: id } });

    // if not exist
    if (!order) return null;

    // if exist
    return order;
  } catch {
    return null;
  }
};

// get reservation
export const getReservationByOid = async (oid: number) => {
  try {
    // get order
    const order = await prisma.order.findFirst({
      where: { oid },
      include: {
        meeting: {
          include: {
            participants: true,
          },
        },
        program: true,
        payment: {
          include: {
            usedCoupon: true,
          },
        },
        guest: true,
        consultant: {
          select: { userId: true, name: true, phone: true },
        },
      },
    });

    // if not exist
    if (!order) return null;

    // if exist
    return order;
  } catch {
    return null;
  }
};

// get reservation
export const getReservationByPid = async (pid: string) => {
  try {
    // get order
    const order = await prisma.order.findFirst({
      where: { payment: { pid } },
      include: {
        payment: true,
        meeting: {
          include: {
            participants: true,
          },
        },
        scaleResult: {
          select: {
            id: true,
          },
        },
        consultant: {
          select: {
            userId: true,
            phone: true,
            name: true,
          },
        },
      },
    });

    // if not exist
    if (!order) return null;

    // if exist
    return order;
  } catch {
    return null;
  }
};

// get reservation
export const getReservationPidByOid = async (oid: number) => {
  try {
    // get order
    const order = await prisma.order.findFirst({
      where: { oid },
      select: { payment: { select: { pid: true } } },
    });

    // if not exist
    if (!order) return null;

    // if exist
    return order.payment?.pid;
  } catch {
    return null;
  }
};

// get all orders
export const getAllOrders = async () => {
  try {
    // get all orders
    const orders = await prisma.order.findMany();

    // if not exist
    if (!orders) return null;

    // return orders
    return orders;
  } catch {
    return null;
  }
};

// get all orders
export const getAllOrdersDesc = async () => {
  try {
    // get all orders
    const orders = await prisma.order.findMany({
      orderBy: {
        created_at: "desc",
      },
    });

    // if not exist
    if (!orders) return null;

    // return orders
    return orders;
  } catch {
    return null;
  }
};

// get all orders
export const getAllOrdersByAuthor = async (author: string) => {
  try {
    // get all orders
    const orders = await prisma.order.findMany({
      where: { author },
      orderBy: {
        created_at: "desc",
      },
      include: {
        meeting: true,
        payment: true,
        consultant: {
          select: {
            userId: true,
            phone: true,
            name: true,
          },
        },
      },
    });

    // if not exist
    if (!orders) return null;

    // return orders
    return orders;
  } catch {
    return null;
  }
};

// get all orders
export const getAllOwnersOrdersByAuthor = async (author: string) => {
  try {
    // get all orders
    const owner = await prisma.consultant.findFirst({
      where: { userId: author },
      select: { cid: true },
    });

    // if not exist
    if (!owner || !owner.cid) return null;

    // get all orders
    const orders = await prisma.order.findMany({
      where: { consultantId: owner?.cid },
      orderBy: {
        created_at: "desc",
      },
    });

    // if not exist
    if (!orders) return null;

    // return orders
    return orders;
  } catch {
    return null;
  }
};

// get all orders
export const getAllPaidOwnersOrdersByAuthor = async (author: string) => {
  try {
    // get all orders
    const owner = await prisma.consultant.findFirst({
      where: { userId: author },
      select: { cid: true },
    });

    // if not exist
    if (!owner || !owner.cid) return null;

    // get all orders
    const orders = await prisma.order.findMany({
      where: {
        consultantId: owner?.cid,
        payment: { payment: PaymentState.PAID },
      },
      orderBy: {
        created_at: "desc",
      },
      include: {
        payment: true,
        meeting: {
          include: {
            participants: true,
          },
        },
        orderMessages: {
          take: 1,
          orderBy: { createdAt: "asc" },
        },
        consultant: {
          select: {
            userId: true,
            phone: true,
            name: true,
          },
        },
      },
    });

    // if not exist
    if (!orders) return null;

    // return orders (to the consultant's browser: no participant tokens)
    return withoutParticipantTokens(orders);
  } catch {
    return null;
  }
};

// get all orders for user (user order page)
export const getAllOrdersByAuthorAndMonth = async (
  author: string,
  range: string,
) => {
  try {
    // parse month year to get month and year
    const pDate = parse(range, "MM-yyyy", new Date());

    // handle dates
    const startDate = startOfMonth(pDate);
    const endDate = endOfMonth(pDate);

    // Get all orders created in the specified month and year
    const orders = await prisma.order.findMany({
      where: {
        author,
        created_at: {
          gte: startDate,
          lt: endDate,
        },
      },
      include: {
        meeting: true,
        payment: true,
        consultant: {
          select: {
            userId: true,
            phone: true,
            name: true,
          },
        },
      },
    });

    // Return orders
    return orders;
  } catch {
    return null;
  }
};

// get all orders for owners (owner order page)
export const getAllOwnersOrdersByAuthorAndMonth = async (
  author: string,
  range: string,
) => {
  try {
    // get all orders
    const owner = await prisma.consultant.findFirst({
      where: { userId: author },
      select: { cid: true },
    });

    // if not exist
    if (!owner || !owner.cid) return null;

    // parse month year to get month and year
    const pDate = parse(range, "MM-yyyy", new Date());

    // handle dates
    const startDate = startOfMonth(pDate);
    const endDate = endOfMonth(pDate);

    // Get all orders created in the specified month and year
    const orders = await prisma.order.findMany({
      where: {
        consultantId: owner?.cid,
        created_at: {
          gte: startDate,
          lt: endDate,
        },
      },
    });

    // Return orders
    return orders;
  } catch {
    return null;
  }
};

// get all paid orders for owners (owner order page)
export const getPaidOwnersOrdersByAuthorAndMonth = async (
  author: string,
  range: string,
) => {
  try {
    // get all orders
    const owner = await prisma.consultant.findFirst({
      where: { userId: author },
      select: { cid: true },
    });

    // if not exist
    if (!owner || !owner.cid) return null;

    // parse month year to get month and year
    const pDate = parse(range, "MM-yyyy", new Date());

    // handle dates
    const startDate = startOfMonth(pDate);
    const endDate = endOfMonth(pDate);

    // get paid orders created in the specified month and year
    const orders = await prisma.order.findMany({
      where: {
        consultantId: owner?.cid,
        payment: { payment: PaymentState.PAID },
        created_at: {
          gte: startDate,
          lt: endDate,
        },
      },
      include: {
        payment: true,
        meeting: {
          include: {
            participants: true,
          },
        },
        orderMessages: {
          take: 1,
          orderBy: { createdAt: "asc" },
        },
        consultant: {
          select: {
            userId: true,
            phone: true,
            name: true,
          },
        },
      },
    });

    // Return orders (to the consultant's browser: no participant tokens)
    return withoutParticipantTokens(orders);
  } catch {
    return null;
  }
};

// get all paid orders for owners (owner order page)
export const getPaidOwnersOrdersByAuthorAndRange = async (
  author: string,
  start: string,
  end: string,
) => {
  try {
    // get all orders
    const owner = await prisma.consultant.findFirst({
      where: { userId: author },
      select: { cid: true },
    });

    // if not exist
    if (!owner || !owner.cid) return null;

    // handle dates
    const startDate = startOfDay(parse(start, "yyyy-MM-dd", new Date()));
    const endDate = endOfDay(parse(end, "yyyy-MM-dd", new Date()));

    // get paid orders created in the specified month and year
    const orders = await prisma.order.findMany({
      where: {
        consultantId: owner?.cid,
        payment: { payment: PaymentState.PAID },
        created_at: {
          gte: startDate,
          lt: endDate,
        },
      },
    });

    // Return orders
    return orders;
  } catch {
    return null;
  }
};

// get all paid orders for owners (owner order page)
export const getPaidOwnersOrdersByCidAndRange = async (
  cid: number,
  start: string,
  end: string,
) => {
  try {
    // handle dates
    const startDate = startOfDay(parse(start, "yyyy-MM-dd", new Date()));
    const endDate = endOfDay(parse(end, "yyyy-MM-dd", new Date()));

    // get paid orders created in the specified month and year
    const orders = await prisma.order.findMany({
      where: {
        consultantId: cid,
        payment: { payment: PaymentState.PAID },
        created_at: {
          gte: startDate,
          lt: endDate,
        },
      },
    });
    // Return orders
    return orders;
  } catch {
    return null;
  }
};

// get reservation payment status
export const getReservationPaymentByPid = async (pid: string) => {
  try {
    // get order
    const order = await prisma.order.findFirst({
      where: { payment: { pid } },
      // created_at: the amount checks accept old-formula amounts for pre-cutoff orders
      select: { payment: true, created_at: true },
    });

    // if not exist
    if (!order) return null;

    // if exist
    return order;
  } catch {
    return null;
  }
};

// get reservation payment status
export const getReservationPaymentByOid = async (oid: number) => {
  try {
    // get order
    const order = await prisma.order.findFirst({
      where: { oid },
      select: { payment: { select: { payment: true } } },
    });

    // if not exist
    if (!order || !order.payment) return null;

    // if exist
    return order.payment;
  } catch {
    return null;
  }
};

// update payment status
export const updateOrderStatus = async (pid: string, status: PaymentState) => {
  try {
    // current order payment state
    const order = await prisma.payment.findUnique({
      where: { pid },
      select: { payment: true },
    });

    // if the order doesn't exist
    if (!order) return null;

    // if the status is already the same
    if (order.payment === status) return true;

    // if paid
    if (status == PaymentState.PAID) {
      // update order
      const success = await orderStatusPaid(pid);
      // return success
      return success;
    }

    // if refund
    if (status == PaymentState.REFUND) {
      // update order
      const refund = await orderStatusRefund(pid);
      // return success
      return refund;
    }

    // if hold
    if (status == PaymentState.HOLD) {
      // update order
      await orderStatusHold(pid);
    }

    // update order
    const other = await prisma.payment.update({
      where: { pid },
      data: {
        payment: status,
        order: {
          update: {
            info: {
              push: `order's payment status changed to ${status} | modified_at: ${dateTimeToString(
                new Date(),
              )}`,
            },
          },
        },
      },
      select: { payment: true },
    });
    // if not return null
    return other;
  } catch {
    return null;
  }
};

// the payment states a dashboard mark-as-paid may start from (a webhook may start from any
// state but PAID, as before)
export const DASHBOARD_PAYABLE_STATES: PaymentState[] = [
  PaymentState.NEW,
  PaymentState.PROCESSING,
  PaymentState.HOLD,
];

export type OrderPaidStatus =
  | "paid"
  | "already_paid"
  | "not_allowed"
  | "hold"
  | "not_found"
  | "failed";

// order status to paid (separate function to add any adds on). the one PAID path for the
// webhooks (by pid) and the dashboard (by oid). the PAID write is a compare-and-set: only the
// caller whose conditional update moves the payment to PAID runs the side effects (meeting,
// notifications, wallet, daftra), so a repeated or concurrent call returns "already_paid" and
// does nothing
export const orderStatusPaid = async (
  key: string | { oid: number },
  options: PaidOptions = {},
): Promise<OrderPaidStatus> => {
  const where = typeof key === "string" ? { pid: key } : { orderId: key.oid };
  const dashboard = options.source === "dashboard";
  try {
    //  order
    const orderId = await prisma.payment.findUnique({
      where,
      select: { orderId: true },
    });

    // validate
    if (!orderId || !orderId.orderId) return "not_found";

    // get order
    const order = await prisma.order.findUnique({
      where: { oid: orderId.orderId },
      include: {
        payment: true,
        meeting: {
          include: {
            participants: true,
          },
        },
        program: true,
        guest: true,
        consultant: {
          select: {
            userId: true,
            name: true,
            phone: true,
          },
        },
      },
    });

    // validate
    if (!order || !order.payment) return "not_found";

    // order
    const payment = order.payment;

    // already paid: nothing at all
    if (payment.payment === PaymentState.PAID) return "already_paid";
    if (dashboard && !DASHBOARD_PAYABLE_STATES.includes(payment.payment))
      return "not_allowed";

    // the moment of the transition (real utc), for paidAt below
    const paidNow = new Date();

    // the claim: PAID only where it isn't PAID yet (the dashboard also only from its states)
    const claim = await prisma.payment.updateMany({
      where: {
        id: payment.id,
        payment: dashboard
          ? { in: DASHBOARD_PAYABLE_STATES }
          : { not: PaymentState.PAID },
      },
      data: { payment: PaymentState.PAID },
    });
    if (claim.count === 0) {
      // another caller won, or (dashboard) the state moved since the read
      const now = await prisma.payment.findUnique({
        where: { id: payment.id },
        select: { payment: true },
      });
      return now?.payment === PaymentState.PAID ? "already_paid" : "not_allowed";
    }

    // instant: under the booking's advisory lock, the consultant must still be free for this
    // session (no other PAID meeting at that time; a late payment also online, listable and no
    // other client paying); otherwise HOLD for a person: no meeting, no notification, no busy.
    // the dashboard's mark-as-paid is that person already, so it's never held here
    if (
      order.type === OrderType.INSTANT &&
      !dashboard &&
      (await holdInstantPaymentIfTaken(order, payment.id, payment.payment))
    )
      return "hold";

    // update wallet if it used. it runs before onPaymentSuccess, so a failed withdraw (HOLD)
    // sends no confirmation, telegram, invoice or pdf, and creates no room: only the alert below.
    // a later mark-as-paid from HOLD then runs the whole path once
    if (payment.wallet && payment.wallet > 0) {
      // wallet partial payment
      const wallet = await payPartiallyByWallet(
        order.author,
        order.oid,
        payment.total,
        payment.tax,
        payment.wallet,
      );
      // if withdraw form wallet have an issue
      if (!wallet) {
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            payment: PaymentState.HOLD,
            order: {
              update: {
                info: {
                  push: `order's payment status changed to ${
                    PaymentState.HOLD
                  } due to wallet withdraw issue | modified_at: ${dateTimeToString()}`,
                },
              },
            },
          },
        });
        console.error(`[payment] oid=${order.oid} wallet withdraw failed, payment set to HOLD`);
        await telegramAdmin(
          `wallet: order #${order.oid} wallet withdraw failed, payment set to ${PaymentState.HOLD}`,
        );
        // return
        return "hold";
      }
    }

    // paidAt: the claim's moment, written once the payment is really PAID (a failed wallet
    // withdraw above went to HOLD without it). only where it is still null: never overwritten
    await prisma.payment.updateMany({
      where: { id: payment.id, paidAt: null },
      data: { paidAt: paidNow },
    });

    // notify client & owner
    await onPaymentSuccess(order, options);

    // update order (PAID is already written by the claim)
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        payment: PaymentState.PAID,
        // center orders: platform/center split, written once (centers spec §7.1)
        ...paidSplit(order.centerId, payment),
        order: {
          update: {
            info: {
              push: `order's payment status changed to ${
                PaymentState.PAID
              } | modified_at: ${dateTimeToString(new Date())}`,
            },
          },
        },
      },
    });
    // return order
    return "paid";
  } catch {
    return "failed";
  }
};

// order status to paid (separate function to add any adds on)
export const orderStatusHold = async (pid: string) => {
  try {
    //  order
    const payment = await prisma.payment.findUnique({
      where: { pid },
      include: { order: true },
    });

    // if not exist
    if (!payment || !payment.order) return null;

    // notify client & owner
    await onPaymentHold(payment.order);
    // return order
    return true;
  } catch {
    return null;
  }
};

// order status to paid (separate function to add any adds on)
export const orderStatusRefund = async (pid: string) => {
  try {
    //  order
    const orderId = await prisma.payment.findUnique({
      where: { pid },
      select: { orderId: true },
    });

    // validate
    if (!orderId || !orderId.orderId) return;

    const order = await prisma.order.findUnique({
      where: { oid: orderId.orderId },
      include: {
        payment: true,
        meeting: {
          include: { participants: true },
        },
        consultant: {
          select: { userId: true, name: true, phone: true },
        },
      },
    });

    // validate
    if (!order) return false;

    // order
    const payment = order.payment;

    // payment utils
    if (payment && payment.payment === PaymentState.PAID) {
      // notify client & owner
      await onPaymentRefund(order, payment.wallet ?? 0);

      // update order
      await prisma.payment.update({
        where: { pid },
        data: {
          payment: PaymentState.REFUND,
          wallet: null,
          order: {
            update: {
              info: {
                push: `order's payment status changed to ${
                  PaymentState.REFUND
                } | modified_at: ${dateTimeToString(new Date())}`,
              },
            },
          },
        },
      });

      // wallet credit
      addWalletCredit(order.author, order.oid, payment.total, payment.tax);
    }

    // return order
    return true;
  } catch {
    return null;
  }
};

// get all repeated times for a data and owner
export const alreadyReservedTimes = async (cid: number, date: string) => {
  try {
    // get already reserved times
    const orders = await prisma.order.findMany({
      where: {
        consultantId: cid,
        payment: {
          payment: {
            in: [PaymentState.NEW, PaymentState.PROCESSING, PaymentState.PAID],
          },
        },
        meeting: {
          some: {
            date,
          },
        },
      },
      select: { meeting: { select: { time: true } } },
    });

    // array of times
    const timesSet = new Set<string>();

    for (const order of orders) {
      for (const m of order.meeting) {
        if (m.time) timesSet.add(m.time);
      }
    }

    return Array.from(timesSet);
  } catch {
    return null;
  }
};

// update order actual paid value
export const updateOrderPaidByOid = async (oid: number, total: number) => {
  try {
    await prisma.order.update({
      where: {
        oid,
      },
      data: {
        payment: { update: { paid: total, payment: PaymentState.PROCESSING } },
      },
      select: { payment: { select: { paid: true } } },
    });
    return true;
  } catch {
    return null;
  }
};

// get unpaid order
export const getUnpaidOrder = async (deadline: Date) => {
  try {
    return await prisma.order.findMany({
      where: {
        payment: {
          is: {
            payment: {
              in: [PaymentState.NEW, PaymentState.PROCESSING],
            },
          },
        },
        created_at: {
          lte: deadline,
        },
      },
      select: { oid: true },
    });
  } catch {
    return [];
  }
};

// cancel order
export const cancelOrderByOid = async (oid: number) => {
  try {
    await prisma.order.update({
      where: {
        oid,
      },
      data: {
        payment: { update: { payment: PaymentState.CANCELED } },
        info: {
          push: `order canceled by system due to non payment | modified_at: ${dateTimeToString(new Date())}`,
        },
      },
      select: { payment: true },
    });
    return true;
  } catch {
    return null;
  }
};

// cancel orders
export const cancelOrders = async (deadline: Date) => {
  try {
    const infoMessage = `order canceled by system due to non payment | modified_at: ${dateTimeToString(new Date())}`;

    // cancel stale payments
    const result = await prisma.$executeRaw`
      UPDATE payments
      SET payment = 'CANCELED', cancelled_at = NOW()
      WHERE payment IN ('NEW', 'PROCESSING')
        AND cancelled_at IS NULL
        AND "orderId" IN (
          SELECT oid FROM orders WHERE created_at <= ${deadline}
        )
    `;

    // push info to affected orders
    await prisma.$executeRaw`
      UPDATE orders
      SET info = array_append(info, ${infoMessage})
      WHERE oid IN (
        SELECT "orderId" FROM payments
        WHERE payment = 'CANCELED'
          AND cancelled_at >= NOW() - INTERVAL '5 seconds'
      )
    `;

    return result;
  } catch {
    return null;
  }
};

// the order info entry that marks "paid without a session room, admin alerted" (alert once)
const PAID_WITHOUT_ROOM = "alert: paid order without a session room";

// the PAID-first claim's safety net (the cancel-orders cron): site-paid orders (a gateway pid)
// that are PAID, created between `since` and `before`, with no room on any of their meetings,
// so onPaymentSuccess never finished. the marker goes into the order's info log in the same
// statement that checks for it, so each order is returned (and alerted) once. nothing is fixed.
// dashboard-created orders (no pid) are left out: with notify off they never get a room
export const markPaidOrdersWithoutRoom = async (since: Date, before: Date) => {
  try {
    const rows = await prisma.$queryRaw<{ oid: number }[]>`
      UPDATE orders o
      SET info = array_append(o.info, ${PAID_WITHOUT_ROOM})
      WHERE o.oid IN (
        SELECT c.oid FROM orders c
        JOIN payments p ON p."orderId" = c.oid
        WHERE p.payment = 'PAID'
          AND p.pid IS NOT NULL AND p.pid <> ''
          AND c.created_at >= ${since}
          AND c.created_at <= ${before}
          AND NOT (${PAID_WITHOUT_ROOM} = ANY(COALESCE(c.info, '{}')))
          AND NOT EXISTS (SELECT 1 FROM rooms r WHERE r."orderId" = c.oid)
          AND NOT EXISTS (
            SELECT 1 FROM rooms r JOIN meetings m ON r."meetingId" = m.mid
            WHERE m."orderId" = c.oid
          )
        ORDER BY c.oid
        LIMIT 20
      )
        AND NOT (${PAID_WITHOUT_ROOM} = ANY(COALESCE(o.info, '{}')))
      RETURNING o.oid
    `;
    return rows.map((row) => row.oid);
  } catch {
    return null;
  }
};

// past 3 days paid orders
export const getPaidPast3Days = async () => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 3);

  const orders = await prisma.order.findMany({
    where: {
      created_at: { gte: start },
      payment: { payment: PaymentState.PAID },
      // public ticker: platform orders only
      centerId: null,
    },
    select: {
      id: true,
      name: true,
      consultant: { select: { name: true } },
    },
    orderBy: { created_at: "desc" },
    take: 30,
  });

  // this goes to every home page visitor: a masked name and an opaque key, never the
  // client's full name or the order id (the key stays stable so "seen" tracking still works)
  return orders.map((order) => ({
    id: createHash("sha256").update(order.id).digest("base64url").slice(0, 16),
    name: maskClientName(order.name),
    consultant: { name: order.consultant.name },
  }));
};

// same masking the home notification applies (first and last letter), so the page renders the same
function maskClientName(name: string): string {
  const n = name.trim();
  if (n.length <= 2) return n[0] + "*";
  if (n.length === 3) return n[0] + "*" + n[n.length - 1];
  return n[0] + "*".repeat(n.length - 2) + n[n.length - 1];
}
