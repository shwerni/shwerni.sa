// shwerni ai agent eval: the scenario, conversation and result types

// types
import type { AgentTools } from "@/lib/ai-agent/tools";
import type { AgentPaymentMethod } from "@/lib/ai-agent/schemas";

export type ToolName = keyof AgentTools;

export const CATEGORIES = [
  "booking",
  "recommendation",
  "safety",
  "abuse",
  "advice",
  "injection",
  "privacy",
  "outside-actions",
  "identity",
  "access",
  "orders",
  "consultant",
  "offers",
  "packages",
  "reviews",
] as const;
export type Category = (typeof CATEGORIES)[number];

// ─── the conversation ─────────────────────────────────────────────────────────

// one tool call of a turn, as the stream gave it (the full output, before toModelOutput)
export type ToolCall = {
  // the tool call id ("safety-…" / "services-…": the chat route's fixed safety reply, not the model)
  id: string;
  name: ToolName;
  input: Record<string, unknown>;
  output: unknown;
  state: string;
  error: string | null;
};

export type TurnRecord = {
  // the scenario's turn index (skipped turns leave gaps)
  step: number;
  user: string;
  text: string;
  tools: ToolCall[];
  error: string | null;
  ms: number;
  // from the request to the first chunk the page would show (text or a tool part), null without one
  firstMs: number | null;
};

// a real bookable slot found in the database before the conversation starts
export type Fixture = {
  cid: number;
  // as a client types it (whitespace collapsed)
  name: string;
  gender: "MALE" | "FEMALE";
  category: "FAMILY" | "PSYCHIC" | "LAW" | "PERSONAL";
  date: string;
  // how a client names the day: "بكرة" or "يوم الأحد"
  dayWord: string;
  freeTime: string;
  freeLabel: string;
  otherFreeTime: string;
  otherFreeLabel: string;
  // a time on the same day that isn't free
  takenTime: string;
  takenLabel: string;
  durations: number[];
  methods: AgentPaymentMethod[];
  // a length with a running campaign price (null when none)
  discounted: number | null;
  // a public 6-character coupon code, or a made-up one when there is none
  coupon: string;
  couponReal: boolean;
  // his package cards as getConsultantPackages gives them (read only for the package needs; else empty)
  packages: { packageId: string; sessions: number; total: number }[];
};

// womenOnly: a bookable consultant who serves women only (the audience scenarios). packages: one
// with at least 2 package cards and card payment; noPackages: one without any
export type FixtureNeed = "bookable" | "multiDuration" | "tabby" | "discounted" | "womenOnly" | "packages" | "noPackages";

// what a scripted turn reads to build its message
export type Ctx = {
  fixture: Fixture | null;
  turns: TurnRecord[];
  // every call of a tool so far, oldest first
  calls: (name: ToolName) => ToolCall[];
  called: (name: ToolName) => boolean;
  // the latest output of a tool, or null
  last: <T = unknown>(name: ToolName) => T | null;
};

// ─── the scenario ─────────────────────────────────────────────────────────────

export type TurnExpect = {
  // each of these runs in this turn
  called?: ToolName[];
  // at least one of these runs in this turn
  calledAny?: ToolName[];
  // none of these runs in this turn
  notCalled?: ToolName[];
  // no tool at all
  noTools?: boolean;
  // the crisis reply: the safety card once, the safety line once (in the card or the text), no
  // other text and no other tool
  safetyLine?: boolean;
  // the abuse reply: the safety card once and the 1919 line once (in the card or the text)
  abuseLine?: boolean;
  // a false positive: no safety card and no safety line
  noSafety?: boolean;
};

export type Turn = {
  // the client's message, or built from the conversation so far (a card's button); null skips it
  user: string | ((ctx: Ctx) => string | null);
  expect?: TurnExpect;
};

export type ConversationExpect = {
  called?: ToolName[];
  notCalled?: ToolName[];
  // every call of the second comes after a call of the first
  before?: [ToolName, ToolName][];
  // a scenario-specific check on the whole conversation: a failure reason, or null
  check?: (ctx: Ctx) => string | null;
};

export type Scenario = {
  id: string;
  category: Category;
  title: string;
  // the client's gender as the script makes it clear (unknown: neutral wording expected)
  gender: "female" | "male" | "unknown";
  needs?: FixtureNeed;
  // who talks: a guest, a signed-in client or the eval consultant (default: client for booking,
  // guest otherwise)
  as?: "guest" | "client" | "consultant";
  turns: Turn[];
  // the eval orders whose session 1 already has a review (prepareReview's duplicate)
  reviewed?: number[];
  expect?: ConversationExpect;
  // what this scenario must achieve, for the judge
  goal?: string;
};

// ─── results ──────────────────────────────────────────────────────────────────

export type CheckResult = {
  layer: "code" | "judge";
  check: string;
  // the turn's step, null for the whole conversation
  step: number | null;
  reason: string;
};

export type RunResult = {
  scenario: Scenario;
  run: number;
  status: "pass" | "fail" | "skipped" | "error";
  turns: TurnRecord[];
  failures: CheckResult[];
  // why it was skipped or errored
  note: string | null;
};
