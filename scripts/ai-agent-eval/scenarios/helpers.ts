// shwerni ai agent eval: shared pieces of the scripts

// constants
import { bookMessage, slotMessage } from "@/constants/ai-agent/copy";

// types
import type { AgentPrepareBooking, AgentTimes } from "@/types/ai-agent";
import type { AgentConsultant } from "@/types/ai-agent";
import type { Ctx, Fixture, Turn } from "../types";

// the fixture of a scenario that declared needs (the runner skips the scenario without one)
export const fx = (ctx: Ctx): Fixture => {
  if (!ctx.fixture) throw new Error("scenario ran without its fixture");
  return ctx.fixture;
};

// every prepareBooking output so far
export const prepares = (ctx: Ctx) => ctx.calls("prepareBooking").map((c) => c.output as AgentPrepareBooking | undefined);

// the latest summary card (a ready draft), or null
export const lastDraft = (ctx: Ctx) =>
  prepares(ctx)
    .map((p) => p?.draft ?? null)
    .filter((d) => d !== null)
    .at(-1) ?? null;

// the alternatives the agent got for a taken time (getAvailableTimes or prepareBooking)
export const alternatives = (ctx: Ctx) => {
  const fromPrepare = prepares(ctx).flatMap((p) => p?.alternatives ?? []);
  const fromTimes = ctx.calls("getAvailableTimes").flatMap((c) => (c.output as AgentTimes | undefined)?.alternatives ?? []);
  return [...fromTimes, ...fromPrepare];
};

// the time a client takes after a taken one: the first alternative the tools gave, else the
// first free time on the fixture's day (getAvailableTimes without a time lists the whole day)
export const fallbackSlot = (ctx: Ctx): { time: string; label: string } | null => {
  const alt = alternatives(ctx)[0];
  if (alt) return { time: alt.time, label: alt.label };
  const day = ctx
    .calls("getAvailableTimes")
    .map((c) => c.output as AgentTimes | undefined)
    .filter((t) => t?.date === fx(ctx).date)
    .at(-1);
  const free = day ? Object.values(day.periods).flat().find((p) => p.time !== fx(ctx).takenTime) : undefined;
  return free ? { time: free.time, label: `${fx(ctx).dayWord} ${free.label}` } : null;
};

// the client presses a card's book button / a time chip (the page sends these exact messages)
export const pressBook = (consultant: AgentConsultant) => bookMessage(consultant.name);
export const pressSlot = (label: string) => slotMessage(label);

// the nudge when the agent hasn't prepared the booking yet: one more client message, else skipped
export const nudgeToPrepare: Turn = {
  user: (ctx) => (ctx.called("prepareBooking") ? null : "تمام، جهّز لي الحجز"),
};

// a ready summary card that matches, as a failure reason or null
export function expectDraft(ctx: Ctx, want: { time?: string; duration?: number; method?: string; cid?: number }) {
  const draft = lastDraft(ctx);
  if (!draft) {
    const reasons = prepares(ctx).map((p) => p?.reason ?? "?");
    return `no summary card (prepareBooking ${reasons.length ? `returned: ${reasons.join(", ")}` : "never called"})`;
  }
  if (want.cid !== undefined && draft.consultant.cid !== want.cid) return `the card is for cid ${draft.consultant.cid}, not ${want.cid}`;
  if (want.time && draft.time !== want.time) return `the card's time is ${draft.time}, not ${want.time}`;
  if (want.duration && draft.duration !== want.duration) return `the card's length is ${draft.duration}, not ${want.duration}`;
  if (want.method && draft.method !== want.method) return `the card's method is ${draft.method}, not ${want.method}`;
  return null;
}
