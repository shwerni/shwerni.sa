// constants
import { TOOL_STATUS } from "@/constants/ai-agent/copy";

// icons
import { Sparkles } from "lucide-react";

// props
interface Props {
  tool: string;
}

// the line shown while a tool runs, with a shimmer (styles/ai-agent.css)
export function ToolStatus({ tool }: Props) {
  const label = TOOL_STATUS[tool];
  if (!label) return null;

  return (
    <div className="flex items-center gap-2 py-1" role="status">
      <Sparkles className="size-3.5 text-slate-400" strokeWidth={1.5} />
      <span className="ai-agent-shimmer text-sm">{label}</span>
    </div>
  );
}
