// packages
import type { NextRequest } from "next/server";

// utils
import { createGetRoute, createPostRoute } from "@/lib/api/routes/route-factory";
import { requireMobileOwner } from "@/lib/auth/require-approved-owner";

// handlers
import {
  closureRefused,
  ownerClosureStatus,
  type OwnerClosureStatus,
} from "@/handlers/conusltant/owner/closure";

// the signed-in consultant's earlier closure request, or a 403 with the support message
export const GET = createGetRoute<OwnerClosureStatus>(async (request: NextRequest) => {
  const user = await requireMobileOwner(request);
  return ownerClosureStatus(user.id);
});

// asking to close the account: always a 403 with the support message, nothing changes
export const POST = createPostRoute<never>(async (request: NextRequest) => {
  await requireMobileOwner(request);
  throw closureRefused();
});
