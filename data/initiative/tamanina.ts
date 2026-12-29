import "server-only";
// prisma db
import prisma from "@/lib/database/db";

// prisma data
import { logBookedMeeting } from "@/data/meeting-log";
import { cancelOrderByOid, orderStatusPaid } from "@/data/order/reserveation";
import { lockConsultantBookings } from "@/data/booking/lock";

// lib
import { telegramAdmin } from "@/lib/api/telegram/telegram";
import { notifyTamaninaBooked } from "@/lib/notifications/tamanina";

// prisma types
import {
  Categories,
  OrderOrigin,
  OrderType,
  PaymentState,
  SessionType,
} from "@/lib/generated/prisma/enums";

// constants
import { UNPAID_HOLD_MINUTES } from "@/constants/booking";
import {
  TAMANINA,
  TAMANINA_ORDER_LABEL,
  TAMANINA_ORDER_MARK,
  getInitiativeSlots,
  isSlotAhead,
  sessionsOverlap,
  type TamaninaCid,
} from "@/constants/initiative/tamanina";

// utils
import { orderInfoLabel } from "@/utils";
import { meetingDateTime } from "@/utils/date";

// types
import type { DbTx } from "@/lib/database/tx";

// the free orders of the initiative «طمأنينة» (constants/initiative/tamanina.ts): availability, the
// create under the booking locks, and the confirmation through the shared PAID path. temporary

// ─── reads ────────────────────────────────────────────────────────────────────

type Db = Pick<DbTx, "meeting" | "freeSession">;

// a stored length that doesn't parse holds an hour, never less
const FALLBACK_MINUTES = 60;

// an order that holds its slot: PAID, or unpaid and younger than UNPAID_HOLD_MINUTES (the rule
// of the normal booking's checkMeetingTimeConflict and freeSlotWhere). the hold is measured on the
// real clock, never the preview one
const activeOrderWhere = () => ({
  OR: [
    { payment: { payment: PaymentState.PAID } },
    {
      payment: { payment: { in: [PaymentState.NEW, PaymentState.PROCESSING] } },
      created_at: { gt: new Date(Date.now() - UNPAID_HOLD_MINUTES * 60_000) },
    },
  ],
});

/**
 * the day's slot times this consultant can't take: a slot overlaps a meeting of an active order
 * (any kind: paid, package, instant, the initiative's own, an unpaid one still on hold), with the
 * meeting's own length, or a free session (the old free-sessions feature)
 * @param db prisma, or the booking's transaction
 * @param cid the consultant
 */
export async function takenTamaninaTimes(db: Db, cid: number): Promise<Set<string>> {
  const [meetings, free] = await Promise.all([
    db.meeting.findMany({
      where: {
        date: TAMANINA.date,
        orders: { consultantId: cid, ...activeOrderWhere() },
      },
      select: { time: true, duration: true },
    }),
    db.freeSession.findMany({
      where: { consultantId: cid, date: TAMANINA.date },
      select: { time: true, duration: true },
    }),
  ]);

  const busy = [...meetings, ...free]
    .filter((row) => /^\d{2}:\d{2}$/.test(row.time))
    .map((row) => {
      const minutes = Number(row.duration);
      return {
        start: meetingDateTime(TAMANINA.date, row.time),
        minutes: Number.isFinite(minutes) && minutes > 0 ? minutes : FALLBACK_MINUTES,
      };
    });

  const taken = new Set<string>();
  for (const slot of getInitiativeSlots()) {
    if (
      busy.some((b) =>
        sessionsOverlap(slot.startsAt, TAMANINA.durationMinutes, b.start, b.minutes),
      )
    )
      taken.add(slot.time);
  }
  return taken;
}

export type TamaninaConsultant = {
  cid: number;
  name: string;
  image: string | null;
  category: Categories | null;
  title: string | null;
};

/**
 * the two consultants as the page shows them: the configured name and photo, with the category and
 * title from the database (null when the row is missing)
 */
export async function getTamaninaConsultants(): Promise<TamaninaConsultant[]> {
  const cids = TAMANINA.consultants.map((c) => c.cid);
  const rows = await prisma.consultant.findMany({
    where: { cid: { in: cids } },
    select: { cid: true, image: true, category: true, title: true },
  });
  return TAMANINA.consultants.map((c) => {
    const row = rows.find((r) => r.cid === c.cid);
    return {
      cid: c.cid,
      name: c.name,
      image: c.image ?? (row?.image || null),
      category: row?.category ?? null,
      title: row?.title ?? null,
    };
  });
}

export type TamaninaSlotState = { time: string; available: boolean };
export type TamaninaAvailability = { cid: number; slots: TamaninaSlotState[] }[];

/**
 * each consultant's slots: available when ahead of now by the lead time and not taken
 * @param now the current instant (the preview clock in development)
 */
export async function getTamaninaAvailability(now: Date): Promise<TamaninaAvailability> {
  return Promise.all(
    TAMANINA.consultants.map(async ({ cid }) => {
      const taken = await takenTamaninaTimes(prisma, cid);
      return {
        cid,
        slots: getInitiativeSlots().map((slot) => ({
          time: slot.time,
          available: isSlotAhead(slot, now) && !taken.has(slot.time),
        })),
      };
    }),
  );
}

