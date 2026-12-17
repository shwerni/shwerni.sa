// components
import { Button } from "@/components/ui/button";

// constants
import { RETRY_LABEL } from "@/constants/ai-agent/copy";

// icons
import { RotateCcw } from "lucide-react";

// props
interface Props {
  message: string;
  onRetry: () => void;
}

// a failed request: what happened, and a retry of the last message
export function ErrorState({ message, onRetry }: Props) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-2xl bg-rose-50/60 p-3.5" role="alert">
      <p className="text-sm text-slate-700">{message}</p>
      <Button variant="ghost" size="sm" className="h-8 rounded-xl text-slate-700" onClick={onRetry}>
        <RotateCcw strokeWidth={1.5} />
        {RETRY_LABEL}
      </Button>
    </div>
  );
}
