// components
import CurrencyLabel from "@/components/clients/shared/currency-label";

// constants
import { PACKAGE_CARDS } from "@/constants/ai-agent/copy";

// types
import type { AgentPackages } from "@/types/ai-agent";

// icons
import { Package } from "lucide-react";

// props
interface Props {
  packages: AgentPackages;
  onSend: (text: string) => void;
  disabled?: boolean;
}

// a consultant's packages (getConsultantPackages): the server's total with tax, the price per
// session and the website's saving line. "اختر الباقة" sends a normal client message
export function PackageCards({ packages, onSend, disabled }: Props) {
  if (!packages.consultant || packages.packages.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {packages.packages.map((pkg) => (
        <div
          key={pkg.packageId}
          className="w-full max-w-[15rem] space-y-2.5 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Package className="size-4 text-slate-500" strokeWidth={1.5} />
            <h3>{PACKAGE_CARDS.sessions(pkg.sessions, pkg.minutes)}</h3>
          </div>
          <div className="space-y-1">
            <div className="flex items-baseline gap-1.5">
              <CurrencyLabel amount={pkg.total} tax={0} size="sm" textStyle="text-sm font-semibold" />
              <span className="text-[11px] text-slate-500">{PACKAGE_CARDS.taxIncluded}</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <span>{PACKAGE_CARDS.perSession}</span>
              <CurrencyLabel amount={pkg.perSession} tax={0} size="xs" />
            </div>
            {pkg.saving && <p className="text-[11px] text-emerald-600">{PACKAGE_CARDS.saving(pkg.saving.percent)}</p>}
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSend(PACKAGE_CARDS.chooseMessage(pkg.sessions))}
            className="rounded-full bg-white px-3.5 py-1.5 text-xs text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            {PACKAGE_CARDS.choose}
          </button>
        </div>
      ))}
    </div>
  );
}
