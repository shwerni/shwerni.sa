import "server-only";
// prisma data
import {
  getTabbyBuyerLoyalty,
  getTabbyGiftPayer,
  getTabbyOrderHistory,
  getTabbyRegisteredDate,
} from "@/data/gatewaies/tabby";
import { updateTabbyPid } from "@/data/gatewaies/moyasar";

// lib
import { invoicePayer } from "@/lib/daftra/format";

// utils
import { zencryption } from "@/utils/admin/encryption";
import { withTax } from "@/utils/tax";

// types
import { Reservation } from "@/types/admin";

// contants
import { mainRoute } from "@/constants/links";

// tabby api config
const TABBY_ENDPOINT = process.env.TABBY_ENDPOINT as string;
const TABBY_SECRET = process.env.TABBY_SECRET as string;

const tabby = (path: string, body: object) =>
  fetch(`${TABBY_ENDPOINT}${path}`, {
    method: "POST",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TABBY_SECRET}`,
    },
    body: JSON.stringify(body),
  });

// error message
const tabbyError = {
  state: false,
  message:
    "نأسف، تابي غير قادرة على الموافقة على هذه العملية. الرجاء استخدام طريقة دفع أخرى.",
};

// rejection reason helper
const rejectionMessage = (reason: string) => {
  // not available
  if (reason === "not_available")
    return "نأسف، تابي غير قادرة على الموافقة على هذه العملية. الرجاء استخدام طريقة دفع أخرى.";
  // too high
  if (reason === "order_amount_too_high")
    return "قيمة الطلب تفوق الحد الأقصى المسموح به حاليًا مع تابي. يُرجى تخفيض قيمة السلة أو استخدام وسيلة دفع أخرى.";
  // too low
  if (reason === "order_amount_too_low")
    return "قيمة الطلب أقل من الحد الأدنى المطلوب لاستخدام خدمة تابي. يُرجى زيادة قيمة الطلب أو استخدام وسيلة دفع أخرى.";
  // other
  return "نأسف، تابي غير قادرة على الموافقة على هذه العملية. الرجاء استخدام طريقة دفع أخرى.";
};

// create new checkout
export const tabbyBody = async (
  order: Reservation,
  total: string,
  zid: string,
) => {
  // is real author
  const isAuthor = order.author && order.author !== "temp";
  // tabby order history
  const ordersHistory = isAuthor
    ? await getTabbyOrderHistory(order.oid, order.author)
    : [];
  // buyer history loyalty level (success paid orders)
  const buyerLoyalty = isAuthor ? await getTabbyBuyerLoyalty(order.author) : 0;
  // tabby buyer registered date
  const registeredSince = isAuthor
    ? (await getTabbyRegisteredDate(order.author))?.created_at
    : new Date();
  // tabby email
  const email = isAuthor
    ? (await getTabbyRegisteredDate(order.author))?.email
    : undefined;
  // the buyer is the payer: on a gift order Order.name/phone are the beneficiary and the payer is
  // the Guest row (the same rule as the invoice, invoicePayer). the callers' orders aren't loaded
  // with it, so it's read here. a gift without it sends no name or phone, never the beneficiary's
  const guest = order.gift
    ? (order.guest ?? (await getTabbyGiftPayer(order.oid)))
    : null;
  const payer = invoicePayer({
    gift: order.gift,
    name: order.name,
    phone: order.phone,
    guest,
  });

  // body
  return {
    payment: {
      amount: String(total),
      currency: "SAR",
      description: `session #${order.consultantId} consultant`,
      buyer: {
        name: payer?.name,
        email,
        phone: payer?.phone,
      },
      order: {
        reference_id: String(order.oid),
        items: [
          {
            title: `${order.consultant.name}`,
            description: `session #${order.consultantId} consultant`,
            quantity: 1,
            unit_price: String(total),
            category: "family",
            reference_id: `${order.consultantId}`,
            product_url: `${mainRoute}consultant/${order.consultantId}`,
          },
        ],
      },
      order_history: ordersHistory,
      buyer_history: {
        registered_since: registeredSince,
        loyalty_level: buyerLoyalty,
      },
      meta: {
        order_id: `${order.oid}`,
        customer: `${payer?.name ?? ""}`,
      },
    },
    lang: "ar",
    merchant_code: "Shawrni_sa",
    merchant_urls: {
      success: `${mainRoute}payment/success`,
      cancel: `${mainRoute}payment/cancel?id=${zid}&gateway=tabby`,
      failure: `${mainRoute}payment/failed?id=${zid}&gateway=tabby`,
    },
  };
};

export const createTabbyCheckout = async (
  order: Reservation,
  total: number,
) => {
  // encrypted oid
  const zid = zencryption(order.oid);
  // body
  const body = await tabbyBody(order, String(total), zid);
  // return
  try {
    // create checkout
    const response = await tabby("checkout", body);
    const data = await response.json();
    // if not created
    if (data.status !== "created") {
      // reject reason
      const reason = data.configuration.products.installments.rejection_reason;
      return { state: false, message: rejectionMessage(reason) };
    }
    // update pid
    await updateTabbyPid(order.oid, data.payment.id);
    // if created return
    return data.configuration.available_products.installments[0].web_url;
  } catch {
    // return
    return tabbyError;
  }
};

// url
export const capturePayment = async (pid: string, amount: string) => {
  // send capture a payment; only a 2xx response counts as captured (fetch doesn't throw on 4xx)
  try {
    const response = await tabby(`payments/${pid}/captures`, {
      amount,
    });
    return response.ok;
  } catch {
    return false;
  }
};

// prescoring (is tabby payment available)
export const tabbyPreScoring = async (order: Reservation) => {
  // encrypted oid
  const zid = zencryption(order.oid);
  // body
  // same tax-inclusive charge as web
  const body = await tabbyBody(
    order,
    String(order.payment ? withTax(order.payment.total) : 0),
    zid,
  );
  // return
  try {
    // create checkout
    const response = await tabby("checkout", body);
    const data = await response.json();
    // if not created
    if (data.status !== "created") {
      // reject reason
      const reason = data.configuration.products.installments.rejection_reason;
      return { state: false, message: rejectionMessage(reason) };
    }
    // if available
    return { state: true, message: "" };
  } catch {
    // return
    return tabbyError;
  }
};

// GET-only fetcher — the existing `tabby()` helper always POSTs a JSON body,
// which retrieve-a-payment doesn't need
const tabbyGet = (path: string) =>
  fetch(`${TABBY_ENDPOINT}${path}`, {
    method: "GET",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TABBY_SECRET}`,
    },
  });

interface TabbyRefundEntry {
  id: string;
  amount: string;
  created_at: string;
  reference_id: string;
  reason: string;
}

interface TabbyPaymentDetails {
  id: string;
  status: string;
  amount: string;
  currency: string;
  order: { reference_id: string };
  captures: Array<{
    id: string;
    amount: string;
    created_at: string;
    reference_id: string;
  }>;
  refunds: TabbyRefundEntry[];
  meta: { order_id: string | null; customer: string | null };
}

// re-fetch the payment server-to-server — Tabby's own docs say webhooks are
// notification-only and to verify via GET /payments/{id} before trusting anything
export async function tabbyPaymentDetails(
  pid: string,
): Promise<TabbyPaymentDetails | null> {
  const response = await tabbyGet(`payments/${pid}`);
  if (!response.ok) return null;
  const data: TabbyPaymentDetails = await response.json();
  return data;
}