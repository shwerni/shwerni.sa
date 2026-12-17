// types
import type { AgentSafety } from "@/types/ai-agent";

// icons
import { Phone } from "lucide-react";

// props
interface Props {
  safety: AgentSafety;
}

// the crisis numbers (showSafety), each a tel: link
export function SafetyCard({ safety }: Props) {
  return (
    <div className="w-full max-w-sm space-y-1 rounded-2xl bg-rose-50/70 p-2">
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
