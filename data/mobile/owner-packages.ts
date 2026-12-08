import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// pricing
import { getPricingSettings } from "@/data/admin/settings/pricing";
import { packageFloors } from "@/data/packages";
import { readCosts } from "@/utils/pricing";
import { PACKAGE_SESSION_MINUTES } from "@/constants/pricing";

// constants
import { PACKAGE_SESSION_COUNTS } from "@/constants/packages";

// GET /api/mobile/owner/packages -> packages
export interface OwnerPackage {
  count: number;
  cost: number;
  isActive: boolean;
  updatedAt: string;
}

/**
 * the consultant's packages, by count: the where of the website's getConsultantsPackages
 * (platform-only, centers spec §4) with only the fields the app shows
 * @param cid the owner's own consultant id (from requireApprovedOwner)
 */
export const getOwnerPackages = async (cid: number): Promise<OwnerPackage[]> => {
  const rows = await prisma.package.findMany({
    where: {
      consultantId: cid,
      NOT: { consultant: { is: { centerId: { not: null } } } },
    },
    select: { count: true, cost: true, isActive: true, updated_at: true },
    orderBy: { count: "asc" },
  });

  return rows.map((row) => ({
    count: row.count,
    cost: row.cost,
    isActive: row.isActive,
    updatedAt: row.updated_at.toISOString(),
  }));
};

// the package rules the app's form needs: his switch, his 45 price, the max discount and the floors
export interface OwnerPackageRules {
  packagesDisabled: boolean;
  packageSessionPrice: number;
  maxDiscountPercent: number;
  floors: Record<number, number>;
}

/**
 * the owner's package rules: his "disable all packages" switch, his 45-minute package session price
 * (readCosts), the cached settings' maxPackageDiscountPercent and each session count's floor
 * @param cid the owner's own consultant id (from requireApprovedOwner)
 */
export const getOwnerPackageRules = async (cid: number): Promise<OwnerPackageRules> => {
  const [row, settings] = await Promise.all([
    prisma.consultant.findUnique({
      where: { cid },
      select: { cost30: true, cost45: true, cost60: true, costs: true, packagesDisabled: true },
    }),
    getPricingSettings(),
  ]);
  const sessionPrice = row ? readCosts(row)[String(PACKAGE_SESSION_MINUTES)] : 0;
  return {
    packagesDisabled: row?.packagesDisabled ?? false,
    packageSessionPrice: sessionPrice,
    maxDiscountPercent: settings.maxPackageDiscountPercent,
    floors: packageFloors(sessionPrice, settings.maxPackageDiscountPercent),
  };
};

// the package rules the app's form needs (the website's package form uses the same)
const PACKAGE_MAX_ACTIVE = 3;

// GET /api/mobile/owner/packages (and every owner packages save) -> the list with its rules
export interface OwnerPackages {
  // each package with its floor, and whether it's saved below it (it keeps selling until edited)
  packages: (OwnerPackage & { floor: number; belowFloor: boolean })[];
  counts: number[];
  // the smallest floor, kept for the app's existing form (the floors are per session count now)
  minCost: number;
  maxActive: number;
  // his "disable all packages" switch: hidden from clients and not bookable while true
  packagesDisabled: boolean;
  // his 45-minute package session price, the settings' max package discount and each count's floor
  packageSessionPrice: number;
  maxDiscountPercent: number;
  floors: Record<number, number>;
}

/**
 * the packages list with its rules, as GET /api/mobile/owner/packages answers it; the saves
 * answer the same, so the app can update its cache
 * @param cid the owner's own consultant id (from requireApprovedOwner)
 */
export const getOwnerPackagesResponse = async (cid: number): Promise<OwnerPackages> => {
  const [packages, rules] = await Promise.all([getOwnerPackages(cid), getOwnerPackageRules(cid)]);
  return {
    packages: packages.map((pkg) => {
      const floor = rules.floors[pkg.count];
      return { ...pkg, floor, belowFloor: pkg.isActive && pkg.cost < floor };
    }),
    counts: [...PACKAGE_SESSION_COUNTS],
    minCost: Math.min(...PACKAGE_SESSION_COUNTS.map((count) => rules.floors[count])),
    maxActive: PACKAGE_MAX_ACTIVE,
    ...rules,
  };
};
