import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { ConsultantState, OnlineStatus, PaymentState } from "@/lib/generated/prisma/enums";

// prisma data
import { anonymizeUserInTx, deletionBlockers } from "@/data/account-deletion";

// constants
import {
  CLOSURE_BLOCKERS,
  DELETED_USER_LABEL,
  type ClosureBlockerCode,
} from "@/constants/account";

export type ClosureBlocker = { code: ClosureBlockerCode; message: string };

export interface ConsultantClosureRow {
  consultantId: number;
  userId: string;
  requestedAt: Date;
  earningsPaidAt: Date | null;
  closedAt: Date | null;
}

const closureSelect = {
  consultantId: true,
  userId: true,
  requestedAt: true,
  earningsPaidAt: true,
  closedAt: true,
} as const;

// the consultant's closure request, null without one
export function getConsultantClosure(cid: number): Promise<ConsultantClosureRow | null> {
  return prisma.consultantClosure.findUnique({ where: { consultantId: cid }, select: closureSelect });
}

/**
 * has this consultant asked to close the account? then no new booking and no profile edit. a
 * failed read (e.g. before the table exists) counts as no: bookings go on as before (a closing
 * consultant is hidden anyway). read it outside a booking's transaction
 */
export async function isClosingConsultant(cid: number): Promise<boolean> {
  try {
    const row = await prisma.consultantClosure.findUnique({
      where: { consultantId: cid },
      select: { id: true },
    });
    return !!row;
  } catch (error) {
    console.error(
      `[closure] cid=${cid} read failed`,
      error instanceof Error ? error.message : "unknown error",
    );
    return false;
  }
}

/**
 * what stops the closure: a PAID order with this consultant whose meeting hasn't ended, or with
 * sessions still to be booked (a package or a program), the clients' deletion rule
 * (deletionBlockers) by the consultant's orders; and the clients' blockers for the account's own
 * bookings, wallet and refunds (their messages), since closing anonymizes the user too. checked on
 * the request and again at closing. unsettled dues aren't listed here: the request is taken, and the
 * account stays open until the admin marks the payout (earningsPaidAt, closuresDue)
 * @param cid the consultant
 * @param userId the consultant's user
 */
export async function closureBlockers(cid: number, userId: string): Promise<ClosureBlocker[]> {
  const [[sessions], own] = await Promise.all([
    prisma.$queryRaw<{ upcoming: boolean }[]>`
    SELECT EXISTS (
      SELECT 1
      FROM orders o
      JOIN payments p ON p."orderId" = o.oid
      WHERE o."consultantId" = ${cid}
        AND p.payment = ${PaymentState.PAID}::"PaymentState"
        AND (
          -- a meeting not done whose end (riyadh date + time + duration) is still ahead
          EXISTS (
            SELECT 1 FROM meetings m
            WHERE m."orderId" = o.oid
              AND m.done = false
              AND m.date ~ '^\\d{4}-\\d{2}-\\d{2}$'
              AND m.time ~ '^\\d{2}:\\d{2}$'
              AND ((m.date || ' ' || m.time)::timestamp AT TIME ZONE 'Asia/Riyadh')
                  + make_interval(mins => COALESCE(NULLIF(regexp_replace(m.duration, '\\D', '', 'g'), '')::int, 60))
                  > now()
          )
          -- sessions of a package (or a program) still to be booked
          OR o."sessionCount" > (SELECT count(*) FROM meetings m WHERE m."orderId" = o.oid)
        )
    ) AS upcoming
  `,
    deletionBlockers(userId),
  ]);

  const blockers: ClosureBlocker[] = [];
  if (sessions?.upcoming) {
    blockers.push({ code: "upcoming_sessions", message: CLOSURE_BLOCKERS.upcoming_sessions });
  }
  // one line per code (the app keys them by it): the consultant's own sessions come first
  return [...blockers, ...own.filter((o) => !blockers.some((b) => b.code === o.code))];
}

/**
 * the closure request, in one transaction: the row, and the profile hidden at once (the
 * consultant's switch off, statusA HIDDEN, offline for instant sessions)
 * @returns the request and the consultant's center (for the cache purge), or null when a request
 * already exists (two requests at once)
 */
export async function createConsultantClosure(
  cid: number,
  userId: string,
): Promise<{ closure: ConsultantClosureRow; centerId: number | null } | null> {
  try {
    return await prisma.$transaction(async (tx) => {
      const closure = await tx.consultantClosure.create({
        data: { consultantId: cid, userId },
        select: closureSelect,
      });
      const consultant = await tx.consultant.update({
        where: { cid },
        data: {
          status: false,
          statusA: ConsultantState.HIDDEN,
          online_status: OnlineStatus.OFFLINE,
        },
        select: { centerId: true },
      });
      return { closure, centerId: consultant.centerId };
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return null;
    throw error;
  }
}

// the requests the admin dashboard marked paid out (earningsPaidAt) and not closed yet
export function closuresDue(take = 50): Promise<ConsultantClosureRow[]> {
  return prisma.consultantClosure.findMany({
    where: { closedAt: null, earningsPaidAt: { not: null } },
    orderBy: { earningsPaidAt: "asc" },
    select: closureSelect,
    take,
  });
}

/**
 * close the account, in one transaction (anonymize, never a hard delete):
 * - the consultant row stays, its personal data goes: name and phone → DELETED_USER_LABEL, the
 *   profile text, photos and files emptied, hidden and offline; the bank account (iban) deleted
 * - no booking ever again: weekly timings and dates' own times deleted, free sessions and packages
 *   switched off
 * - the user: the clients' deletion (anonymizeUserInTx: name, phone, email, sessions, push tokens)
 * - kept as they are: orders, payments, invoices, dues, chats and reviews (the financial records
 *   now show the anonymized name), signed pleading documents, issued certificates
 * - the request gets closedAt
 */
export async function closeConsultantAccount(closure: ConsultantClosureRow): Promise<void> {
  const cid = closure.consultantId;
  const label = DELETED_USER_LABEL;

  await prisma.$transaction(
    async (tx) => {
      await tx.consultant.update({
        where: { cid },
        data: {
          name: label,
          phone: label,
          title: "",
          nabout: "",
          neducation: [],
          nexperiences: [],
          image: null,
          pendingImage: null,
          cv: null,
          edu: null,
          cert: null,
          info: null,
          adminNote: null,
          status: false,
          statusA: ConsultantState.HIDDEN,
          online_status: OnlineStatus.OFFLINE,
          online_at: null,
        },
      });
      await tx.bankAccount.deleteMany({ where: { consultantId: cid } });

      await tx.consultantTiming.deleteMany({ where: { consultantId: cid } });
      await tx.consultantDayOverride.deleteMany({ where: { consultantId: cid } });
      await tx.freeTimings.updateMany({ where: { consultantId: cid }, data: { status: false } });
      await tx.package.updateMany({ where: { consultantId: cid }, data: { isActive: false } });

      await anonymizeUserInTx(tx, closure.userId);

      await tx.consultantClosure.update({
        where: { consultantId: cid },
        data: { closedAt: new Date() },
      });
    },
    // the clients' deletion plus about 8 statements: the same room as anonymizeAccount, and more
    { maxWait: 10_000, timeout: 45_000 },
  );
}
