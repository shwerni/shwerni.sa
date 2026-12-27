// components
import { CardsRow } from "@/components/clients/ai-agent/cards-row";

// constants
import { ORDER_CARD, ORDER_STATUS_LABELS, orderMessage } from "@/constants/ai-agent/copy";

// utils
import { cn } from "@/utils/utils";

// types
import type { AgentOrderBrief } from "@/types/ai-agent";

// icons
import { CalendarClock, ChevronLeft } from "lucide-react";

// props
interface Props {
  orders: AgentOrderBrief[];
  onSend: (text: string) => void;
  disabled?: boolean;
}

// a session state's badge colors
export const ORDER_STATUS_STYLES: Record<AgentOrderBrief["status"], string> = {
  upcoming: "bg-sky-50 text-sky-700",
  now: "bg-emerald-50 text-emerald-700",
  completed: "bg-slate-100 text-slate-600",
  missed: "bg-amber-50 text-amber-700",
};

// the client's latest orders (getMyOrders): tapping one sends a normal client message about it
export function OrderCards({ orders, onSend, disabled }: Props) {
  if (orders.length === 0) return null;

  return (
    <CardsRow>
      {orders.map((o) => (
        <button
          key={o.oid}
          type="button"
          disabled={disabled}
          onClick={() => onSend(orderMessage(o.oid))}
          className="group flex w-60 shrink-0 snap-start flex-col gap-2.5 rounded-2xl bg-white p-3.5 text-start ring-1 ring-slate-100 transition-colors hover:ring-slate-200 disabled:opacity-60"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-xs text-slate-500">{ORDER_CARD.order(o.oid)}</span>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", ORDER_STATUS_STYLES[o.status])}>
              {ORDER_STATUS_LABELS[o.status]}
            </span>
          </div>

          <h3 className="w-full truncate text-sm font-semibold text-slate-800">{o.consultantName}</h3>

          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <CalendarClock className="size-3.5 shrink-0 text-slate-400" strokeWidth={1.5} />
            <span className="truncate">
              {o.dateLabel} · {o.timeLabel}
            </span>
          </div>

          <div className="flex w-full items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              {ORDER_CARD.duration(o.duration)}
              {o.isPackage && ` · ${ORDER_CARD.package}`}
              {o.sessionsLeft !== undefined && ` · ${ORDER_CARD.sessionsLeft(o.sessionsLeft)}`}
            </span>
            <ChevronLeft
              className="size-4 text-slate-400 transition-transform group-hover:-translate-x-0.5"
              strokeWidth={1.5}
            />
          </div>
        </button>
      ))}
    </CardsRow>
  );
}
