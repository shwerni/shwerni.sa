// packages
import type { NextRequest } from "next/server";

// utils
import { createGetRoute, createPostRoute } from "@/lib/api/routes/route-factory";
import { requireMobileOwner } from "@/lib/auth/require-approved-owner";

// handlers
import {
  ownerClosureStatus,
  requestOwnerClosure,
  type OwnerClosureStatus,
} from "@/handlers/conusltant/owner/closure";

// the signed-in consultant's account closure: its state, or what stops a request now
export const GET = createGetRoute<OwnerClosureStatus>(async (request: NextRequest) => {
  const user = await requireMobileOwner(request);
  return ownerClosureStatus(user.id);
});

// ask to close the account: 409 with the blockers while paid sessions are ahead or the wallet has a
// balance; otherwise the
// profile is hidden and new bookings stop at once, and the account closes once the pending
// earnings are paid out
export const POST = createPostRoute<OwnerClosureStatus>(async (request: NextRequest) => {
  const user = await requireMobileOwner(request);
  return requestOwnerClosure(user.id);
});
