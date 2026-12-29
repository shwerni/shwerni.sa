"use client";

// React & Next
import { useState } from "react";

// components
import { CardsRow } from "@/components/clients/ai-agent/cards-row";
import { ConsultantAgentCard } from "@/components/clients/ai-agent/consultant-agent-card";

// constants
import { MORE_CONSULTANTS } from "@/constants/ai-agent/copy";
import { VISIBLE_CONSULTANT_CARDS } from "@/constants/ai-agent/limits";

// types
import type { AgentConsultant } from "@/types/ai-agent";

// props
interface Props {
  consultants: AgentConsultant[];
  onSend: (text: string) => void;
  disabled?: boolean;
}

// a search's consultant cards (the first VISIBLE_CONSULTANT_CARDS, the rest behind the «اقتراحات
// أكثر» chip: opened here, no message) or one (getConsultant)
export function ConsultantCards({ consultants, onSend, disabled }: Props) {
  const [open, setOpen] = useState(false);
  if (consultants.length === 0) return null;

  const shown = open ? consultants : consultants.slice(0, VISIBLE_CONSULTANT_CARDS);
  const more = consultants.length > shown.length;

  return (
    <div className="space-y-2">
      <CardsRow>
        {shown.map((c) => (
          <ConsultantAgentCard key={c.cid} consultant={c} onSend={onSend} disabled={disabled} />
        ))}
      </CardsRow>
      {more && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-full bg-white px-3.5 py-1.5 text-xs text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50"
        >
          {MORE_CONSULTANTS}
        </button>
      )}
    </div>
  );
}
