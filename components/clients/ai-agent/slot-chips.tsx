// constants
import { slotMessage } from "@/constants/ai-agent/copy";

// types
import type { AgentSlot } from "@/types/ai-agent";

// props
interface Props {
  slots: AgentSlot[];
  onSend: (text: string) => void;
  disabled?: boolean;
}

// the nearest free slots (a taken time, an empty day): each chip sends a normal client message
// with the slot's label
export function SlotChips({ slots, onSend, disabled }: Props) {
  if (slots.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {slots.map((slot) => (
        <button
          key={`${slot.date}-${slot.time}`}
          type="button"
          disabled={disabled}
          onClick={() => onSend(slotMessage(slot.label))}
          className="rounded-full bg-white px-3.5 py-1.5 text-xs text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50 disabled:opacity-50"
        >
          {slot.label}
        </button>
      ))}
    </div>
  );
}
