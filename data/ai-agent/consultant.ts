import "server-only";

// shwerni ai agent: the consultant mode's database reads. every query is scoped to the session
// consultant's own cid (lib/ai-agent/client.ts), never one from the model or the history: another
// consultant's order and a missing one read the same (null). no phone, email, link or participant
// token is read here; the client's name only (the tools keep its first word)

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { Prisma } from "@/lib/generated/prisma/client";
import { PaymentState, SessionType } from "@/lib/generated/prisma/enums";

// constants
import { UNPAID_HOLD_MINUTES } from "@/constants/booking";

// lib
import { startsNear } from "@/lib/booking/free-slot-where";

// utils
import { dateToWeekDay } from "@/utils/date";

// one weekly time on a day: booked by a paid session (or a free session) within the conflict
// window, or held by an unpaid booking younger than UNPAID_HOLD_MINUTES (freeSlotWhere's rules,
// one at a time, so the consultant sees why a time isn't free)
export type ConsultantSlotRow = { time: string; booked: boolean; held: boolean };

// one of the consultant's sessions
export type ConsultantMeetingRow = {
  mid: string;
  session: number;
  date: string;
  time: string;
  duration: number;
  done: boolean;
  // every participant attended (and there is at least one)
  attended: boolean;
};

// one of the consultant's paid orders
export type ConsultantOrderRow = {
  oid: number;
  clientName: string;
  // a package or a program (SessionType MULTIPLE)
  multiple: boolean;
  sessionCount: number;
  meetings: ConsultantMeetingRow[];
};

/**
 * the consultant's weekly times for a day's weekday, each with what holds it that day
 * @param cid the session consultant's cid
 * @param date yyyy-MM-dd (riyadh)
 */
export async function getConsultantDaySlots(cid: number, date: string): Promise<ConsultantSlotRow[]> {
  // the weekday of that calendar day, independent of the server's time zone (isBookableSlot's way)
  const weekday = dateToWeekDay(new Date(`${date}T12:00:00Z`));
  const near = (row: { date: Prisma.Sql; time: Prisma.Sql }) => startsNear({ date, time: Prisma.sql`ct."time"` }, row);
  return prisma.$queryRaw<ConsultantSlotRow[]>`
    SELECT DISTINCT
      ct."time" AS "time",
      (
        EXISTS (
          SELECT 1
          FROM "orders" o
          JOIN "payments" p ON p."orderId" = o.oid
          JOIN "meetings" m ON m."orderId" = o.oid
          WHERE o."consultantId" = ct."consultantId"
            AND p."payment" = ${PaymentState.PAID}
            AND ${near({ date: Prisma.sql`m."date"`, time: Prisma.sql`m."time"` })}
        )
        OR EXISTS (
          SELECT 1
          FROM "free_sessions" fs
          WHERE fs."consultantId" = ct."consultantId"
            AND ${near({ date: Prisma.sql`fs."date"`, time: Prisma.sql`fs."time"` })}
        )
      ) AS "booked",
      EXISTS (
        SELECT 1
        FROM "orders" o
        JOIN "payments" p ON p."orderId" = o.oid
        JOIN "meetings" m ON m."orderId" = o.oid
        WHERE o."consultantId" = ct."consultantId"
          AND p."payment" IN (${PaymentState.NEW}, ${PaymentState.PROCESSING})
          AND o."created_at" > now() - make_interval(mins => ${UNPAID_HOLD_MINUTES}::int)
          AND ${near({ date: Prisma.sql`m."date"`, time: Prisma.sql`m."time"` })}
      ) AS "held"
    FROM "consultant_timings" ct
    WHERE ct."consultantId" = ${cid}
      AND ct."day" = ${weekday}::"Weekday"
    ORDER BY 1
  `;
}

const MEETING_SELECT = {
  mid: true,
  session: true,
  date: true,
  time: true,
  duration: true,
  done: true,
  participants: { select: { attended: true } },
} satisfies Prisma.MeetingSelect;

type MeetingRow = Prisma.MeetingGetPayload<{ select: typeof MEETING_SELECT }>;

const toMeeting = (m: MeetingRow): ConsultantMeetingRow => ({
  mid: m.mid,
  session: m.session,
  date: m.date,
  time: m.time,
  duration: Number.parseInt(m.duration, 10) || 0,
  done: m.done,
  attended: m.participants.length > 0 && m.participants.every((p) => p.attended),
});

/**
 * the consultant's paid sessions on a day, with their orders (the dashboard's filter: his orders
 * with payment PAID)
 * @param cid the session consultant's cid
 * @param date yyyy-MM-dd (riyadh)
 */
export async function getConsultantDayOrders(cid: number, date: string): Promise<ConsultantOrderRow[]> {
  const meetings = await prisma.meeting.findMany({
    where: { date, orders: { consultantId: cid, payment: { payment: PaymentState.PAID } } },
    select: {
      ...MEETING_SELECT,
      orders: { select: { oid: true, name: true, session: true, sessionCount: true } },
    },
    orderBy: [{ time: "asc" }, { session: "asc" }],
  });
  return meetings.map(({ orders, ...m }) => ({
    oid: orders.oid,
    clientName: orders.name,
    multiple: orders.session === SessionType.MULTIPLE,
    sessionCount: orders.sessionCount,
    meetings: [toMeeting(m)],
  }));
}

/**
 * one of the consultant's paid orders with all its sessions, or null: not his, not paid, or no
 * such order (the same answer)
 * @param cid the session consultant's cid
 * @param oid the order number
 */
export async function getConsultantOrder(cid: number, oid: number): Promise<ConsultantOrderRow | null> {
  const order = await prisma.order.findFirst({
    where: { oid, consultantId: cid, payment: { payment: PaymentState.PAID } },
    select: {
      oid: true,
      name: true,
      session: true,
      sessionCount: true,
      meeting: { select: MEETING_SELECT, orderBy: { session: "asc" } },
    },
  });
  if (!order) return null;
  return {
    oid: order.oid,
    clientName: order.name,
    multiple: order.session === SessionType.MULTIPLE,
    sessionCount: order.sessionCount,
    meetings: order.meeting.map(toMeeting),
  };
}
