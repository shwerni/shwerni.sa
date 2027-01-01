// packages
import type { NextRequest } from "next/server";

// utils
import { createPostRoute } from "@/lib/api/routes/route-factory";
import { requireMobileOwner } from "@/lib/auth/require-approved-owner";

// handlers
import { closureRefused } from "@/handlers/conusltant/owner/closure";

// a closure code: always a 403 with the support message, no code is sent
export const POST = createPostRoute<never>(async (request: NextRequest) => {
  await requireMobileOwner(request);
  throw closureRefused();
});
