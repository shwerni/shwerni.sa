// React & Next
import Image from "next/image";

// constants
import { AGENT_GREETING, AGENT_SUBTITLE, STARTER_PROMPTS } from "@/constants/ai-agent/copy";

// props
interface Props {
  onPick: (text: string) => void;
}

// before the first message: a short greeting and the starter chips (each sends a normal message)
export function EmptyState({ onPick }: Props) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-2 py-10 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-slate-50">
        <Image src="/svg/shwerni-logo-icon.svg" alt="" width={30} height={30} />
      </span>
      <div className="space-y-2">
        <h1 className="text-xl font-semibold text-slate-800">{AGENT_GREETING}</h1>
        <p className="text-sm text-slate-500">{AGENT_SUBTITLE}</p>
      </div>
      <div className="flex max-w-md flex-wrap justify-center gap-2">
        {STARTER_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => onPick(prompt)}
            className="rounded-full bg-white px-3.5 py-2 text-sm text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50"
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}
