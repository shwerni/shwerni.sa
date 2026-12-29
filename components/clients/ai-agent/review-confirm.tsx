"use client";
// React & Next
import { useState } from "react";

// components
import { SupportCard } from "@/components/clients/ai-agent/support-card";
import { useReviewResult } from "@/components/clients/ai-agent/review-results";

// constants
import { REVIEW_CARD, REVIEW_ERRORS, SUPPORT_LABEL, SUPPORT_WHATSAPP } from "@/constants/ai-agent/copy";

// lib
import { reviewKey, type ConfirmReviewResult } from "@/lib/ai-agent/schemas";

// types
import type { AgentReviewDraft } from "@/types/ai-agent";

// icons
import { CircleCheck, Loader2, Star } from "lucide-react";

// props
interface Props {
  review: AgentReviewDraft;
  disabled?: boolean;
}

// the review endpoint: the order, the session, the stars and the comment (every order check runs
// again on the server)
async function sendReview(review: AgentReviewDraft): Promise<ConfirmReviewResult> {
  try {
    const response = await fetch("/shwerni-ai-agent/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oid: review.oid, session: review.session, rate: review.rate, comment: review.comment }),
    });
    const data = (await response.json()) as ConfirmReviewResult;
    if (typeof data?.ok === "boolean") return data;
  } catch {
    // the copy below
  }
  return { ok: false, reason: "server_error", message: REVIEW_ERRORS.server_error };
}

// a send that can be pressed again (nothing was sent)
const RETRY_REASONS = ["rate_limited", "invalid_input", "server_error"];

// the review card from prepareReview: the session, the stars, the client's comment and the name
// shown with it, then "تأكيد". only this button (or the client's typed «تأكيد», whose result
// reaches the card through useReviewResult) sends it, never the model. once sent: a thanks line,
// never "published" (a review may wait for the team's check)
export function ReviewConfirm({ review, disabled }: Props) {
  const [sending, setSending] = useState(false);
  const [pressed, setPressed] = useState<ConfirmReviewResult | null>(null);
  const typed = useReviewResult(reviewKey(review));
  const result = pressed ?? typed;

  const failure = result && !result.ok ? result : null;
  const ended = result?.ok === true || (!!failure && !RETRY_REASONS.includes(failure.reason));

  const send = async () => {
    setSending(true);
    setPressed(await sendReview(review));
    setSending(false);
  };

  return (
    <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
      <h3 className="text-sm font-semibold text-slate-800">{REVIEW_CARD.title}</h3>

      <dl className="space-y-1.5 text-xs">
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">{REVIEW_CARD.consultant}</dt>
          <dd className="text-slate-800">{review.consultant}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">{REVIEW_CARD.session}</dt>
          <dd className="text-slate-800">{REVIEW_CARD.sessionOf(review.session, review.dateLabel)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-slate-500">{REVIEW_CARD.rate}</dt>
          <dd className="flex items-center gap-0.5" aria-label={REVIEW_CARD.stars(review.rate)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star
                key={n}
                className={n <= review.rate ? "size-3.5 fill-amber-400 text-amber-400" : "size-3.5 text-slate-300"}
                strokeWidth={1.5}
              />
            ))}
          </dd>
        </div>
      </dl>

      <div className="space-y-1 text-xs">
        <p className="text-slate-500">{REVIEW_CARD.comment}</p>
        <p className="whitespace-pre-wrap wrap-break-word rounded-xl bg-slate-50 p-2.5 leading-5 text-slate-800">
          {review.comment}
        </p>
      </div>

      <div className="flex justify-between gap-3 text-xs">
        <span className="text-slate-500">{REVIEW_CARD.name}</span>
        <span className="text-slate-800">{review.name}</span>
      </div>

      {/* the button, then what happened */}
      <div className="space-y-2 border-t border-slate-100 pt-3">
        {result?.ok ? (
          <p className="flex items-center justify-center gap-1.5 text-sm font-medium text-emerald-700">
            <CircleCheck className="size-4" strokeWidth={1.5} />
            {REVIEW_CARD.done}
          </p>
        ) : (
          <>
            {failure && <p className="text-xs text-red-600">{failure.message}</p>}
            {(failure?.reason === "limit" || failure?.reason === "limiter_unavailable") && (
              <SupportCard support={{ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" }} />
            )}
            {!ended && (
              <>
                <p className="text-center text-xs text-slate-500">{REVIEW_CARD.hint}</p>
                <button
                  type="button"
                  onClick={send}
                  disabled={sending || disabled}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-slate-900 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
                >
                  {sending && <Loader2 className="size-4 animate-spin" />}
                  {sending ? REVIEW_CARD.confirming : REVIEW_CARD.confirm}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
