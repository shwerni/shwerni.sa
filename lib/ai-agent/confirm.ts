import "server-only";

// shwerni ai agent: the summary card's "تأكيد والدفع". only a signed-in client confirms: the card
// sends the draft id (and the name, only when the account's doesn't fit the booking); the phone is
// the account's, everything else comes from the draft and the database. the draft must be this
// account's, open and unexpired, and is claimed once; the slot and the price are checked again;
// then the website's Pay handler runs unchanged with the booking built here, and its redirect to
// the gateway becomes the payment link card. the model is never part of this

// packages
import { createHash, createHmac } from "node:crypto";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { getURLFromRedirectError } from "next/dist/client/components/redirect";

// schemas
import { schemas } from "@/schemas/schemas";
import type { ReservationFormType } from "@/schemas";

// prisma data
import { isBookableSlot } from "@/data/booking/slots";
import { getAgentBookableConsultant } from "@/data/ai-agent/consultants";
import {
  agentOrdersSince,
  claimAgentDraft,
  failAgentDraft,
  getAgentDraft,
  linkAgentDraft,
  ownUnpaidOrders,
  type AgentDraft,
} from "@/data/ai-agent/drafts";

// handlers
import { Pay as PayHandler } from "@/handlers/admin/order/payment";
import { quoteBooking } from "@/handlers/admin/order/booking-quote";

// prisma types
import { AiAgentDraftState, OrderType, SessionType } from "@/lib/generated/prisma/enums";

// constants
import { UNPAID_HOLD_MINUTES } from "@/constants/booking";
import { CONFIRM_ERRORS, LIMITER_UNAVAILABLE } from "@/constants/ai-agent/copy";
import { AI_AGENT_LINKS_PER_PHONE_DAY } from "@/constants/ai-agent/limits";

// utils
import { TAX_PERCENT } from "@/utils/tax";

// lib
import { moneyRateLimit } from "@/lib/rate-limit";
import { errorLineOf } from "@/lib/ai-agent/usage";
import { nearestSlots, sellablePackages } from "@/lib/ai-agent/booking";
import {
  AGENT_PAYMENT_METHODS,
  confirmBookingInput,
  type AgentPaymentMethod,
  type ConfirmBookingResult,
  type ConfirmReason,
} from "@/lib/ai-agent/schemas";

// types
import type { AgentClient } from "@/lib/ai-agent/client";

type Slot = { date: string; time: string; label: string };

// the gateways' hosts: a payment link anywhere else is never handed to the client
const GATEWAY_HOSTS = ["moyasar.com", "tabby.ai"] as const;

let warnedNoLinkSecret = false;

/**
 * the payment-link limit's key: an hmac-sha256 of the phone with AI_AGENT_IP_HASH_SECRET, never the
 * phone itself (the limiter's error log prints its key; a plain hash of a phone is reversed by
 * trying every number). without the secret: a plain sha256, with one warning per process
 * @param phone the booking's phone (bookingContact: normalized)
 */
export function linkLimitKey(phone: string): string {
  const secret = process.env.AI_AGENT_IP_HASH_SECRET;
  if (!secret && !warnedNoLinkSecret) {
    console.warn("[ai-agent] AI_AGENT_IP_HASH_SECRET is not set: the payment-link limit's key is a plain sha256");
    warnedNoLinkSecret = true;
  }
  const hash = secret ? createHmac("sha256", secret) : createHash("sha256");
  return `ai-agent:link:${hash.update(phone).digest("hex").slice(0, 32)}`;
}

/**
 * is this a gateway's https page (moyasar's hosted invoice, tabby's checkout)?
 * @param url the url Pay redirected to
 */
export function isGatewayUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && GATEWAY_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/**
 * run the website's Pay handler and catch where it goes: Pay ends with next's redirect() to the
 * gateway (a thrown NEXT_REDIRECT), so the url is read from that error; a returned result is a
 * failure (its step and message). any other error is thrown on
 * @param form the booking, built on the server
 */
export async function payForLink(
  form: ReservationFormType,
): Promise<{ url: string } | { failure: { step?: string; message?: string } }> {
  try {
    const result = (await PayHandler(form)) as { step?: string; message?: string } | undefined;
    return { failure: result ?? {} };
  } catch (error) {
    if (isRedirectError(error)) return { url: getURLFromRedirectError(error) };
    throw error;
  }
}

const refuse = (reason: ConfirmReason, message?: string, alternatives: Slot[] = []): ConfirmBookingResult => ({
  ok: false,
  reason,
  message: message ?? CONFIRM_ERRORS[reason as keyof typeof CONFIRM_ERRORS] ?? CONFIRM_ERRORS.server_error,
  alternatives,
});

