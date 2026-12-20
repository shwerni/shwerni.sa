import "server-only";

// utils
import { HttpError } from "@/lib/api/http-error";
import { purgeConsultantPricing } from "@/lib/cache/consultant-pricing";

// prisma data
import { getOwnerApprovalByUser } from "@/data/consultant";
import { consumeDeletionCode, sendDeletionCode } from "@/data/account-deletion";
import {
  closureBlockers,
  createConsultantClosure,
  getConsultantClosure,
  type ClosureBlocker,
  type ConsultantClosureRow,
} from "@/data/consultant-closure";

// constants
import {
  CLOSURE_BLOCKED,
  DELETION_CODE_INVALID,
  DELETION_CODE_RATE_LIMITED,
  DELETION_CODE_TTL_SECONDS,
  DELETION_NO_PHONE,
} from "@/constants/account";

// a consultant's account closure, for the app's GET / POST owner/account/closure. the user always
// comes from the caller's session, the consultant from the database. failures are HttpErrors

// "none": not asked; "requested": hidden, waiting for the payout (earningsPaidAt) and the daily
// closing; "closed" is only ever seen by the admin (the account can't sign in after it)
export type ClosureState = "none" | "requested" | "closed";

export interface OwnerClosureStatus {
  status: ClosureState;
  requestedAt: Date | null;
  earningsPaidAt: Date | null;
  closedAt: Date | null;
  // what stops a request now (empty = can request); empty once requested
  blockers: ClosureBlocker[];
}

const NO_CONSULTANT = "لا يوجد ملف مستشار لهذا الحساب";

// the signed-in owner's consultant id, or 404
async function ownerCid(userId: string): Promise<number> {
  const consultant = await getOwnerApprovalByUser(userId);
  if (!consultant) throw new HttpError(NO_CONSULTANT, 404);
  return consultant.cid;
}

const asStatus = (closure: ConsultantClosureRow): OwnerClosureStatus => ({
  status: closure.closedAt ? "closed" : "requested",
  requestedAt: closure.requestedAt,
  earningsPaidAt: closure.earningsPaidAt,
  closedAt: closure.closedAt,
  blockers: [],
});

// GET owner/account/closure: the request's state, or the blockers before one
export async function ownerClosureStatus(userId: string): Promise<OwnerClosureStatus> {
  const cid = await ownerCid(userId);
  const closure = await getConsultantClosure(cid);
  if (closure) return asStatus(closure);

  return {
    status: "none",
    requestedAt: null,
    earningsPaidAt: null,
    closedAt: null,
    blockers: await closureBlockers(cid, userId),
  };
}

// any blocker → 409 with the list
async function assertNoBlockers(cid: number, userId: string): Promise<void> {
  const blockers = await closureBlockers(cid, userId);
  if (blockers.length > 0) throw new HttpError(CLOSURE_BLOCKED, 409, { blockers });
}

/**
 * POST owner/account/closure/code: a code to the account's own phone, the clients' deletion code
 * (sendDeletionCode: the sign-in codes' whatsapp template, 5 digits, 5 minutes, at most 3 sends
 * per 10 minutes). 409 with the blockers before a request (no code sent then), 429, 400 without a
 * phone
 */
export async function requestOwnerClosureCode(
  userId: string,
): Promise<{ sentTo: string; expiresIn: number }> {
  const cid = await ownerCid(userId);
  if (!(await getConsultantClosure(cid))) await assertNoBlockers(cid, userId);

  const sent = await sendDeletionCode(userId);
  if (sent === "rate_limited") throw new HttpError(DELETION_CODE_RATE_LIMITED, 429);
  if (sent === "no_phone") throw new HttpError(DELETION_NO_PHONE, 400);
  return { sentTo: sent.sentTo, expiresIn: DELETION_CODE_TTL_SECONDS };
}

/**
 * POST owner/account/closure { code }: the phone code first (a missing, malformed, wrong or expired
 * code is a 400 and changes nothing; 5 wrong tries end the code, as for clients). 409 with the
 * blockers while paid sessions are still ahead or the account's wallet has a balance, checked
 * before the code is used, so a blocked try keeps it; otherwise the request is kept and the
 * profile hidden at once (no listing, no new booking). asking again (with a valid code) answers
 * the same request
 * @param code the 5-digit code from requestOwnerClosureCode (already checked for its shape)
 */
export async function requestOwnerClosure(
  userId: string,
  code: string,
): Promise<OwnerClosureStatus> {
  const cid = await ownerCid(userId);

  const existing = await getConsultantClosure(cid);
  if (!existing) await assertNoBlockers(cid, userId);

  if (!(await consumeDeletionCode(userId, code))) throw new HttpError(DELETION_CODE_INVALID, 400);
  if (existing) return asStatus(existing);

  const created = await createConsultantClosure(cid, userId);
  if (!created) {
    // a request at the same moment won
    const closure = await getConsultantClosure(cid);
    if (closure) return asStatus(closure);
    throw new HttpError("failed to request the closure", 500);
  }

  // the cached reads that show him (his page, the home cards, the consultant of the month)
  purgeConsultantPricing(cid, created.centerId);
  console.log(`[closure] cid=${cid} requested`);

  return asStatus(created.closure);
}
