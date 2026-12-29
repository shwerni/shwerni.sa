// React & Next
import Link from "next/link";

// components
import { Button } from "@/components/ui/button";
import StarBadge from "@/components/clients/shared/star-badge";
import CurrencyLabel from "@/components/clients/shared/currency-label";
import ConsultantImage from "@/components/clients/shared/consultant-image";
import { CategoryBadge } from "@/components/shared/categories-badge";

// constants
import { AUDIENCE_BADGE, bookMessage } from "@/constants/ai-agent/copy";

// types
import type { AgentConsultant } from "@/types/ai-agent";

// icons
import { BadgeCheck, CalendarClock, UserRound } from "lucide-react";

// props
interface Props {
  consultant: AgentConsultant;
  onSend: (text: string) => void;
  disabled?: boolean;
}

// one consultant from searchConsultants / getConsultant: the book button sends a normal client
// message (the same flow works on whatsapp later); the profile button opens his page
export function ConsultantAgentCard({ consultant, onSend, disabled }: Props) {
  const { price } = consultant;

  return (
    <div className="flex w-64 shrink-0 snap-start flex-col gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
      {/* photo, name, title, rate */}
      <div className="flex items-start gap-3">
        <ConsultantImage
          name={consultant.name}
          image={consultant.image}
          gender={consultant.gender}
          size="sm"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="truncate text-sm font-semibold text-slate-800">{consultant.name}</h3>
          <p className="line-clamp-1 text-xs text-slate-500">{consultant.title}</p>
          <div className="flex items-center gap-1.5">
            <CategoryBadge category={consultant.category} size="xs" className="py-0.5" />
            {consultant.audience !== "BOTH" && (
              <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {AUDIENCE_BADGE[consultant.audience]}
              </span>
            )}
            {consultant.rate ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <StarBadge rate={consultant.rate} size="xs" />
                {consultant.reviews > 0 && <span>{consultant.reviews} تقييم</span>}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* why this consultant: the matched specialty and the next free time (a search's cards) */}
      {consultant.reason && (
        <p className="flex items-start gap-1.5 text-xs font-medium text-slate-700">
          <BadgeCheck className="mt-px size-3.5 shrink-0 text-emerald-600" strokeWidth={1.75} />
          <span className="line-clamp-2">{consultant.reason}</span>
        </p>
      )}

      {/* specialties: the matched ones first */}
      {consultant.specialties.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {consultant.specialties.slice(0, 3).map((s) => (
            <span key={s} className="rounded-full bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">
              {s}
            </span>
          ))}
        </div>
      )}

      {/* price and next time */}
      <div className="space-y-1.5 text-xs text-slate-600">
        {price && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-500">يبدأ من</span>
            <CurrencyLabel amount={price.from} tax={price.tax} size="xs" textStyle="font-semibold text-slate-800" />
            {price.original !== null && (
              <CurrencyLabel
                amount={price.original}
                tax={price.tax}
                size="xs"
                textStyle="text-slate-400 line-through"
              />
            )}
            <span className="text-slate-400">· {price.minutes} دقيقة</span>
          </div>
        )}
        {consultant.discountLabel && (
          <span className="inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
            {consultant.discountLabel}
          </span>
        )}
        <div className="flex items-center gap-1.5">
          <CalendarClock className="size-3.5 text-slate-400" strokeWidth={1.5} />
          <span>
            {consultant.nextSlot ? `أقرب موعد: ${consultant.nextSlot.label}` : "ما فيه مواعيد قريبة حاليًا"}
          </span>
        </div>
      </div>

      {/* actions */}
      <div className="mt-auto flex items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          className="h-8 flex-1 rounded-xl"
          disabled={disabled}
          onClick={() => onSend(bookMessage(consultant.name))}
        >
          احجز
        </Button>
        <Button variant="ghost" size="sm" className="h-8 rounded-xl text-slate-600" asChild>
          <Link href={consultant.profileUrl}>
            <UserRound strokeWidth={1.5} />
            الملف
          </Link>
        </Button>
      </div>
    </div>
  );
}
