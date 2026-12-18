// packages
import type { NextRequest } from "next/server";

// utils
import { HttpError } from "@/lib/api/http-error";
import { requireMobileUser } from "@/lib/auth/require-mobile-user";
import { createGetRoute } from "@/lib/api/routes/route-factory";

// data
import {
  discoverDay,
  getDiscoverConsultants,
  type DiscoverConsultant,
} from "@/data/mobile/discover";

// schemas
import {
  DISCOVER_PAGE_SIZE,
  discoverConsultantsQuerySchema,
  queryObject,
} from "@/schemas/mobile/discover";

interface DiscoverPage {
  items: DiscoverConsultant[];
  nextCursor: string | null;
}

// discover's reel: the consultants free at a date and time, a page at a time (cursor = the page
// number). public fields only; the prices are display only, the booking prices on the server
export const GET = createGetRoute<DiscoverPage>(
  async (request: NextRequest) => {
    await requireMobileUser(request);

    const parsed = discoverConsultantsQuerySchema.safeParse(
      queryObject(request.nextUrl.searchParams),
    );
    if (!parsed.success) throw new HttpError("invalid query", 400);
    const { date, time, gender, category } = parsed.data;
    const page = parsed.data.cursor ?? 1;
    const pageSize = parsed.data.pageSize ?? DISCOVER_PAGE_SIZE;

    const day = discoverDay(date);
    if (!day) throw new HttpError("date outside the booking window", 400);

    const { items, hasMore } = await getDiscoverConsultants(
      date,
      time,
      day,
      { gender: gender ?? null, category: category ?? null },
      (page - 1) * pageSize,
      pageSize,
    );

    return { items, nextCursor: hasMore ? String(page + 1) : null };
  },
  { errorMessage: "failed to fetch" },
);
