// components
import { ORDER_STATUS_STYLES } from "@/components/clients/ai-agent/order-cards";

// constants
import { ORDER_STATUS_LABELS } from "@/constants/ai-agent/copy";
import {
  CONSULTANT_ACTION_LABELS,
  CONSULTANT_ORDER_CARD,
  consultantGoPath,
} from "@/constants/ai-agent/consultant";

// utils
import { cn } from "@/utils/utils";

// types
import type { AgentConsultantSession } from "@/types/ai-agent";

// icons
import { CalendarClock, Headphones, MessageSquareMore } from "lucide-react";

// props
interface Props {
  // the card's title (the day's sessions), or null (one order: its number on each row)
  title: string | null;
  sessions: AgentConsultantSession[];
  empty?: string;
}

// each button's icon
const ACTION_ICONS = { cjoin: Headphones, cchat: MessageSquareMore } as const;

// the consultant's sessions (getDayOrders, getOrderLinks): the client's first name, the time and the
// buttons. each button is a plain link (a full page load, no prefetch) to the link checker, which
// checks his login and the order again; no link or token is ever in the message
export function ConsultantSessions({ title, sessions, empty }: Props) {
  if (sessions.length === 0 && !empty) return null;

  return (
    <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
      {title && <h3 className="text-sm font-semibold text-slate-800">{title}</h3>}
      {sessions.length === 0 && <p className="text-xs text-slate-500">{empty}</p>}

      <ul className="space-y-3">
        {sessions.map((s) => (
          <li key={`${s.oid}-${s.session}`} className="space-y-2 border-t border-slate-100 pt-3 first:border-t-0 first:pt-0">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium text-slate-800">{s.clientFirstName}</span>
              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", ORDER_STATUS_STYLES[s.status])}>
                {ORDER_STATUS_LABELS[s.status]}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <CalendarClock className="size-3.5 shrink-0 text-slate-400" strokeWidth={1.5} />
              <span className="truncate">
                {s.dateLabel} · {s.timeLabel} · {CONSULTANT_ORDER_CARD.duration(s.duration)}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              {CONSULTANT_ORDER_CARD.order(s.oid)}
              {CONSULTANT_ORDER_CARD.session(s.session, s.sessionCount) &&
                ` · ${CONSULTANT_ORDER_CARD.session(s.session, s.sessionCount)}`}
            </p>
            {s.actions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {s.actions.map((action, i) => {
                  const Icon = ACTION_ICONS[action];
                  return (
                    <a
                      key={action}
                      href={consultantGoPath(action, s.oid, s.session)}
                      rel="noreferrer"
                      className={cn(
                        "flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm transition-colors",
                        i === 0
                          ? "bg-slate-900 font-medium text-white hover:bg-slate-800"
                          : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
                      )}
                    >
                      <Icon className="size-4" strokeWidth={1.5} />
                      {CONSULTANT_ACTION_LABELS[action]}
                    </a>
                  );
                })}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
