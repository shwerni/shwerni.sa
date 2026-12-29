import "server-only";
// prisma data
import { updateMoyasarPid } from "@/data/gatewaies/moyasar";

// contants
import { mainRoute } from "@/constants/links";
import { UNPAID_HOLD_MINUTES } from "@/constants/booking";

// utils
import { zencryption } from "@/utils/admin/encryption";

// moyasar api config
const MOYASAR_ENDPOINT = process.env.MOYASAR_ENDPOINT as string;
const MOYASAR_SECRET = process.env.MOYASAR_SECRET as string;

// basic auth header
const basicAuth = `Basic ${Buffer.from(`${MOYASAR_SECRET}:`).toString("base64")}`;

// types — payment attempt inside an invoice's `payments` array
interface MoyasarInvoicePayment {
  id: string;
  status: string;
  amount: number;
  refunded: number;
  refunded_at: string | null;
  invoice_id: string;
}

// types — full invoice object returned by GET /v1/invoices/:id
interface MoyasarInvoiceDetails {
  id: string;
  status: string;
  amount: number;
  currency: string;
  payments: MoyasarInvoicePayment[];
}

// types — full settlement object returned by GET /v1/settlements/:id
interface MoyasarSettlementDetails {
  id: string;
  currency: string;
  amount: number;
  fee: number;
  tax: number;
  settlement_count: number;
  invoice_url: string | null;
  csv_list_url: string | null;
  created_at: string;
}

// moyasra api config
const moayasar = (path: string, options: RequestInit = {}) =>
  fetch(`${MOYASAR_ENDPOINT}${path}`, {
    ...options,
    cache: "no-store", // no cache for payment requests
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: basicAuth,
      ...options.headers,
    },
  });

/**
 * when a new checkout's invoice stops taking payments: the unpaid hold's end. every caller creates
 * the order just before its checkout, and the order holds its slot for UNPAID_HOLD_MINUTES from
 * then (freeSlotWhere); after it the slot may go to someone else, so the link must not take a payment
 * (moyasar: "user will be prevented from paying the invoice once expired")
 * @param now the checkout's time
 */
export const moyasarExpiry = (now: number = Date.now()) => new Date(now + UNPAID_HOLD_MINUTES * 60_000).toISOString();

// create new checkout
export const createMoyasarCheckout = async (oid: number, total: number) => {
  // encrypted oid
  const zid = zencryption(oid);
  // total x is integer y is first 2 decimals to create moyasar format (100.00 = 10000)
  const [x, y] = total.toFixed(2).split(".");
  //body
  const body = new URLSearchParams({
    amount: String(Number(`${x}${y}`)),
    currency: "SAR",
    description: `shwerni - order #${oid}`,
    callback_url: `${mainRoute}api/gatewaies/moyasar`,
    success_url: `${mainRoute}payment/success`,
    back_url: `${mainRoute}payment/failed?id=${zid}`,
    // back_url:  `${mainRoute}payment/cancel?id=${zid}`,
    // back_url: `${mainRoute}pay/${zid}`,
    // the link stops taking payments when the order's unpaid hold ends
    expired_at: moyasarExpiry(),
  });

  // create checkout
  const response = await moayasar("", { method: "POST", body });
  const data = await response.json();

  // if error response
  if (!response.ok || !data.id) return null;

  // update order's pid (payment id)
  await updateMoyasarPid(oid, data.id);

  // redirect to the payment url
  return data.url;
};

// get updated payment
export async function moyasarPaymentStatus(pid: string) {
  // get invoice status
  const response = await moayasar(`/${pid}`);
  // payment status
  const data = await response.json();

  return data.status;
}

// full payload (status + amount + metadata) for mobile server-side verification
export async function moyasarPaymentDetails(pid: string) {
  const response = await moayasar(`/${pid}`);
  if (!response.ok) return null;
  return response.json() as Promise<{
    status: string;
    amount: number;
    metadata?: Record<string, unknown>;
  }>;
}

// full invoice (with its `payments` array) — used to re-verify a payment_refunded
// webhook against the specific payment id before trusting anything it claims.
// explicit return type (rather than an inline `as Promise<...>` cast) avoids the
// "implicitly has type 'any' because it does not have a type annotation and is
// referenced in its own initializer" (TS7022) error at call sites
export async function moyasarInvoiceDetails(
  invoiceId: string,
): Promise<MoyasarInvoiceDetails | null> {
  const response = await moayasar(`/${invoiceId}`);
  if (!response.ok) return null;
  const data: MoyasarInvoiceDetails = await response.json();
  return data;
}

// settlements live under /v1/settlements, not /v1/invoices — derive the API root
// from MOYASAR_ENDPOINT's origin so we don't need a second env var
const MOYASAR_API_ROOT = (() => {
  try {
    return new URL(MOYASAR_ENDPOINT).origin + "/v1";
  } catch {
    return MOYASAR_ENDPOINT;
  }
})();

const moyasarRoot = (path: string, options: RequestInit = {}) =>
  fetch(`${MOYASAR_API_ROOT}${path}`, {
    ...options,
    cache: "no-store",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: basicAuth,
      ...options.headers,
    },
  });

// re-fetch the settlement server-to-server — the balance_transferred webhook body
// doesn't include invoice_url, and we never trust webhook amounts without verifying.
// explicit return type here too, for the same TS7022 reason as moyasarInvoiceDetails
export async function moyasarSettlementDetails(
  id: string,
): Promise<MoyasarSettlementDetails | null> {
  const response = await moyasarRoot(`/settlements/${id}`);
  if (!response.ok) return null;
  const data: MoyasarSettlementDetails = await response.json();
  return data;
}
