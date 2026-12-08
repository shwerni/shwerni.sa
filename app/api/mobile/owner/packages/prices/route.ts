// packages
import { z } from "zod";
import type { NextRequest } from "next/server";

// utils
import { HttpError } from "@/lib/api/http-error";
import { createPutRoute } from "@/lib/api/routes/route-factory";
import { requireApprovedOwner } from "@/lib/auth/require-approved-owner";

// data
import { updateConsultantBaseCosts } from "@/data/packages";
import { getOwnerPackagesResponse, type OwnerPackages } from "@/data/mobile/owner-packages";

// { costs: { "30": n, "45": n, ... } }. each price is checked by updateConsultantBaseCosts (checkPrices),
// so a missing or bad one answers with its length's label, as on the website
const PricesSchema = z.object({ costs: z.record(z.string(), z.unknown()) });

// his prices from the packages page, with the website's save (updateConsultantBaseCosts): his
// effective lengths plus 45 while he has an active package (a 45 sent without one is ignored), the
// minimum / maximum for new or changed prices only, the dual-write and the purges. answers as
// GET /api/mobile/owner/packages, so the new floors reach the app
export const PUT = createPutRoute<OwnerPackages>(
  async (request: NextRequest) => {
    const { consultant } = await requireApprovedOwner(request);

    const body = await request.json().catch(() => null);
    const parsed = PricesSchema.safeParse(body);
    if (!parsed.success) throw new HttpError("بيانات خاطئة", 400);

    const saved = await updateConsultantBaseCosts(consultant.cid, parsed.data.costs);
    // a missing or out-of-range price: 400 "<length>: <message>"
    if (!saved.success && saved.message) throw new HttpError(saved.message, 400);
    if (!saved.success) throw new HttpError("حدث خطأ ما برجاء المحاولة مرة اخري", 500);

    return getOwnerPackagesResponse(consultant.cid);
  },
  { errorMessage: "حدث خطأ ما برجاء المحاولة مرة اخري" },
);
