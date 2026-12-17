// React & Next
import Link from "next/link";

// types
import type { AgentService } from "@/types/ai-agent";

// icons
import { ChevronLeft } from "lucide-react";

// props
interface Props {
  services: AgentService[];
}

// platform services from getServices: title, one line, link to the page
export function ServiceCards({ services }: Props) {
  if (services.length === 0) return null;

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {services.map((s) => (
        <Link
          key={s.key}
          href={s.url}
          className="group flex items-center gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100 transition-colors hover:ring-slate-200"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <h3 className="text-sm font-semibold text-slate-800">{s.label}</h3>
            <p className="line-clamp-2 text-xs text-slate-500">{s.description}</p>
          </div>
          <ChevronLeft
            className="size-4 text-slate-400 transition-transform group-hover:-translate-x-0.5"
            strokeWidth={1.5}
          />
        </Link>
      ))}
    </div>
  );
}
