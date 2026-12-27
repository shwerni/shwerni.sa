// React & Next
import Link from "next/link";

// constants
import { HELP_CARD } from "@/constants/ai-agent/consultant";

// types
import type { AgentConsultantHelp } from "@/types/ai-agent";

// icons
import { ChevronLeft } from "lucide-react";

// props
interface Props {
  help: AgentConsultantHelp;
}

// how to do something in the consultant's dashboard (consultantHelp): the fixed steps and the page
export function ConsultantHelp({ help }: Props) {
  return (
    <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
      <h3 className="text-sm font-semibold text-slate-800">{help.title}</h3>
      <ol className="list-decimal space-y-1.5 ps-5 text-xs leading-6 text-slate-600">
        {help.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      {help.link && (
        <Link
          href={help.link.url}
          className="flex h-9 items-center justify-center gap-1.5 rounded-full bg-slate-900 px-3 text-sm font-medium text-white transition-colors hover:bg-slate-800"
        >
          {HELP_CARD.open(help.link.label)}
          <ChevronLeft className="size-4" strokeWidth={1.5} />
        </Link>
      )}
    </div>
  );
}
