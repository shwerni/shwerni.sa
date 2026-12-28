// React & Next
import Link from "next/link";

// components
import CopyButton from "@/components/shared/copy-button";
import { CardsRow } from "@/components/clients/ai-agent/cards-row";

// types
import type { AgentOffers } from "@/types/ai-agent";

// icons
import { BadgePercent, ChevronLeft, Sparkles } from "lucide-react";

// props
interface Props {
  offers: AgentOffers;
}

// the running campaign, discounts and public coupons from getActiveOffers
export function OfferCard({ offers }: Props) {
  const { campaign, discounts, coupons, hasMore } = offers;
  if (!campaign && discounts.length === 0 && coupons.length === 0) return null;

  return (
    <div className="space-y-3">
      {/* campaign and discounts */}
      {(campaign || discounts.length > 0) && (
        <div className="space-y-2 rounded-2xl bg-emerald-50/60 p-3.5">
          {campaign && (
            <Link href={campaign.url} className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 size-4 text-emerald-600" strokeWidth={1.5} />
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-slate-800">{campaign.title}</h3>
                {campaign.subtitle && <p className="text-xs text-slate-600">{campaign.subtitle}</p>}
              </div>
            </Link>
          )}
          {discounts.map((d) => (
            <div key={`${d.title}-${d.endsAt}`} className="flex items-start gap-2.5">
              <BadgePercent className="mt-0.5 size-4 text-emerald-600" strokeWidth={1.5} />
              <div className="space-y-0.5">
                <h4 className="text-sm font-medium text-slate-800">{d.title}</h4>
                <p className="line-clamp-2 text-xs text-slate-600">{d.description}</p>
                <p className="text-[11px] text-slate-400">ينتهي {d.endsAt}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* coupons */}
      {coupons.length > 0 && (
        <CardsRow>
          {coupons.map((c) => (
            <div
              key={c.code}
              className="flex w-56 shrink-0 snap-start flex-col gap-2 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  خصم {c.percent} %
                </span>
                <span className="truncate text-[11px] text-slate-400">
                  {c.scope === "platform" ? "خصم شاورني" : c.consultantName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-lg font-semibold tracking-wide text-slate-800" dir="ltr">
                  {c.code}
                </span>
                <CopyButton value={c.code} size="sm" hideLabel className="text-slate-500" />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>{c.expiresAt ? `ينتهي ${c.expiresAt}` : ""}</span>
                <Link href={c.url} className="text-theme-700 hover:underline">
                  استخدم الآن
                </Link>
              </div>
            </div>
          ))}
        </CardsRow>
      )}

      {/* the rest of the coupons: only the top ones are shown here */}
      {hasMore && (
        <Link
          href="/coupons"
          className="flex h-9 w-fit items-center justify-center gap-1.5 rounded-full bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800"
        >
          كل الكوبونات
          <ChevronLeft className="size-4" strokeWidth={1.5} />
        </Link>
      )}
    </div>
  );
}
