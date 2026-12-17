// components
import { CardsRow } from "@/components/clients/ai-agent/cards-row";
import { ConsultantAgentCard } from "@/components/clients/ai-agent/consultant-agent-card";

// types
import type { AgentConsultant } from "@/types/ai-agent";

// props
interface Props {
  consultants: AgentConsultant[];
  onSend: (text: string) => void;
  disabled?: boolean;
}

// up to five consultant cards (searchConsultants) or one (getConsultant)
export function ConsultantCards({ consultants, onSend, disabled }: Props) {
  if (consultants.length === 0) return null;

  return (
    <CardsRow>
      {consultants.map((c) => (
        <ConsultantAgentCard key={c.cid} consultant={c} onSend={onSend} disabled={disabled} />
      ))}
    </CardsRow>
  );
}
