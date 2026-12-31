// packages
import { getConsultant, type PublicConsultant } from "@/data/consultant";
import { getConsultantOfMonthCids } from "@/data/consultant-of-month";

// data
import { createGetRoute } from "@/lib/api/routes/route-factory";
import { getMobileUser } from "@/lib/auth/require-mobile-user";

// the public profile fields only (never phone, commission, admin note, cv or certificates), and
// consultantOfMonth (true when he is one of the chosen). guests too (isFavorite false)
export const GET = createGetRoute<PublicConsultant & { consultantOfMonth: boolean }>(async (request) => {
  const cid = Number(request.nextUrl.searchParams.get("cid"));

  if (!cid || Number.isNaN(cid)) {
    throw new Error("missing or invalid cid");
  }

  const user = await getMobileUser(request);
  const consultant = await getConsultant(cid, user?.id ?? null);

  if (!consultant) {
    throw new Error("consultant not found");
  }

  const monthCids = await getConsultantOfMonthCids();
  return { ...consultant, consultantOfMonth: monthCids.includes(consultant.cid) };
}, { errorMessage: "failed to fetch" });