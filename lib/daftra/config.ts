import "server-only";

// daftra settings, server-only env (never NEXT_PUBLIC). DAFTRA_ENABLED must be exactly "true" to
// send anything; when it is, every other var is required, or nothing is sent (a config error)
export type DaftraConfig =
  | { enabled: false }
  | { enabled: true; ok: false; missing: string[] }
  | {
      enabled: true;
      ok: true;
      subdomain: string;
      apiKey: string;
      // the product of each invoice comes from the pricing settings (lib/daftra/products.ts)
      // daftra payment_method code for wallet money
      walletMethod: string;
      // the go-live day (yyyy-MM-dd, Asia/Riyadh): orders created before it are never sent
      startDate: string;
      // the invoice and refund receipt client_email when the order has no real user email
      // (daftra refuses a document without one for clients set to email invoicing)
      clientEmail: string;
    };

const REQUIRED = [
  "DAFTRA_SUBDOMAIN",
  "DAFTRA_API_KEY",
  "DAFTRA_METHOD_WALLET",
  "DAFTRA_START_DATE",
  "DAFTRA_CLIENT_EMAIL",
] as const;

// a real calendar day as yyyy-MM-dd (2026-02-30 is refused)
const isoDay = (value: string | undefined) => {
  const day = value?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day ? day : null;
};

export function getDaftraConfig(): DaftraConfig {
  if (process.env.DAFTRA_ENABLED !== "true") return { enabled: false };

  const missing: string[] = REQUIRED.filter((key) => !process.env[key]?.trim());

  const startDate = isoDay(process.env.DAFTRA_START_DATE);
  if (process.env.DAFTRA_START_DATE?.trim() && !startDate)
    missing.push("DAFTRA_START_DATE (not yyyy-MM-dd)");

  const clientEmail = process.env.DAFTRA_CLIENT_EMAIL?.trim() ?? "";
  if (clientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail))
    missing.push("DAFTRA_CLIENT_EMAIL (not an email)");

  if (missing.length || !startDate || !clientEmail)
    return { enabled: true, ok: false, missing };

  return {
    enabled: true,
    ok: true,
    subdomain: process.env.DAFTRA_SUBDOMAIN!.trim(),
    apiKey: process.env.DAFTRA_API_KEY!.trim(),
    walletMethod: process.env.DAFTRA_METHOD_WALLET!.trim(),
    startDate,
    clientEmail,
  };
}
