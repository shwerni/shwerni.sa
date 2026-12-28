"use client";
// React & Next
import { useState } from "react";

// components
import { SupportCard } from "@/components/clients/ai-agent/support-card";

// constants
import { CHANGE_CARD, CHANGE_ERRORS } from "@/constants/ai-agent/consultant";
import { SUPPORT_LABEL, SUPPORT_WHATSAPP } from "@/constants/ai-agent/copy";

// types
import type { ConfirmChangeResult } from "@/lib/ai-agent/schemas";
import type { AgentChange } from "@/types/ai-agent";

// icons
import { CircleCheck, Loader2, PencilLine, TriangleAlert } from "lucide-react";

// props
interface Props {
  change: AgentChange;
  disabled?: boolean;
}

// the change endpoint: the pending change's id only (everything else is read on the server)
async function confirmChange(changeId: string): Promise<ConfirmChangeResult> {
  try {
    const response = await fetch("/shwerni-ai-agent/change", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changeId }),
    });
    const data = (await response.json()) as ConfirmChangeResult;
    if (typeof data?.ok === "boolean") return data;
  } catch {
    // the copy below
  }
  return { ok: false, reason: "server_error", message: CHANGE_ERRORS.server_error };
}

// a confirm that can be pressed again (nothing was claimed)
const RETRY_REASONS = ["rate_limited", "invalid_input"];

// a change card from a propose tool: what changes (before → after), its warnings and "تأكيد". only
// this button applies the change, through the endpoint, never through the model
export function ConfirmChange({ change, disabled }: Props) {
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ConfirmChangeResult | null>(null);

  const done = result?.ok === true;
  const failure = result && !result.ok ? result : null;
  const ended = !!failure && !RETRY_REASONS.includes(failure.reason);

  // a card from a reopened chat keeps no change id: what it showed, and nothing to confirm
  const changeId = change.changeId;

  const confirm = async () => {
    if (!changeId) return;
    setSending(true);
    setResult(await confirmChange(changeId));
    setSending(false);
  };

  return (
    <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
      {/* what changes */}
      <div className="space-y-0.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <PencilLine className="size-4 text-slate-500" strokeWidth={1.5} />
          <h3>{change.title}</h3>
        </div>
        {change.subtitle && <p className="text-xs text-slate-500">{change.subtitle}</p>}
      </div>

      <div className="space-y-2.5">
        {change.lines.map((line) => (
          <div key={line.label} className="space-y-1 text-xs">
            <p className="font-medium text-slate-700">{line.label}</p>
            {line.before !== null && (
              <p className="text-slate-500">
                <span className="text-slate-400">{CHANGE_CARD.before}: </span>
                {line.before}
              </p>
            )}
            {line.after !== null && (
              <p className="text-slate-800">
                <span className="text-slate-400">{CHANGE_CARD.after}: </span>
                {line.after}
              </p>
            )}
          </div>
        ))}
      </div>

      {change.warnings.length > 0 && (
        <ul className="space-y-1.5 rounded-xl bg-amber-50 p-2.5 text-xs leading-5 text-amber-800">
          {change.warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-1.5">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} />
              <span>{warning}</span>
            </li>
          ))}
        </ul>
      )}

      {/* the confirm, then what happened */}
      <div className="space-y-2 border-t border-slate-100 pt-3">
        {!changeId ? (
          <p className="text-xs text-slate-500">{CHANGE_CARD.reopened}</p>
        ) : done ? (
          <p className="flex items-center justify-center gap-1.5 text-sm font-medium text-emerald-700">
            <CircleCheck className="size-4" strokeWidth={1.5} />
            {CHANGE_CARD.done}
          </p>
        ) : (
          <>
            {failure && <p className="text-xs text-red-600">{failure.message}</p>}
            {failure?.reason === "limit" && (
              <SupportCard support={{ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" }} />
            )}
            {!ended && (
              <>
                <button
                  type="button"
                  onClick={confirm}
                  disabled={sending || disabled}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-slate-900 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
                >
                  {sending && <Loader2 className="size-4 animate-spin" />}
                  {sending ? CHANGE_CARD.confirming : CHANGE_CARD.confirm}
                </button>
                <p className="text-center text-[11px] text-slate-400">{CHANGE_CARD.expiry(change.expiresInMinutes)}</p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
