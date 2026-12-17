// components
import { SlotChips } from "@/components/clients/ai-agent/slot-chips";

// constants
import { PERIOD_LABELS, slotMessage } from "@/constants/ai-agent/copy";

// types
import type { AgentTimes } from "@/types/ai-agent";

// icons
import { CalendarClock } from "lucide-react";

// props
interface Props {
  times: AgentTimes;
  onSend: (text: string) => void;
  disabled?: boolean;
}

const PERIODS = ["late", "day", "noon", "night"] as const;

// a consultant's free times on one day (getAvailableTimes), by day part like the website's date
// step, and the nearest free slots when the asked time or the day has none. a time chip sends a
// normal client message
export function TimeSlots({ times, onSend, disabled }: Props) {
  if (!times.consultant) return null;
  const groups = PERIODS.filter((p) => times.periods[p].length > 0);

  return (
    <div className="space-y-3">
      {groups.length > 0 && (
        <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <CalendarClock className="size-4 text-slate-500" strokeWidth={1.5} />
            <span>
              {times.dayLabel} {times.date.slice(8, 10)}-{times.date.slice(5, 7)}
            </span>
          </div>
          {groups.map((period) => (
            <div key={period} className="space-y-1.5">
              <p className="text-xs text-slate-500">{PERIOD_LABELS[period]}</p>
              <div className="flex flex-wrap gap-1.5">
                {times.periods[period].map((t) => (
                  <button
                    key={t.time}
                    type="button"
                    disabled={disabled}
                    onClick={() => onSend(slotMessage(`${times.dayLabel} ${t.label}`))}
                    className="rounded-full bg-slate-50 px-3 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <SlotChips slots={times.alternatives} onSend={onSend} disabled={disabled} />
    </div>
  );
}
