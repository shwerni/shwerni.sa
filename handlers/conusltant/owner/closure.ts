import "server-only";

// utils
import { HttpError } from "@/lib/api/http-error";

// prisma data
import { getOwnerApprovalByUser } from "@/data/consultant";
import { getConsultantClosure } from "@/data/consultant-closure";

// constants
import { DELETION_REFUSALS } from "@/constants/account";

// a consultant's account closure, for the app's owner/account/closure routes: consultants close
// through support, so asking is always refused; a request sent before 2027-01 still shows its state

// "requested": sent before, with support; "closed" is only ever seen by the admin
export type ClosureState = "requested" | "closed";

export interface OwnerClosureStatus {
  status: ClosureState;
  requestedAt: Date;
  earningsPaidAt: Date | null;
  closedAt: Date | null;
  // always empty, kept for the app
  blockers: [];
}

const NO_CONSULTANT = "لا يوجد ملف مستشار لهذا الحساب";

// the support message, as a 403 (the app shows it with the support channels)
export const closureRefused = () => new HttpError(DELETION_REFUSALS.consultant, 403);

// GET owner/account/closure: the state of an earlier request, otherwise the support message
export async function ownerClosureStatus(userId: string): Promise<OwnerClosureStatus> {
  const consultant = await getOwnerApprovalByUser(userId);
  if (!consultant) throw new HttpError(NO_CONSULTANT, 404);

  const closure = await getConsultantClosure(consultant.cid);
  if (!closure) throw closureRefused();

  return {
    status: closure.closedAt ? "closed" : "requested",
    requestedAt: closure.requestedAt,
    earningsPaidAt: closure.earningsPaidAt,
    closedAt: closure.closedAt,
    blockers: [],
  };
}
