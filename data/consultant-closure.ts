import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// consultants close their account through support (they settle the dues). the requests sent from the
// app before 2027-01 stay for support: nothing creates one or closes an account from here any more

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
