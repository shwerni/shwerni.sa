// shwerni ai agent: the message type shared by the chat endpoint and the page, and each card's
// data type. type-only imports: nothing of the server tools reaches the client bundle

// types
import type { InferUITools, UIDataTypes, UIMessage } from "ai";
import type { z } from "zod";
import type { AgentTools } from "@/lib/ai-agent/tools";
import type {
  agentArticle,
  agentBookingDraft,
  agentConsultant,
  agentCoupon,
  agentService,
  getActiveOffersOutput,
  agentOrderBrief,
  agentReviewDraft,
  getAvailableTimesOutput,
  getConsultantPackagesOutput,
  getConsultantSummaryOutput,
  getMyOrderOutput,
  agentChange,
  agentConsultantSession,
  consultantHelpOutput,
  getDashboardLinksOutput,
  getDayOrdersOutput,
  getDayTimingsOutput,
  getOrderLinksOutput,
  getSupportOutput,
  prepareBookingOutput,
  showSafetyOutput,
  showSignInOutput,
} from "@/lib/ai-agent/schemas";

// a chat message: text parts and typed tool parts ("tool-searchConsultants", …)
export type AgentUITools = InferUITools<AgentTools>;
export type AgentUIMessage = UIMessage<never, UIDataTypes, AgentUITools>;
export type AgentMessagePart = AgentUIMessage["parts"][number];

// the cards' data
export type AgentConsultant = z.infer<typeof agentConsultant>;
export type AgentArticle = z.infer<typeof agentArticle>;
export type AgentCoupon = z.infer<typeof agentCoupon>;
export type AgentOffers = z.infer<typeof getActiveOffersOutput>;
export type AgentService = z.infer<typeof agentService>;
export type AgentSupport = z.infer<typeof getSupportOutput>;
export type AgentSafety = z.infer<typeof showSafetyOutput>;
export type AgentSignIn = z.infer<typeof showSignInOutput>;
export type AgentTimes = z.infer<typeof getAvailableTimesOutput>;
export type AgentPackages = z.infer<typeof getConsultantPackagesOutput>;
export type AgentBookingDraft = z.infer<typeof agentBookingDraft>;
export type AgentPrepareBooking = z.infer<typeof prepareBookingOutput>;
export type AgentSlot = AgentTimes["alternatives"][number];
export type AgentOrderBrief = z.infer<typeof agentOrderBrief>;
export type AgentMyOrder = Extract<z.infer<typeof getMyOrderOutput>, { found: true }>;
export type AgentDayTimings = z.infer<typeof getDayTimingsOutput>;
export type AgentConsultantSession = z.infer<typeof agentConsultantSession>;
export type AgentDayOrders = z.infer<typeof getDayOrdersOutput>;
export type AgentOrderLinks = Extract<z.infer<typeof getOrderLinksOutput>, { found: true }>;
export type AgentDashboardLink = z.infer<typeof getDashboardLinksOutput>["links"][number];
export type AgentConsultantHelp = z.infer<typeof consultantHelpOutput>;
export type AgentChange = z.infer<typeof agentChange>;
export type AgentReviewDraft = z.infer<typeof agentReviewDraft>;
export type AgentConsultantSummary = z.infer<typeof getConsultantSummaryOutput>;
