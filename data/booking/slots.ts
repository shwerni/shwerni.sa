import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// lib
import { dayTimes } from "@/lib/booking/day-times";
import { freeSlotWhere } from "@/lib/booking/free-slot-where";

// utils
import { add25Minutes, getDatesAhead } from "@/utils/date";

// constants
import { BOOKING_WINDOW_DAYS } from "@/constants/booking";

// types
import type { DbTx } from "@/lib/database/tx";

/**
 * is this a free slot the client can book now? the slot lists' own rule (one of the consultant's
 * times on that date, dayTimes: the date's own times or its weekday's weekly ones; freeSlotWhere)
 * in the same window (BOOKING_WINDOW_DAYS from riyadh now + 25 minutes) as PayReconciliation's
 * slot check and the website's date step (PickDateTime): a day without times, a past time or a
 * taken slot fails. shared by the app's create route and the package next-session pick
 * @param date yyyy-MM-dd (riyadh)
 * @param time HH:mm
 * @param exceptOrders the client's own unpaid orders at this slot (ownUnpaidAtSlot)
 * @param db the booking's transaction when called under lockConsultantBookings
 * @param exceptMeeting a reschedule's own meeting (it doesn't block its new slot)
 */
export async function isBookableSlot(
  cid: number,
  date: string,
  time: string,
  exceptOrders: number[] = [],
  db: Pick<DbTx, "$queryRaw"> = prisma,
  exceptMeeting?: string,
): Promise<boolean> {
  const lead = add25Minutes();
  if (!getDatesAhead(BOOKING_WINDOW_DAYS, lead.iso).includes(date)) return false;
  const after = date === lead.date ? lead.time : null;
  const [row] = await db.$queryRaw<{ free: boolean }[]>`
    SELECT EXISTS (
      SELECT 1
      FROM ${dayTimes(date, cid)} ct
      WHERE
        ct."time" = ${time}${freeSlotWhere({ date, after, exceptOrders, exceptMeeting })}
    ) AS free
  `;
  return row?.free === true;
}
