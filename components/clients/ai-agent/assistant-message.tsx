// React & Next
import Image from "next/image";

// components
import { ToolStatus } from "@/components/clients/ai-agent/tool-status";
import { TypingIndicator } from "@/components/clients/ai-agent/typing-indicator";
import { OfferCard } from "@/components/clients/ai-agent/offer-card";
import { SafetyCard } from "@/components/clients/ai-agent/safety-card";
import { SupportCard } from "@/components/clients/ai-agent/support-card";
import { ServiceCards } from "@/components/clients/ai-agent/service-card";
import { ArticleCards } from "@/components/clients/ai-agent/article-cards";
import { ConsultantCards } from "@/components/clients/ai-agent/consultant-cards";
import { ConsultantCardsSkeleton } from "@/components/clients/ai-agent/cards-skeleton";
import { TimeSlots } from "@/components/clients/ai-agent/time-slots";
import { SlotChips } from "@/components/clients/ai-agent/slot-chips";
import { PackageCards } from "@/components/clients/ai-agent/package-cards";
import { BookingSummary } from "@/components/clients/ai-agent/booking-summary";
import { SignInCard } from "@/components/clients/ai-agent/sign-in-card";
import { OrderCards } from "@/components/clients/ai-agent/order-cards";
import { OrderDetails } from "@/components/clients/ai-agent/order-details";
import { ReviewConfirm } from "@/components/clients/ai-agent/review-confirm";
import { DayTimeline } from "@/components/clients/ai-agent/day-timeline";
import { ConsultantSessions } from "@/components/clients/ai-agent/consultant-sessions";
import { DashboardLinks } from "@/components/clients/ai-agent/dashboard-links";
import { ConsultantSummary } from "@/components/clients/ai-agent/consultant-summary";
import { ConsultantHelp } from "@/components/clients/ai-agent/consultant-help";
import { ConfirmChange } from "@/components/clients/ai-agent/confirm-change";

// constants
import { SUPPORT_LABEL, SUPPORT_WHATSAPP } from "@/constants/ai-agent/copy";
import { CONSULTANT_ORDER_CARD } from "@/constants/ai-agent/consultant";

// types
import type { AgentMessagePart, AgentUIMessage } from "@/types/ai-agent";

// props
interface Props {
  message: AgentUIMessage;
  // this message is the one streaming now
  running: boolean;
  onSend: (text: string) => void;
  disabled?: boolean;
}

