// packages
import type { NextRequest } from "next/server";

// utils
import { HttpError } from "@/lib/api/http-error";
import { createGetRoute } from "@/lib/api/routes/route-factory";
import { requireMobileUser } from "@/lib/auth/require-mobile-user";
import { durationLabel, effectiveDurations, readCosts } from "@/utils/pricing";

// data
import { getPricingSettings } from "@/data/admin/settings/pricing";
import { getConsultantPricingRow, getOwnerPricingRow } from "@/data/mobile/pricing";

// constants
import { PACKAGE_SESSION_MINUTES } from "@/constants/pricing";

// GET /api/mobile/pricing -> the pricing settings, and one consultant's pricing
interface PricingResponse {
  // every session length the platform offers: its minimum (and maximum) price and arabic label
  catalog: { minutes: number; min: number; max?: number; label: string }[];
  // the lengths of a consultant without an override
  defaultDurations: number[];
  // the largest discount a package may give (its floor: price45 × sessions × (1 − percent/100))
  maxPackageDiscountPercent: number;
  // every package session is this long
  packageMinutes: number;
  // with ?cid: that consultant; without, for an owner: his own; otherwise null
  consultant: {
    cid: number;
    // his single-session lengths (override, else the default)
    durations: number[];
    // his prices by length ("30" → price): every priced length, the package session (45) included
    costs: Record<string, number>;
    // his "disable all packages" switch
    packagesDisabled: boolean;
  } | null;
}

// the pricing rules for the app, from the cached settings: the catalog, the default lengths, the
// package discount cap and length, and a consultant's lengths, prices and package switch
export const GET = createGetRoute<PricingResponse>(
  async (request: NextRequest) => {
    const user = await requireMobileUser(request);

    const raw = request.nextUrl.searchParams.get("cid");
    let cid: number | null = null;
    if (raw !== null) {
      cid = Number(raw);
      if (!Number.isInteger(cid) || cid <= 0) throw new HttpError("معرف الاستشاري غير صحيح", 400);
    }

    const [settings, row] = await Promise.all([
      getPricingSettings(),
      cid !== null ? getConsultantPricingRow(cid) : getOwnerPricingRow(user.id),
    ]);
    if (cid !== null && !row) throw new HttpError("الاستشاري غير موجود", 404);

    return {
      catalog: settings.catalog.map((entry) => ({
        minutes: entry.minutes,
        min: entry.min,
        ...(entry.max !== undefined && { max: entry.max }),
        label: durationLabel(entry.minutes),
      })),
      defaultDurations: settings.defaultDurations,
      maxPackageDiscountPercent: settings.maxPackageDiscountPercent,
      packageMinutes: PACKAGE_SESSION_MINUTES,
      consultant: row
        ? {
            cid: row.cid,
            durations: effectiveDurations(settings, row.durations),
            costs: readCosts(row),
            packagesDisabled: row.packagesDisabled,
          }
        : null,
    };
  },
  { errorMessage: "failed to fetch" },
);
