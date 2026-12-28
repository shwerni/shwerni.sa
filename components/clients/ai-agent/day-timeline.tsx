// constants
import { DAY_TIMELINE, SLOT_STATE_LABELS, dayTimelineNote } from "@/constants/ai-agent/consultant";

// utils
import { cn } from "@/utils/utils";

// types
import type { AgentDayTimings } from "@/types/ai-agent";

// props
interface Props {
  timings: AgentDayTimings;
}

// a time's chip colors, by state
const STATE_STYLES: Record<AgentDayTimings["slots"][number]["state"], string> = {
  free: "bg-emerald-50 text-emerald-700 ring-emerald-100",
  booked: "bg-sky-50 text-sky-700 ring-sky-100",
  held: "bg-amber-50 text-amber-700 ring-amber-100",
  passed: "bg-slate-50 text-slate-400 ring-slate-100",
};

// the consultant's times on a day (getDayTimings): each weekly time with its state, 12-hour times,
// the session running now highlighted. read-only
export function DayTimeline({ timings }: Props) {
  if (timings.note) return null;

  return (
    <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
      <h3 className="text-sm font-semibold text-slate-800">{DAY_TIMELINE.title(timings.dayLabel)}</h3>

      {timings.slots.length === 0 ? (
        <p className="text-xs text-slate-500">{DAY_TIMELINE.empty}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2">
          {timings.slots.map((slot) => (
            <li
              key={slot.time}
              className={cn(
                "flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs ring-1",
                STATE_STYLES[slot.state],
                slot.current && "ring-2 ring-emerald-500",
              )}
            >
              <span className="font-medium">{slot.label}</span>
              <span className="text-[11px]">{slot.current ? DAY_TIMELINE.current : SLOT_STATE_LABELS[slot.state]}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] text-slate-500">{dayTimelineNote(timings.ownTimes)}</p>
    </div>
  );
}
