// components
import { ORDER_STATUS_STYLES } from "@/components/clients/ai-agent/order-cards";

// constants
import {
  ORDER_ACTION_LABELS,
  ORDER_CARD,
  ORDER_STATUS_LABELS,
  orderGoPath,
} from "@/constants/ai-agent/copy";

// utils
import { cn } from "@/utils/utils";

// types
import type { AgentMyOrder } from "@/types/ai-agent";

// icons
import { CalendarClock, CalendarPlus, Headphones, Star, UserRound } from "lucide-react";

// props
interface Props {
  details: AgentMyOrder;
}

// each button's icon
const ACTION_ICONS = {
  join: Headphones,
  review: Star,
  consultant: UserRound,
  nextSession: CalendarPlus,
} as const;

// one of the client's orders (getMyOrder): the brief and its buttons. each button is a plain link
// (a full page load, no prefetch) to the link checker, which checks the order again and redirects;
// no link or token is ever in the message
export function OrderDetails({ details }: Props) {
  const { order, actions } = details;

  return (
    <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-slate-500">{ORDER_CARD.order(order.oid)}</span>
        <div className="flex items-center gap-1.5">
          {order.gift && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {ORDER_CARD.gift}
            </span>
          )}
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-medium",
              order.refunded ? "bg-slate-100 text-slate-600" : ORDER_STATUS_STYLES[order.status],
            )}
          >
            {order.refunded ? ORDER_CARD.refunded : ORDER_STATUS_LABELS[order.status]}
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        <h3 className="text-sm font-semibold text-slate-800">{order.consultantName}</h3>
        <div className="flex items-center gap-1.5 text-xs text-slate-600">
          <CalendarClock className="size-3.5 shrink-0 text-slate-400" strokeWidth={1.5} />
          <span>
            {order.dateLabel} · {order.timeLabel} · {ORDER_CARD.duration(order.duration)}
          </span>
        </div>
        {order.isPackage && (
          <p className="text-[11px] text-slate-500">
            {ORDER_CARD.session(order.session, order.sessionCount)}
            {order.sessionsLeft !== undefined && ` · ${ORDER_CARD.sessionsLeft(order.sessionsLeft)}`}
          </p>
        )}
        {order.gift && !order.refunded && actions.length === 0 && (
          <p className="text-[11px] text-slate-500">{ORDER_CARD.giftPayer}</p>
        )}
      </div>

      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((action, i) => {
            const Icon = ACTION_ICONS[action];
            return (
              <a
                key={action}
                href={orderGoPath(action, order.oid, order.session)}
                rel="noreferrer"
                className={cn(
                  "flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm transition-colors",
                  i === 0
                    ? "bg-slate-900 font-medium text-white hover:bg-slate-800"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
                )}
              >
                <Icon className="size-4" strokeWidth={1.5} />
                {ORDER_ACTION_LABELS[action]}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
