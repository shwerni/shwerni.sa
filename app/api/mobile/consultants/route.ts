// mobile/consultants/route.ts

// packages
import { createGetRoute } from "@/lib/api/routes/route-factory";

// data
import { getPuslishedConsultantsForHome } from "@/data/consultant";
import { getConsultantOfMonthCids } from "@/data/consultant-of-month";

// types
import { ConsultantCard } from "@/types/layout";

// each consultant carries consultantOfMonth (true for each chosen one)
export const GET = createGetRoute<(ConsultantCard & { consultantOfMonth: boolean })[]>(
  async () => {
    const [consultants, monthCids] = await Promise.all([
      getPuslishedConsultantsForHome(),
      getConsultantOfMonthCids(),
    ]);
    return consultants.map((c) => ({ ...c, consultantOfMonth: monthCids.includes(c.cid) }));
  },
  { errorMessage: "failed to fetch" },
);