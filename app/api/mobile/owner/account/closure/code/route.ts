// packages
import type { NextRequest } from "next/server";

// utils
import { createPostRoute } from "@/lib/api/routes/route-factory";
import { requireMobileOwner } from "@/lib/auth/require-approved-owner";

// handlers
import { requestOwnerClosureCode } from "@/handlers/conusltant/owner/closure";

// a closure code to the account's own phone (never a phone from the request), the clients'
// deletion code and limits: 409 with the blockers, 429 after 3 codes in 10 minutes, 400 without
// a phone
export const POST = createPostRoute<{ sentTo: string; expiresIn: number }>(
  async (request: NextRequest) => {
    const user = await requireMobileOwner(request);
    return requestOwnerClosureCode(user.id);
  },
);