// Pay's (and quoteBooking's) failure steps as the card's reasons
function payReason(step: string | undefined): ConfirmReason {
  switch (step) {
    case "conflict":
      return "slot_taken";
    case "coupon":
      return "coupon";
    case "blocked":
      return "blocked";
    case "duration":
    case "owner_missing":
    case "pricing":
    case "package":
    case "packages_disabled":
      return "unavailable";
    case "moyasar":
    case "tabby":
      return "gateway";
    default:
      return "server_error";
  }
}

// a message of Pay's that the client may read (the gateway's and the coupon's own wording)
const PAY_MESSAGE_REASONS: ConfirmReason[] = ["gateway", "coupon", "blocked"];

// is this the draft's owner: the account it was made for (an old guest draft has none: refused)
const ownsDraft = (draft: AgentDraft, client: AgentClient) => !!draft.userId && draft.userId === client.userId;

/**
 * the contact for the booking: the session's values (the card's name only when the account's name
 * doesn't fit the booking), checked with the website's schemas. the phone is always the account's
 */
function bookingContact(
  input: { name?: string },
  client: AgentClient,
): { name: string; phone: string } | { error: ConfirmReason } {
  // the session's name when it passes the schema, otherwise the card's (checked here, not only in
  // getAgentClient, so a session name that fails can never block the card's field)
  const own = client.name ? schemas.name.safeParse(client.name) : null;
  const name = own?.success ? own : schemas.name.safeParse(input.name ?? "");
  if (!name.success) return { error: "name" };

  const phone = schemas.phone.safeParse(client.phone ?? "");
  if (!phone.success || !/^\d+$/.test(phone.data)) return { error: "phone" };

  return { name: name.data, phone: phone.data };
}

// the order's created_at is the database's clock: read back from a little before Pay started
const ORDER_CLOCK_SKEW_MS = 60_000;

/**
 * the order Pay made for this draft, read back: its id when exactly one matches, otherwise null
 * (logged). never throws: the link is the client's either way
 * @param draft the draft
 * @param userId the session's user id
 * @param since a little before Pay started
 */
export async function draftOrderId(draft: AgentDraft, userId: string, since: Date): Promise<number | null> {
  try {
    const orders = await agentOrdersSince(draft, userId, since);
    if (orders.length === 1) return orders[0];
    console.error(`[ai-agent] confirm: ${orders.length} orders match draft ${draft.id}, no order id`);
  } catch (error) {
    console.error(`[ai-agent] confirm: order read back (draft ${draft.id}): ${errorLineOf(error)}`);
  }
  return null;
}

/**
 * confirm a draft and get its payment link
 * @param body the request's json body
 * @param client the request's client (lib/ai-agent/client.ts)
 */
