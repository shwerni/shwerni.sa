// shwerni ai agent: the input and output schemas of every tool. client-safe (no server imports):
// the tools (lib/ai-agent/tools.ts) validate with them, the history sanitizer (messages.ts) checks
// old tool parts with them, and the cards take their types from them (types/ai-agent.ts)

// packages
import { z } from "zod";

// prisma types
import { Categories, Gender, Weekday } from "@/lib/generated/prisma/enums";

// constants
import { SUPPORT_WHATSAPP } from "@/constants/ai-agent/copy";
import {
  MAX_ARTICLE_CARDS,
  MAX_CONSULTANT_CARDS,
  MAX_OFFER_COUPONS,
} from "@/constants/ai-agent/limits";

// every tool's name
export const AGENT_TOOL_NAMES = [
  "searchConsultants",
  "getConsultant",
  "searchArticles",
  "getActiveOffers",
  "getServices",
  "getSupport",
  "showSafety",
] as const;

export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

// the service keys getServices takes (the same list as constants/ai-agent/services.ts, which is
// server-only)
export const SERVICE_KEY_VALUES = [
  "consultants",
  "instant",
  "reconciliation",
  "programs",
  "packages",
  "discover",
  "coupons",
  "articles",
  "questions",
  "scales",
  "pleading",
  "freesessions",
  "event",
  "contact",
] as const;

// ─── inputs ───────────────────────────────────────────────────────────────────

export const searchConsultantsInput = z.object({
  category: z
    .nativeEnum(Categories)
    .optional()
    .describe("FAMILY أسري، PSYCHIC نفسي، LAW قانوني، PERSONAL شخصي/تطوير ذات"),
  need: z
    .string()
    .max(100)
    .optional()
    .describe("the client's need in 2-6 arabic words from his own message, e.g. خلافات زوجية، قلق، طلاق"),
  name: z.string().max(60).optional().describe("part of a consultant's name the client asked for"),
  gender: z.nativeEnum(Gender).optional().describe("only when the client asked for a male or female consultant"),
  maxPrice: z
    .number()
    .positive()
    .max(100000)
    .optional()
    .describe("the client's budget for one session in SAR, tax included"),
  weekdays: z
    .array(z.nativeEnum(Weekday))
    .max(7)
    .optional()
    .describe("the days the client can attend"),
  timeWindow: z
    .enum(["late", "day", "noon", "night"])
    .optional()
    .describe("late: after midnight to 04:30, day: 04:30-12:00, noon: 12:00-18:00, night: 18:00-24:00"),
});

export const getConsultantInput = z.object({
  cid: z.number().int().positive().describe("the consultant's cid from a searchConsultants result"),
});

export const searchArticlesInput = z.object({
  query: z.string().min(2).max(60).describe("the topic in the client's words, arabic"),
});

export const getActiveOffersInput = z.object({});

export const getServicesInput = z.object({
  keys: z
    .array(z.enum(SERVICE_KEY_VALUES))
    .max(4)
    .optional()
    .describe("the services to show; omit for every available service"),
});

export const getSupportInput = z.object({
  reason: z.enum(["refund", "missed_session", "complaint", "payment", "account", "other"]),
});

export const showSafetyInput = z.object({});

// ─── outputs ──────────────────────────────────────────────────────────────────

const slot = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  label: z.string().max(60),
});

// one consultant card: public fields only (never phone, iban, commission or notes)
export const agentConsultant = z.object({
  cid: z.number().int().positive(),
  name: z.string().max(120),
  title: z.string().max(200),
  image: z.string().max(500).nullable(),
  gender: z.nativeEnum(Gender),
  category: z.nativeEnum(Categories),
  specialties: z.array(z.string().max(80)).max(4),
  rate: z.number().min(0).max(5).nullable(),
  reviews: z.number().int().min(0),
  years: z.number().int().min(0),
  // the starting price: the cheapest offered length, the running campaign applied, before tax
  // (the card adds tax like every site card); withTax is what the budget is compared with
  price: z
    .object({
      from: z.number().min(0),
      original: z.number().min(0).nullable(),
      minutes: z.number().int().positive(),
      tax: z.number().min(0),
      withTax: z.number().min(0),
    })
    .nullable(),
  discountLabel: z.string().max(120).nullable(),
  nextSlot: slot.nullable(),
  profileUrl: z.string().regex(/^\/consultants\/\d+$/),
});

export const searchConsultantsOutput = z.object({
  consultants: z.array(agentConsultant).max(MAX_CONSULTANT_CARDS),
  // no_match: no listable consultant fits; no_slot_in_window: none free in the asked days/hours;
  // over_budget: none within the budget; search_limit: this request already searched enough
  note: z.enum(["no_match", "no_slot_in_window", "over_budget", "search_limit"]).nullable(),
});

export const getConsultantOutput = z.object({
  consultant: agentConsultant.extend({ about: z.string().max(400) }).nullable(),
});

export const agentArticle = z.object({
  aid: z.number().int().positive(),
  title: z.string().max(300),
  excerpt: z.string().max(200),
  image: z.string().max(500),
  minutes: z.number().int().min(0),
  createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  author: z.string().max(120).nullable(),
  url: z.string().regex(/^\/articles\/\d+$/),
});

export const searchArticlesOutput = z.object({
  articles: z.array(agentArticle).max(MAX_ARTICLE_CARDS),
});

export const agentCoupon = z.object({
  code: z.string().max(60),
  percent: z.number().min(0).max(100),
  scope: z.enum(["platform", "consultant"]),
  consultantName: z.string().max(120).nullable(),
  expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  url: z.string().regex(/^\/consultants(\/\d+)?$/),
});

export const getActiveOffersOutput = z.object({
  coupons: z.array(agentCoupon).max(MAX_OFFER_COUPONS),
  discounts: z
    .array(
      z.object({
        title: z.string().max(200),
        description: z.string().max(400),
        endsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      }),
    )
    .max(3),
  campaign: z
    .object({
      title: z.string().max(200),
      subtitle: z.string().max(300).nullable(),
      url: z.literal("/event"),
    })
    .nullable(),
});

export const agentService = z.object({
  key: z.enum(SERVICE_KEY_VALUES),
  label: z.string().max(80),
  description: z.string().max(200),
  url: z.string().regex(/^\/[a-z-]+$/),
  appPath: z.string().nullable(),
});

export const getServicesOutput = z.object({
  services: z.array(agentService).max(SERVICE_KEY_VALUES.length),
});

export const getSupportOutput = z.object({
  url: z.literal(SUPPORT_WHATSAPP),
  label: z.string().max(80),
  reason: getSupportInput.shape.reason,
});

export const showSafetyOutput = z.object({
  numbers: z
    .array(z.object({ label: z.string().max(120), number: z.string().regex(/^\d{3,5}$/) }))
    .max(5),
});

// each tool's schemas, by name (the history sanitizer checks old tool parts with them)
export const AGENT_TOOL_SCHEMAS = {
  searchConsultants: { input: searchConsultantsInput, output: searchConsultantsOutput },
  getConsultant: { input: getConsultantInput, output: getConsultantOutput },
  searchArticles: { input: searchArticlesInput, output: searchArticlesOutput },
  getActiveOffers: { input: getActiveOffersInput, output: getActiveOffersOutput },
  getServices: { input: getServicesInput, output: getServicesOutput },
  getSupport: { input: getSupportInput, output: getSupportOutput },
  showSafety: { input: showSafetyInput, output: showSafetyOutput },
} satisfies Record<AgentToolName, { input: z.ZodTypeAny; output: z.ZodTypeAny }>;
