// utils
import { riyadhDateString } from "@/utils/date";

// constants
import {
  AI_AGENT_CHAT_RETENTION_DAYS,
  AI_AGENT_DRAFT_RETENTION_DAYS,
  AI_AGENT_FLAG_RETENTION_DAYS,
  AI_AGENT_GUEST_CHAT_RETENTION_DAYS,
  AI_AGENT_PENDING_CHANGE_RETENTION_DAYS,
  AI_AGENT_USAGE_RETENTION_DAYS,
} from "@/constants/ai-agent/limits";

const DAY_MS = 86_400_000;

export type RetentionCutoffs = {
  // an account's saved chats whose last message (updatedAt) is before this
  conversations: Date;
  // a guest's saved chats whose last message is before this, and guests' consents given before it
  guestConversations: Date;
  guestConsents: Date;
  // usage log rows, booking drafts and pending changes created before these
  usageLogs: Date;
  drafts: Date;
  pendingChanges: Date;
  // the admins' flags resolved before this (an open flag stays)
  resolvedFlags: Date;
  // a consultant's own date times dated before this riyadh day ("yyyy-MM-dd")
  dayOverridesBefore: string;
};

/**
 * what the daily retention cron deletes: a row "older than n days" is strictly before now minus n
 * days (one exactly n days old stays until the next run); a date override goes once its riyadh day
 * has passed (today's stays)
 * @param now the run's time
 */
export function retentionCutoffs(now: Date): RetentionCutoffs {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);
  return {
    conversations: daysAgo(AI_AGENT_CHAT_RETENTION_DAYS),
    guestConversations: daysAgo(AI_AGENT_GUEST_CHAT_RETENTION_DAYS),
    guestConsents: daysAgo(AI_AGENT_GUEST_CHAT_RETENTION_DAYS),
    usageLogs: daysAgo(AI_AGENT_USAGE_RETENTION_DAYS),
    drafts: daysAgo(AI_AGENT_DRAFT_RETENTION_DAYS),
    pendingChanges: daysAgo(AI_AGENT_PENDING_CHANGE_RETENTION_DAYS),
    resolvedFlags: daysAgo(AI_AGENT_FLAG_RETENTION_DAYS),
    dayOverridesBefore: riyadhDateString(now),
  };
}
