// React & Next
import Link from "next/link";

// types
import type { AgentDashboardLink } from "@/types/ai-agent";

// icons
import { ChevronLeft } from "lucide-react";

// props
interface Props {
  links: AgentDashboardLink[];
}

// pages of the consultant's dashboard (getDashboardLinks): each a link to the page, which checks
// his login itself
export function DashboardLinks({ links }: Props) {
  if (links.length === 0) return null;

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {links.map((l) => (
        <Link
          key={l.key}
          href={l.url}
          className="group flex items-center gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100 transition-colors hover:ring-slate-200"
        >
          <h3 className="min-w-0 flex-1 text-sm font-semibold text-slate-800">{l.label}</h3>
          <ChevronLeft
            className="size-4 text-slate-400 transition-transform group-hover:-translate-x-0.5"
            strokeWidth={1.5}
          />
        </Link>
      ))}
    </div>
  );
}
