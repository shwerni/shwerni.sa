// mobile/consultants/route.ts

// packages
import { createGetRoute } from "@/lib/api/routes/route-factory";

// data
import { getPuslishedConsultantsForHome } from "@/data/consultant";
import { getConsultantOfMonthCid } from "@/data/consultant-of-month";

// types
import { ConsultantCard } from "@/types/layout";

// each consultant carries consultantOfMonth (true only for the chosen one)
export const GET = createGetRoute<(ConsultantCard & { consultantOfMonth: boolean })[]>(
  async () => {
    const [consultants, monthCid] = await Promise.all([
      getPuslishedConsultantsForHome(),
      getConsultantOfMonthCid(),
    ]);
    return consultants.map((c) => ({ ...c, consultantOfMonth: c.cid === monthCid }));
  },
  { errorMessage: "failed to fetch" },
);