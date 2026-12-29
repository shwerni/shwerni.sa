"use client";
// React & Next
import Link from "next/link";
import { useState } from "react";

// components
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import CurrencyLabel from "@/components/clients/shared/currency-label";
import { SlotChips } from "@/components/clients/ai-agent/slot-chips";
import { SignInCard } from "@/components/clients/ai-agent/sign-in-card";
import { SupportCard } from "@/components/clients/ai-agent/support-card";
import { PaymentLink } from "@/components/clients/ai-agent/payment-link";

// schemas
import { schemas } from "@/schemas/schemas";

// constants
import {
  AGENT_LOGIN_URL,
  AGENT_REGISTER_URL,
  BOOKING_SUMMARY,
  CONFIRM_ERRORS,
  PAYMENT_METHOD_LABELS,
  SUPPORT_LABEL,
  SUPPORT_WHATSAPP,
} from "@/constants/ai-agent/copy";

// types
import type { ConfirmBookingResult } from "@/lib/ai-agent/schemas";
import type { AgentBookingDraft } from "@/types/ai-agent";

// icons
import { Loader2, ReceiptText } from "lucide-react";

// props
interface Props {
  draft: AgentBookingDraft;
  onSend: (text: string) => void;
  disabled?: boolean;
}

// the confirm endpoint: the draft id, the name when the card asks for it, the terms. never a
// price or a phone (the account's)
async function confirmDraft(body: {
  draftId: string;
  name?: string;
  acceptTerms: boolean;
}): Promise<ConfirmBookingResult> {
  try {
    const response = await fetch("/shwerni-ai-agent/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json()) as ConfirmBookingResult;
    if (typeof data?.ok === "boolean") return data;
  } catch {
    // the copy below
  }
  return { ok: false, reason: "server_error", message: CONFIRM_ERRORS.server_error, alternatives: [] };
}

// one row of the summary
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 text-xs">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="text-end text-slate-800">{children}</span>
    </div>
  );
}

