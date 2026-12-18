// types
import type { AgentSafety } from "@/types/ai-agent";

// constants
import { SAFETY_CARDS } from "@/constants/ai-agent/safety";

// icons
import { Phone } from "lucide-react";

// props
interface Props {
  safety: AgentSafety;
}

// the safety card (showSafety, or the chat route's fixed reply): its kind's fixed line, then the
// numbers, each a tel: link. the model never writes this text
export function SafetyCard({ safety }: Props) {
  return (
    <div className="w-full max-w-sm space-y-1 rounded-2xl bg-rose-50/70 p-2">
      <p className="px-2.5 pt-1.5 pb-1 text-sm leading-6 text-slate-700">{SAFETY_CARDS[safety.kind].line}</p>
      {safety.numbers.map((n) => (
        <a
          key={n.number}
          href={`tel:${n.number}`}
          className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-rose-100/60"
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-white">
            <Phone className="size-4 text-rose-600" strokeWidth={1.5} />
          </span>
          <span className="flex-1 text-xs text-slate-700">{n.label}</span>
          <span className="text-base font-semibold text-rose-700" dir="ltr">
            {n.number}
          </span>
        </a>
      ))}
    </div>
  );
}
