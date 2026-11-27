import "server-only";

// data
import { getPricingSettings } from "@/data/admin/settings/pricing";

// utils
import { catalogEntryFor } from "@/utils/pricing";

// where an invoice's daftra product came from (logged with the invoice)
export type DaftraProductSource = "catalog" | "default" | "env" | "env-60";

// a positive whole product id from an env var, or null
const envProduct = (name: string) => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * the daftra product for a session length, from the cached pricing settings: the catalog entry's
 * daftraProductId, else daftraDefaultProductId. during the transition (until pricing step 9, once
 * the settings rows are written) it falls back to DAFTRA_PRODUCT_ID_<minutes>, then
 * DAFTRA_PRODUCT_ID_60, so an invoice never fails because one length has no product. null only
 * when no product exists anywhere (the invoice is then a config failure, as before)
 * @param minutes the order's first meeting length
 */
export async function daftraProductFor(
  minutes: number,
): Promise<{ id: number; source: DaftraProductSource } | null> {
  const settings = await getPricingSettings();

  const own = catalogEntryFor(settings, minutes)?.daftraProductId;
  if (own) return { id: own, source: "catalog" };
  if (settings.daftraDefaultProductId) return { id: settings.daftraDefaultProductId, source: "default" };

  // the transition fallback (pricing step 9 removes it)
  const env = envProduct(`DAFTRA_PRODUCT_ID_${minutes}`);
  if (env) return { id: env, source: "env" };
  const env60 = envProduct("DAFTRA_PRODUCT_ID_60");
  if (env60) return { id: env60, source: "env-60" };

  return null;
}