// the booking summary from prepareBooking: the server's details and price, the name only when
// the account's doesn't fit the booking, the terms, and "تأكيد والدفع". the confirm goes to the
// endpoint, never through the model; its payment link (or why it failed) shows here
export function BookingSummary({ draft, onSend, disabled }: Props) {
  const [name, setName] = useState("");
  const [terms, setTerms] = useState(false);
  const [sending, setSending] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [result, setResult] = useState<ConfirmBookingResult | null>(null);

  const askName = draft.contact === "name";
  // a summary from a reopened chat keeps no draft id: its details, and a button that asks again
  const draftId = draft.draftId;
  const done = result?.ok === true;
  const ended = result !== null && !result.ok && !["invalid_input", "name", "terms", "rate_limited"].includes(result.reason);

  const confirm = async () => {
    if (!draftId) return;
    // the website's own field rules first (the endpoint checks them again)
    if (askName && !schemas.name.safeParse(name).success) return setFieldError(CONFIRM_ERRORS.name);
    if (!terms) return setFieldError(CONFIRM_ERRORS.terms);

    setFieldError(null);
    setSending(true);
    const answer = await confirmDraft({
      draftId,
      ...(askName ? { name: name.trim() } : {}),
      acceptTerms: terms,
    });
    setSending(false);
    setResult(answer);
  };

  const { prices } = draft;
  // a package booking (a chat saved before packages has no field: one session)
  const pkg = draft.package ?? null;
  const failure = result && !result.ok ? result : null;

  return (
    <div className="space-y-3">
      <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
        {/* details */}
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <ReceiptText className="size-4 text-slate-500" strokeWidth={1.5} />
          <h3>{BOOKING_SUMMARY.title}</h3>
        </div>
        <div className="space-y-2">
          <Row label={BOOKING_SUMMARY.consultant}>{draft.consultant.name}</Row>
          {pkg && <Row label={BOOKING_SUMMARY.package}>{BOOKING_SUMMARY.packageSessions(pkg.sessions)}</Row>}
          <Row label={pkg ? BOOKING_SUMMARY.firstSession : BOOKING_SUMMARY.date}>{draft.dateLabel}</Row>
          <Row label={BOOKING_SUMMARY.duration}>{draft.duration} دقيقة</Row>
          <Row label={BOOKING_SUMMARY.method}>{PAYMENT_METHOD_LABELS[draft.method]}</Row>
          {pkg && <p className="text-[11px] text-slate-500">{BOOKING_SUMMARY.packageRest}</p>}
          {pkg && <p className="text-[11px] text-slate-500">{BOOKING_SUMMARY.packageNoCoupon}</p>}
        </div>

        {/* price, tax included */}
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <Row label={pkg ? BOOKING_SUMMARY.packagePrice : BOOKING_SUMMARY.price}>
            <CurrencyLabel amount={prices.price} tax={0} size="xs" />
          </Row>
          {prices.campaign && <p className="text-[11px] text-emerald-600">{prices.campaign}</p>}
          {prices.discount > 0 && (
            <Row label={`${BOOKING_SUMMARY.coupon}${prices.couponPercent ? ` ${prices.couponPercent}%` : ""}`}>
              <CurrencyLabel amount={prices.discount} tax={0} size="xs" sign={false} textStyle="text-emerald-600" />
            </Row>
          )}
          <Row label={BOOKING_SUMMARY.total}>
            <CurrencyLabel amount={prices.total} tax={0} size="sm" textStyle="text-sm font-semibold" />
          </Row>
        </div>

        {!draftId ? (
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <p className="text-xs text-slate-500">{BOOKING_SUMMARY.reopened}</p>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSend(BOOKING_SUMMARY.againMessage)}
              className="rounded-full bg-white px-3.5 py-1.5 text-xs text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              {BOOKING_SUMMARY.again}
            </button>
          </div>
        ) : done ? (
          <PaymentLink url={result.url} method={result.method} total={result.total} holdMinutes={result.holdMinutes} />
        ) : (
          !ended && (
            <div className="space-y-3 border-t border-slate-100 pt-3">
              {/* the card's own instruction (the agent writes none: it would stay above the payment link) */}
              <p className="text-xs text-slate-500">{askName ? BOOKING_SUMMARY.hintWithName : BOOKING_SUMMARY.hint}</p>

              {/* the name, only when the account's doesn't fit the booking */}
              {askName && (
                <div className="space-y-1.5">
                  <label htmlFor={`name-${draft.draftId}`} className="text-xs text-slate-600">
                    {BOOKING_SUMMARY.name}
                  </label>
                  <Input
                    id={`name-${draft.draftId}`}
                    value={name}
                    maxLength={15}
                    autoComplete="name"
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              )}

              {/* terms */}
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`terms-${draft.draftId}`}
                  checked={terms}
                  onCheckedChange={(value) => setTerms(value === true)}
                />
                <label htmlFor={`terms-${draft.draftId}`} className="text-xs text-slate-700">
                  {BOOKING_SUMMARY.terms}{" "}
                  <Link href="/terms" target="_blank" className="underline">
                    {BOOKING_SUMMARY.termsLink}
                  </Link>
                </label>
              </div>

              {(fieldError || failure) && (
                <p className="text-xs text-red-600">{fieldError ?? failure?.message}</p>
              )}

              <button
                type="button"
                onClick={confirm}
                disabled={sending || disabled}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-slate-900 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
              >
                {sending && <Loader2 className="size-4 animate-spin" />}
                {sending ? BOOKING_SUMMARY.confirming : BOOKING_SUMMARY.confirm}
              </button>
              <p className="text-center text-[11px] text-slate-400">
                {BOOKING_SUMMARY.expiry(draft.expiresInMinutes)}
              </p>
            </div>
          )
        )}

        {/* a confirm that can't go on: why, and the way forward */}
        {ended && failure && (
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <p className="text-xs text-red-600">{failure.message}</p>
            {!["limit", "phone", "sign_in"].includes(failure.reason) && failure.alternatives.length === 0 && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSend(BOOKING_SUMMARY.updateMessage)}
                className="rounded-full bg-white px-3.5 py-1.5 text-xs text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                {BOOKING_SUMMARY.update}
              </button>
            )}
          </div>
        )}
      </div>

      {ended && failure && failure.alternatives.length > 0 && (
        <SlotChips slots={failure.alternatives} onSend={onSend} disabled={disabled} />
      )}
      {ended && (failure?.reason === "limit" || failure?.reason === "limiter_unavailable" || failure?.reason === "phone") && (
        <SupportCard support={{ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" }} />
      )}
      {/* the session ended between the summary and the confirm */}
      {ended && failure?.reason === "sign_in" && (
        <SignInCard signIn={{ reason: "booking", loginUrl: AGENT_LOGIN_URL, registerUrl: AGENT_REGISTER_URL }} />
      )}
    </div>
  );
}
