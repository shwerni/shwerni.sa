// types
import type { AgentSupport } from "@/types/ai-agent";

// icons
import { MessageCircle } from "lucide-react";

// props
interface Props {
  support: AgentSupport;
}

// customer service on whatsapp (getSupport)
export function SupportCard({ support }: Props) {
  return (
    <a
      href={support.url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex w-full max-w-sm items-center gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100 transition-colors hover:ring-slate-200"
    >
      <span className="flex size-9 items-center justify-center rounded-full bg-emerald-50">
        <MessageCircle className="size-4 text-emerald-600" strokeWidth={1.5} />
      </span>
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-slate-800">{support.label}</h3>
        <p className="text-xs text-slate-500">فريقنا يتابع معك مباشرة</p>
      </div>
    </a>
  );
}