// one part of the reply. text is plain text (never markdown or links); every card comes from a
// tool result, never from the model's text
function Part({ part, running, onSend, disabled }: Omit<Props, "message"> & { part: AgentMessagePart }) {
  if (part.type === "text") {
    if (!part.text.trim()) return null;
    return (
      <p className="whitespace-pre-wrap wrap-break-word text-[15px] leading-7 text-slate-800">{part.text}</p>
    );
  }

  if (!part.type.startsWith("tool-") || !("state" in part)) return null;
  const tool = part.type.slice("tool-".length);

  // the tool is still running: its status line (only while this reply streams)
  if (part.state === "input-streaming" || part.state === "input-available") {
    if (!running) return null;
    return (
      <div className="space-y-3">
        <ToolStatus tool={tool} />
        {tool === "searchConsultants" && <ConsultantCardsSkeleton />}
      </div>
    );
  }

  if (part.state !== "output-available") return null;

  switch (part.type) {
    case "tool-searchConsultants":
      return <ConsultantCards consultants={part.output.consultants} onSend={onSend} disabled={disabled} />;
    case "tool-getConsultant":
      return part.output.consultant ? (
        <ConsultantCards consultants={[part.output.consultant]} onSend={onSend} disabled={disabled} />
      ) : null;
    case "tool-searchArticles":
      return <ArticleCards articles={part.output.articles} />;
    case "tool-getActiveOffers":
      return <OfferCard offers={part.output} />;
    case "tool-getServices":
      return <ServiceCards services={part.output.services} />;
    case "tool-getSupport":
      return <SupportCard support={part.output} />;
    case "tool-showSafety":
      return <SafetyCard safety={part.output} />;
    case "tool-getAvailableTimes":
      return <TimeSlots times={part.output} onSend={onSend} disabled={disabled} />;
    case "tool-getConsultantPackages":
      return <PackageCards packages={part.output} onSend={onSend} disabled={disabled} />;
    case "tool-prepareBooking":
      if (part.output.draft) return <BookingSummary draft={part.output.draft} onSend={onSend} disabled={disabled} />;
      if (part.output.reason === "limit" || part.output.reason === "limiter_unavailable" || part.output.reason === "phone")
        return <SupportCard support={{ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" }} />;
      return <SlotChips slots={part.output.alternatives} onSend={onSend} disabled={disabled} />;
    case "tool-showSignIn":
      return <SignInCard signIn={part.output} />;
    case "tool-getMyOrders":
      if (part.output.note === "limit")
        return <SupportCard support={{ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" }} />;
      return <OrderCards orders={part.output.orders} onSend={onSend} disabled={disabled} />;
    case "tool-getMyOrder":
      if (part.output.found) return <OrderDetails details={part.output} />;
      if (part.output.reason === "limit")
        return <SupportCard support={{ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" }} />;
      return null;
    // the review card: only its "تأكيد" (or a typed «تأكيد») sends the review
    case "tool-prepareReview":
      if (part.output.review) return <ReviewConfirm review={part.output.review} disabled={disabled} />;
      if (part.output.reason === "limit")
        return <SupportCard support={{ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" }} />;
      return null;
    case "tool-getDayTimings":
      if (part.output.note === "limit")
        return <SupportCard support={{ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" }} />;
      return <DayTimeline timings={part.output} />;
    case "tool-getDayOrders":
      if (part.output.note === "limit")
        return <SupportCard support={{ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" }} />;
      if (part.output.note) return null;
      return (
        <ConsultantSessions
          title={CONSULTANT_ORDER_CARD.dayTitle(part.output.dayLabel)}
          sessions={part.output.orders}
          empty={CONSULTANT_ORDER_CARD.empty}
        />
      );
    case "tool-getOrderLinks":
      if (part.output.found) return <ConsultantSessions title={null} sessions={part.output.sessions} />;
      if (part.output.reason === "limit")
        return <SupportCard support={{ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" }} />;
      return null;
    case "tool-getConsultantSummary":
      if (part.output.note === "limit")
        return <SupportCard support={{ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason: "other" }} />;
      return <ConsultantSummary summary={part.output} />;
    case "tool-getDashboardLinks":
      return <DashboardLinks links={part.output.links} />;
    case "tool-consultantHelp":
      return <ConsultantHelp help={part.output} />;
    // the change cards: only their "تأكيد" applies a change
    case "tool-proposeWeekdayTimings":
    case "tool-proposeDateTimings":
    case "tool-proposeCoupon":
    case "tool-proposePrices":
    case "tool-proposeDiscountMembership":
      return part.output.change ? <ConfirmChange change={part.output.change} disabled={disabled} /> : null;
    default:
      return null;
  }
}

// does the reply show anything yet (text or a tool)?
export const hasVisibleParts = (message: AgentUIMessage) =>
  message.parts.some((p) => (p.type === "text" ? p.text.trim().length > 0 : p.type.startsWith("tool-")));

// the assistant's row: the avatar and its content
export function AssistantShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-50">
        <Image src="/svg/shwerni-logo-icon.svg" alt="" width={18} height={18} />
      </span>
      <div className="min-w-0 flex-1 space-y-3">{children}</div>
    </div>
  );
}

// the index of the reply's last non-empty text part (-1 when there is none)
const lastTextIndex = (message: AgentUIMessage) =>
  message.parts.reduce((last, p, i) => (p.type === "text" && p.text.trim().length > 0 ? i : last), -1);

// the assistant's reply: its tool cards in order and only its last text part (text the model wrote
// before a tool call is hidden; the saved message keeps every part); the typing dots until it
// shows something
export function AssistantMessage({ message, running, onSend, disabled }: Props) {
  const lastText = lastTextIndex(message);
  return (
    <AssistantShell>
      {running && !hasVisibleParts(message) ? (
        <TypingIndicator />
      ) : (
        message.parts.map((part, i) =>
          part.type === "text" && i !== lastText ? null : (
            <Part key={`${message.id}-${i}`} part={part} running={running} onSend={onSend} disabled={disabled} />
          ),
        )
      )}
    </AssistantShell>
  );
}