export async function confirmAgentBooking(body: unknown, client: AgentClient): Promise<ConfirmBookingResult> {
  // a signed-in client only (the session, never the body)
  const userId = client.mode === "client" ? client.userId : null;
  if (!userId) return refuse("sign_in");

  const parsed = confirmBookingInput.safeParse(body);
  if (!parsed.success) return refuse("invalid_input");
  const input = parsed.data;
  if (input.acceptTerms !== true) return refuse("terms");

  // 1. this client's draft
  const draft = await getAgentDraft(input.draftId);
  if (!draft || !ownsDraft(draft, client)) return refuse("expired");
  const method = draft.method as AgentPaymentMethod;
  if (!(AGENT_PAYMENT_METHODS as readonly string[]).includes(method)) return refuse("method");

  // a second confirm of a linked draft (a double click, a reload) gets the same link while the
  // order still holds the slot
  if (draft.state === AiAgentDraftState.LINKED) {
    const fresh = draft.linkedAt && Date.now() - draft.linkedAt.getTime() < UNPAID_HOLD_MINUTES * 60_000;
    return fresh && draft.paymentUrl
      ? { ok: true, url: draft.paymentUrl, method, total: draft.total, holdMinutes: UNPAID_HOLD_MINUTES }
      : refuse("expired");
  }
  if (draft.state !== AiAgentDraftState.OPEN || draft.expiresAt.getTime() <= Date.now()) return refuse("expired");

  // 2. the contact, then the claim (one confirm per draft)
  const contact = bookingContact(input, client);
  if ("error" in contact) return refuse(contact.error);
  if (!(await claimAgentDraft(draft.id, contact))) return refuse("expired");

  // from here every failure ends the draft (the agent prepares a new one)
  const fail = async (reason: ConfirmReason, message?: string, alternatives: Slot[] = []) => {
    await failAgentDraft(draft.id, reason);
    return refuse(reason, message, alternatives);
  };

  try {
    // 3. payment links per phone per day: over it refuses (limit); a counter that can't answer
    //    after its retry refuses with the busy line (limiter_unavailable), never a link unchecked
    const links = await moneyRateLimit(linkLimitKey(contact.phone), { limit: AI_AGENT_LINKS_PER_PHONE_DAY, window: "1 d" });
    if (links === "limited") return fail("limit");
    if (links === "unavailable") return fail(LIMITER_UNAVAILABLE);

    // 4. the consultant and the slot, again (the client's own unpaid orders don't hold it)
    const consultant = await getAgentBookableConsultant(draft.cid);
    if (!consultant) return fail("unavailable");
    const own = await ownUnpaidOrders(draft.cid, userId, contact.phone);
    if (!(await isBookableSlot(draft.cid, draft.date, draft.time, own))) {
      return fail("slot_taken", undefined, await nearestSlots(draft.cid, draft));
    }

    // 5. a package: still one he sells, with the sessions the card showed
    let pkg: { id: string; count: number } | null = null;
    if (draft.packageId) {
      pkg = (await sellablePackages(draft.cid)).find((p) => p.id === draft.packageId) ?? null;
      if (!pkg) return fail("unavailable");
      if (pkg.count !== draft.sessionCount) return fail("price_changed");
    }

    // 6. the price, again: the same quote Pay runs; any change stops here
    const quote = await quoteBooking(
      {
        order: "consultant",
        phone: contact.phone,
        user: userId,
        cid: draft.cid,
        duration: draft.duration,
        package: pkg?.id ?? null,
        couponCode: draft.couponCode,
      },
      { strictCoupon: true },
    );
    if (!quote.state) {
      const reason = payReason(quote.step);
      return fail(reason, PAY_MESSAGE_REASONS.includes(reason) ? quote.message : undefined);
    }
    if (quote.total !== draft.total) return fail("price_changed");
    if (!quote.finance.payments.includes(method)) return fail("method");

    // 7. the booking, built on the server, then the website's Pay handler unchanged. the action's
    //    own first steps ran in the endpoint: the bot check, and the session (userId). a package
    //    is the website form's package choice: MULTIPLE, its sessions, the draft's 45 minutes
    const form: ReservationFormType = {
      order: "consultant",
      user: userId,
      cid: draft.cid,
      consultant: consultant.name,
      collaboration: null,
      unavailable: [],
      cost: { [String(draft.duration)]: quote.base },
      scale: null,
      times: {},
      finance: {
        tax: TAX_PERCENT,
        commission: quote.finance.commission,
        payments: quote.finance.payments,
        couponEnabled: quote.finance.couponEnabled,
      },
      type: OrderType.SCHEDULED,
      sessionType: pkg ? SessionType.MULTIPLE : SessionType.ONCE,
      sessions: pkg?.count ?? 1,
      package: pkg?.id ?? null,
      date: new Date(`${draft.date}T00:00:00Z`),
      time: draft.time,
      duration: String(draft.duration),
      name: contact.name,
      phone: contact.phone,
      notes: "",
      hasBeneficiary: false,
      method,
      hasCoupon: !!draft.couponCode,
      couponCode: draft.couponCode ?? undefined,
      couponPercent: quote.coupon?.percent,
      acceptTerms: true,
    };

    const payStartedAt = new Date(Date.now() - ORDER_CLOCK_SKEW_MS);
    const paid = await payForLink(form);
    if ("failure" in paid) {
      const reason = payReason(paid.failure.step);
      const alternatives = reason === "slot_taken" ? await nearestSlots(draft.cid, draft) : [];
      return fail(reason, PAY_MESSAGE_REASONS.includes(reason) ? paid.failure.message : undefined, alternatives);
    }
    if (!isGatewayUrl(paid.url)) {
      console.error(`[ai-agent] confirm: pay redirected outside the gateways (draft ${draft.id})`);
      return fail("server_error");
    }

    // 8. the link, and the order Pay made (read back; null when not found exactly once)
    await linkAgentDraft(draft.id, paid.url, await draftOrderId(draft, userId, payStartedAt));
    return { ok: true, url: paid.url, method, total: quote.total, holdMinutes: UNPAID_HOLD_MINUTES };
  } catch (error) {
    console.error(`[ai-agent] confirm (draft ${draft.id}): ${errorLineOf(error)}`);
    return fail("server_error");
  }
}
