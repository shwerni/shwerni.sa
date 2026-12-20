// packages
import type { NextRequest } from "next/server";
import { z } from "zod";

// utils
import { HttpError } from "@/lib/api/http-error";
import { createGetRoute, createPostRoute } from "@/lib/api/routes/route-factory";
import { requireMobileOwner } from "@/lib/auth/require-approved-owner";

// constants
import { DELETION_CODE_INVALID } from "@/constants/account";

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

const ClosureSchema = z.object({ code: z.string().regex(/^\d{5}$/) });

// ask to close the account with the code sent to its phone (POST owner/account/closure/code): 400
// for a missing, wrong or expired code (nothing changes), 409 with the blockers while paid
// sessions are ahead or the wallet has a balance; otherwise the profile is hidden and new bookings
// stop at once, and the account closes once the pending earnings are paid out
export const POST = createPostRoute<OwnerClosureStatus>(async (request: NextRequest) => {
  const user = await requireMobileOwner(request);

  const parsed = ClosureSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new HttpError(DELETION_CODE_INVALID, 400);

  return requestOwnerClosure(user.id, parsed.data.code);
});
