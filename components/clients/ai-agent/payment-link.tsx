// components
import CurrencyLabel from "@/components/clients/shared/currency-label";

// constants
import { PAYMENT_LINK, PAYMENT_METHOD_LABELS } from "@/constants/ai-agent/copy";

// types
import type { AgentPaymentMethod } from "@/lib/ai-agent/schemas";

// icons
import { CreditCard, ShieldCheck } from "lucide-react";

// props
interface Props {
  url: string;
  method: AgentPaymentMethod;
  // sar, tax included
  total: number;
  holdMinutes: number;
}

// the payment link after the summary card's confirm (never from the model): the gateway's page,
// opened like the website's own redirect
export function PaymentLink({ url, method, total, holdMinutes }: Props) {
  return (
    <div className="space-y-3 rounded-xl bg-emerald-50/60 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-emerald-600" strokeWidth={1.5} />
          <h4 className="text-sm font-semibold text-slate-800">{PAYMENT_LINK.title}</h4>
        </div>
        <CurrencyLabel amount={total} tax={0} size="sm" textStyle="text-sm font-semibold text-slate-800" />
      </div>
      <p className="text-xs text-slate-600">{PAYMENT_METHOD_LABELS[method]}</p>
      <a
        href={url}
        rel="noopener noreferrer"
        className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-slate-900 text-sm font-medium text-white transition-colors hover:bg-slate-800"
      >
        <CreditCard className="size-4" strokeWidth={1.5} />
        {PAYMENT_LINK.pay}
      </a>
      <div className="space-y-0.5 text-[11px] text-slate-500">
        <p>{PAYMENT_LINK.afterPayment}</p>
        <p>{PAYMENT_LINK.hold(holdMinutes)}</p>
      </div>
    </div>
  );
}
