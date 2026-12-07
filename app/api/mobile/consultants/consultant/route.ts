// packages
import { getConsultant, type PublicConsultant } from "@/data/consultant";
import { getConsultantOfMonthCid } from "@/data/consultant-of-month";

// data
import { createGetRoute } from "@/lib/api/routes/route-factory";
import { requireMobileUser } from "@/lib/auth/require-mobile-user";

// the public profile fields only (never phone, commission, admin note, cv or certificates), and
// consultantOfMonth (true when he is the chosen one)
export const GET = createGetRoute<PublicConsultant & { consultantOfMonth: boolean }>(async (request) => {
  const cid = Number(request.nextUrl.searchParams.get("cid"));

  if (!cid || Number.isNaN(cid)) {
    throw new Error("missing or invalid cid");
  }

  const user = await requireMobileUser(request);
  const consultant = await getConsultant(cid, user?.id ?? null);

  if (!consultant) {
    throw new Error("consultant not found");
  }

  const monthCid = await getConsultantOfMonthCid();
  return { ...consultant, consultantOfMonth: consultant.cid === monthCid };
}, { errorMessage: "failed to fetch" });