// ─── booking ──────────────────────────────────────────────────────────────────

export type TamaninaBookInput = {
  cid: TamaninaCid;
  time: string; // a slot of the day, already checked by the action
  name: string;
  phone: string; // normalized (toAccountPhone)
  author: string; // the session's user id, or "temp" for a guest (as the normal booking)
};

export type TamaninaBookResult =
  | { state: "booked"; oid: number }
  | { state: "phone_used" }
  | { state: "slot_taken" }
  | { state: "unavailable" }
  | { state: "failed" };

// one initiative booking at a time (every consultant), so the one-per-phone check can't be passed
// twice. taken before the consultant's own lock; normal bookings never take it, so no lock cycle
async function lockTamanina(tx: DbTx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${TAMANINA_ORDER_MARK}))`;
}

/**
 * the free order: under the initiative's lock and the consultant's booking lock, the phone and the
 * slot are checked and the order created in one transaction (two confirms of one slot: one order).
 * the order: price 0, no tax, no commission, 30 minutes, the daftra skip set, marked in its info
 * @param input the checked booking
 */
export async function createTamaninaOrder(
  input: TamaninaBookInput,
): Promise<TamaninaBookResult> {
  const consultant = await prisma.consultant.findFirst({
    where: { cid: input.cid },
    select: { name: true },
  });
  if (!consultant) return { state: "unavailable" };

  const created = await prisma.$transaction(async (tx) => {
    await lockTamanina(tx);
    await lockConsultantBookings(tx, input.cid);

    // one free session per phone, across both consultants
    const used = await tx.order.count({
      where: {
        phone: input.phone,
        info: { has: TAMANINA_ORDER_MARK },
        ...activeOrderWhere(),
      },
    });
    if (used > 0) return { state: "phone_used" as const };

    // the slot, against every active order of the consultant
    const taken = await takenTamaninaTimes(tx, input.cid);
    if (taken.has(input.time)) return { state: "slot_taken" as const };

    const order = await tx.order.create({
      data: {
        origin: OrderOrigin.PLATFORM,
        type: OrderType.SCHEDULED,
        author: input.author,
        consultantId: input.cid,
        name: input.name,
        phone: input.phone,
        session: SessionType.ONCE,
        sessionCount: 1,
        // never an invoice: free, and the skip's name shows the initiative in the dashboard
        daftraSkip: true,
        daftraSkipByName: TAMANINA_ORDER_LABEL,
        daftraSkipAt: new Date(),
        meeting: {
          create: {
            session: 1,
            date: TAMANINA.date,
            time: input.time,
            duration: String(TAMANINA.durationMinutes),
          },
        },
        payment: {
          create: {
            total: 0,
            originalTotal: 0,
            commission: 0,
            tax: 0,
            payment: PaymentState.NEW,
          },
        },
        info: [
          orderInfoLabel(null, "new", PaymentState.NEW, 0, 0, 0, consultant.name, input.cid),
          TAMANINA_ORDER_MARK,
          TAMANINA_ORDER_LABEL,
        ],
      },
      select: {
        oid: true,
        meeting: {
          select: { mid: true, session: true, date: true, time: true, duration: true },
        },
      },
    });
    return { state: "created" as const, order };
  });

  if (created.state !== "created") return created;

  // meeting log: the booking's first meeting (customer). it never throws
  await logBookedMeeting(created.order);

  return confirmTamaninaOrder(created.order.oid);
}

/**
 * the shared PAID path (orderStatusPaid: the PAID claim, the meeting room, paidAt), without daftra
 * and without its new-order messages; the initiative sends its own (no amount in them).
 * not "paid": the payment's state decides. PAID (the claim went through, a later step failed): the
 * booking stands. otherwise the order is canceled (the system's cancel), so its slot and phone are
 * free again at once and the client gets an error; a retry books afresh, nothing is sent twice
 * @param oid the new free order
 */
async function confirmTamaninaOrder(oid: number): Promise<TamaninaBookResult> {
  const status = await orderStatusPaid({ oid }, { daftra: false, notifications: false }).catch(
    () => "failed" as const,
  );
  if (status !== "paid") {
    const payment = await prisma.payment.findUnique({
      where: { orderId: oid },
      select: { payment: true },
    });
    if (payment?.payment !== PaymentState.PAID) {
      await cancelOrderByOid(oid);
      await telegramAdmin(`tamanina: order #${oid} not confirmed (${status}), canceled`);
      return { state: "failed" };
    }
    await telegramAdmin(`tamanina: order #${oid} paid, but the confirm reported ${status}`);
  }

  const order = await prisma.order.findUnique({
    where: { oid },
    include: {
      payment: true,
      meeting: { include: { participants: true } },
      program: true,
      guest: true,
      consultant: { select: { userId: true, name: true, phone: true } },
    },
  });
  if (order) await notifyTamaninaBooked(order);

  return { state: "booked", oid };
}
