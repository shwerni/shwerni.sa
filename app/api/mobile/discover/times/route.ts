// packages
import type { NextRequest } from "next/server";

// utils
import { HttpError } from "@/lib/api/http-error";
import { requireMobileUser } from "@/lib/auth/require-mobile-user";
import { createGetRoute } from "@/lib/api/routes/route-factory";

// data
import { discoverDay, getDiscoverTimes } from "@/data/mobile/discover";

// schemas
import { discoverTimesQuerySchema, queryObject } from "@/schemas/mobile/discover";

interface DiscoverTimesResponse {
  times: string[];
}

// discover's time step: the times (HH:mm, ascending) at which at least one matching consultant is
// free that day; today only from riyadh now + 25 minutes (the booking's rule)
export const GET = createGetRoute<DiscoverTimesResponse>(
  async (request: NextRequest) => {
    await requireMobileUser(request);

    const parsed = discoverTimesQuerySchema.safeParse(queryObject(request.nextUrl.searchParams));
    if (!parsed.success) throw new HttpError("invalid query", 400);
    const { date, gender, category } = parsed.data;

    const day = discoverDay(date);
    if (!day) throw new HttpError("date outside the booking window", 400);

    const times = await getDiscoverTimes(date, day, {
      gender: gender ?? null,
      category: category ?? null,
    });

    return { times };
  },
  { errorMessage: "failed to fetch" },
);
