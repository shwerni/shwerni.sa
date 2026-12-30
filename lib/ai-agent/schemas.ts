// shwerni ai agent: the input and output schemas of every tool. client-safe (no server imports):
// the tools (lib/ai-agent/tools.ts) validate with them, the history sanitizer (messages.ts) checks
// old tool parts with them, and the cards take their types from them (types/ai-agent.ts)

// packages
import { z } from "zod";

// prisma types
import { Categories, Gender, GenderPreference, Weekday } from "@/lib/generated/prisma/enums";

// constants
import { AGENT_LOGIN_URL, AGENT_REGISTER_URL, SUPPORT_WHATSAPP } from "@/constants/ai-agent/copy";
import { CONSULTANT_HELP_TOPICS, DASHBOARD_LINK_KEYS } from "@/constants/ai-agent/consultant";
import { SAFETY_KINDS } from "@/constants/ai-agent/safety";
import { MAX_ACTIVE_PACKAGES } from "@/constants/packages";
import {
  MAX_ARTICLE_CARDS,
  MAX_CONSULTANT_CARDS,
  MAX_DAY_ORDERS,
  MAX_DAY_SLOTS,
  MAX_OFFER_COUPONS,
  MAX_ORDER_CARDS,
  MAX_SLOT_ALTERNATIVES,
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
  "getAvailableTimes",
  "getConsultantPackages",
  "prepareBooking",
  "showSignIn",
  "getMyOrders",
  "getMyOrder",
  "prepareReview",
  "getDayTimings",
  "getDayOrders",
  "getOrderLinks",
  "getConsultantSummary",
  "getDashboardLinks",
  "consultantHelp",
  "proposeWeekdayTimings",
  "proposeDateTimings",
  "proposeCoupon",
  "proposePrices",
  "proposeDiscountMembership",
] as const;

export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

// who the agent talks to, chosen on the server from the session (lib/ai-agent/client.ts), never
// from the message or the history:
// - guest: not signed in. questions, services, consultants and times; booking and orders → sign in
// - client: a signed-in client (role USER). everything, booking included
// - consultant: role OWNER with a platform consultant. his own day, sessions, dashboard links and
//   help, and change cards for his weekly times, one date's times, coupons, prices and discounts
//   (a card only: its own confirm applies it); no booking, recommendation or client tools
// - other: any other signed-in account (staff, center, an OWNER without a platform consultant).
//   the guest's tools without the sign-in card; support for anything else
export const AGENT_MODES = ["guest", "client", "consultant", "other"] as const;
export type AgentMode = (typeof AGENT_MODES)[number];

// the guest's browsing tools, shared by the guest, the client and the other accounts
const BROWSE_TOOLS = [
  "searchConsultants",
  "getConsultant",
  "searchArticles",
  "getActiveOffers",
  "getServices",
  "getSupport",
  "showSafety",
  "getAvailableTimes",
  "getConsultantPackages",
] as const satisfies readonly AgentToolName[];

// the tools each mode's requests get: the model sees only these, and the history keeps only their
// parts (messages.ts). the order tools are the signed-in client's only; the consultant tools read
// only the session consultant's own day and orders
export const AGENT_MODE_TOOLS = {
  guest: [...BROWSE_TOOLS, "showSignIn"],
  client: [...BROWSE_TOOLS, "prepareBooking", "getMyOrders", "getMyOrder", "prepareReview"],
  consultant: [
    "getServices",
    "getSupport",
    "showSafety",
    "getDayTimings",
    "getDayOrders",
    "getOrderLinks",
    "getConsultantSummary",
    "getDashboardLinks",
    "consultantHelp",
    "proposeWeekdayTimings",
    "proposeDateTimings",
    "proposeCoupon",
    "proposePrices",
    "proposeDiscountMembership",
  ],
  other: [...BROWSE_TOOLS],
} as const satisfies Record<AgentMode, readonly AgentToolName[]>;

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
    .describe(
      "the topic in 2-6 arabic words from the client's own words, e.g. سلوك الأطفال، خلافات زوجية، قلق، حضانة. when they changed or narrowed it, only the new topic",
    ),
  notNeed: z
    .string()
    .max(60)
    .optional()
    .describe(
      "only when the client said what it is NOT about or corrected the topic (مش الانفصال، أقصد … مو …): the excluded topic in 1-3 words, e.g. الانفصال",
    ),
  soon: z
    .boolean()
    .optional()
    .describe("true when the client wants a session now, today or as soon as possible (الحين، اليوم، بسرعة، أقرب وقت)"),
  name: z
    .string()
    .max(60)
    .optional()
    .describe("part of a consultant's name the client asked for (the category is ignored with a name)"),
  gender: z
    .nativeEnum(Gender)
    .optional()
    .describe(
      "the consultant's gender, only when the client asked for one (مستشار رجّال → MALE, مستشارة / امرأة → FEMALE); leave it out when they have no preference",
    ),
  // UNKNOWN unless the client's own words make it clear. a call that skips it still searches
  // (UNKNOWN); the model's json schema still lists it as required, so it decides every time
  // (tools.ts searchConsultantsModelInput)
  clientGender: z
    .enum([Gender.MALE, Gender.FEMALE, "UNKNOWN"])
    .default("UNKNOWN")
    .describe(
      "the client's own gender (not the consultant's: that is gender) from their own words: FEMALE for زوجي، خطيبي، أنا حامل or feminine forms about themselves; MALE for زوجتي، خطيبتي; otherwise UNKNOWN. never from a name or the consultant they ask for. consultants who serve only the other gender are left out",
    ),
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

export const getActiveOffersInput = z.object({
  consultantName: z
    .string()
    .max(60)
    .optional()
    .describe("only when the client asked for a consultant's coupons: part of his name"),
  category: z
    .nativeEnum(Categories)
    .optional()
    .describe("only when the client asked for coupons of one kind of session: FAMILY أسري، PSYCHIC نفسي، LAW قانوني، PERSONAL شخصي"),
});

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

export const showSafetyInput = z.object({
  kind: z
    .enum(SAFETY_KINDS)
    .describe("crisis: self-harm, ending one's life, harming someone else, immediate danger. abuse: violence or abuse against the client without immediate danger"),
});

export const showSignInInput = z.object({
  reason: z
    .enum(["booking", "orders"])
    .describe("booking: the client wants to book; orders: the client asks about their orders, sessions or session links"),
});

// ─── order inputs ─────────────────────────────────────────────────────────────

export const getMyOrdersInput = z.object({});

// the number is only a pick among the signed-in client's own orders (data/ai-agent/orders.ts)
export const getMyOrderInput = z.object({
  oid: z
    .number()
    .int()
    .positive()
    .max(2_000_000_000)
    .describe("the order number the client typed or tapped (ساعدني في طلب رقم …), or one from a getMyOrders result"),
});

// ─── review inputs ────────────────────────────────────────────────────────────

// a review's comment as the client wrote it (prepareReview checks it is in their own messages)
export const REVIEW_COMMENT_MIN = 3;
export const REVIEW_COMMENT_MAX = 500;

// every field is optional: the tool checks the order first, then says what is still missing. the
// order is only a pick among the client's own (lib/ai-agent/reviews.ts)
export const prepareReviewInput = z.object({
  oid: z
    .number()
    .int()
    .positive()
    .max(2_000_000_000)
    .optional()
    .describe("the order to review, from a getMyOrders, getMyOrder or prepareReview result, or typed by the client; leave it out to find their reviewable sessions"),
  session: z
    .number()
    .int()
    .positive()
    .max(100)
    .optional()
    .describe("a package's session to review, from prepareReview's sessions; leave it out for a single session"),
  rate: z.number().int().min(1).max(5).optional().describe("the stars the client gave, 1 to 5, only as they said it"),
  comment: z
    .string()
    .max(REVIEW_COMMENT_MAX)
    .optional()
    .describe("the client's comment copied exactly as they wrote it in this chat: never written, shortened, corrected or translated by you"),
});

// ─── booking inputs ───────────────────────────────────────────────────────────

// the methods the agent can offer (the website's Pay: card through moyasar, or tabby)
export const AGENT_PAYMENT_METHODS = ["visaMoyasar", "tabby"] as const;
export type AgentPaymentMethod = (typeof AGENT_PAYMENT_METHODS)[number];

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const cidNumber = z.number().int().positive();

export const getAvailableTimesInput = z.object({
  cid: cidNumber.describe("the consultant's cid from a searchConsultants or getConsultant result"),
  date: dateString.describe("the day, yyyy-MM-dd (Riyadh), within the next 7 days"),
  time: timeString
    .optional()
    .describe("HH:mm (24h), only when the client asked for a specific time on that day"),
});

export const getConsultantPackagesInput = z.object({
  cid: cidNumber.describe("the consultant's cid from a searchConsultants or getConsultant result"),
});

// a package's id as the database keeps it (a cuid)
const packageId = z.string().min(1).max(40).regex(/^[a-z0-9]+$/i);

export const prepareBookingInput = z.object({
  cid: cidNumber,
  date: dateString.describe("yyyy-MM-dd, copied from a getAvailableTimes result"),
  time: timeString.describe("HH:mm, copied from a getAvailableTimes result"),
  // optional for a package only (its sessions are always 45 minutes, set on the server)
  duration: z
    .number()
    .int()
    .positive()
    .max(240)
    .optional()
    .describe("minutes, one of the durations getAvailableTimes returned; leave it out for a package"),
  packageId: packageId
    .optional()
    .describe("only for a package booking: the packageId the client chose, copied from a getConsultantPackages result"),
  paymentMethod: z.enum(AGENT_PAYMENT_METHODS).describe("one of the methods getAvailableTimes returned"),
  coupon: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .optional()
    .describe("only when the client gave a coupon code; never with a packageId (coupons don't apply to packages)"),
});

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
  // who the consultant serves (Consultant.preference): the card's badge when it isn't BOTH
  audience: z.nativeEnum(GenderPreference),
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
  // the next free time is today (riyadh): the only consultants the agent may call free today (cards
  // saved before it have none)
  hasSlotToday: z.boolean().optional(),
  profileUrl: z.string().regex(/^\/consultants\/\d+$/),
  // the card's why line, built by code from the matched specialty and the next free time (a search's
  // cards; cards saved before it have none)
  reason: z.string().max(200).nullable().optional(),
});

export const searchConsultantsOutput = z.object({
  // the best first: the page shows VISIBLE_CONSULTANT_CARDS, the rest behind «اقتراحات أكثر»
  consultants: z.array(agentConsultant).max(MAX_CONSULTANT_CARDS),
  // no_match: no listable consultant fits; no_slot_in_window: none free in the asked days/hours;
  // over_budget: none within the budget; search_limit: this request already searched enough;
  // name_close: no consultant has the asked name, these share a word of it; name_not_found: none;
  // no_more: every one who fits was already shown in this conversation; not_soon: none is free
  // within SOON_HOURS, these are the soonest; ask_topic: no topic yet (the Flow's first question)
  note: z
    .enum([
      "ask_topic",
      "no_match",
      "no_slot_in_window",
      "over_budget",
      "search_limit",
      "name_close",
      "name_not_found",
      "no_more",
      "not_soon",
    ])
    .nullable(),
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
  // every coupon that matches, not just the ones shown; hasMore: some aren't shown (the card links
  // to /coupons). the defaults read a part saved before they existed
  total: z.number().int().min(0).nullable().default(null),
  hasMore: z.boolean().default(false),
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

// the card shows its kind's fixed line (constants/ai-agent/safety.ts) above the numbers
export const showSafetyOutput = z.object({
  kind: z.enum(SAFETY_KINDS),
  numbers: z
    .array(z.object({ label: z.string().max(120), number: z.string().regex(/^\d{3,5}$/) }))
    .max(5),
});

// the sign-in card: the login and register pages, each coming back to the agent. "limit" is the
// guest's daily limit reply (lib/ai-agent/limit-response.ts), never the tool's input
export const showSignInOutput = z.object({
  reason: z.enum(["booking", "orders", "limit"]),
  loginUrl: z.literal(AGENT_LOGIN_URL),
  registerUrl: z.literal(AGENT_REGISTER_URL),
});

// ─── booking outputs ──────────────────────────────────────────────────────────

const timeOption = z.object({ time: timeString, label: z.string().max(40) });

export const getAvailableTimesOutput = z.object({
  consultant: z.object({ cid: cidNumber, name: z.string().max(120) }).nullable(),
  date: dateString,
  dayLabel: z.string().max(60),
  // the free times of the day by day part (the website's date step groups)
  periods: z.object({
    late: z.array(timeOption).max(48),
    day: z.array(timeOption).max(48),
    noon: z.array(timeOption).max(48),
    night: z.array(timeOption).max(48),
  }),
  // the time the client asked for, and whether it's free
  requested: z.object({ time: timeString, free: z.boolean() }).nullable(),
  // the nearest free slots with the same consultant, when the asked time or day has none
  alternatives: z.array(slot).max(MAX_SLOT_ALTERNATIVES),
  durations: z.array(z.number().int().positive()).max(6),
  methods: z.array(z.enum(AGENT_PAYMENT_METHODS)).max(AGENT_PAYMENT_METHODS.length),
  // not_found: not a bookable consultant; outside_window: the day isn't in the next 7 days;
  // no_times: nothing free that day
  note: z.enum(["not_found", "outside_window", "no_times"]).nullable(),
  // the asked day is today: whether it still has a free time (left out for another day)
  hasSlotToday: z.boolean().optional(),
  // the length and method the signed-in client already wrote in this chat (givenChoices)
  given: z
    .object({
      minutes: z.number().int().positive().nullable(),
      method: z.enum(AGENT_PAYMENT_METHODS).nullable(),
    })
    .nullable()
    .optional(),
});

// one package card: the server's prices (sar), never the model's
export const agentPackage = z.object({
  packageId,
  sessions: z.number().int().positive().max(20),
  minutes: z.number().int().positive(),
  // what is charged, tax included (the quote's total), and that total per session
  total: z.number().min(0),
  perSession: z.number().min(0),
  // against the same number of single 45-minute sessions at today's price (the website's rule,
  // utils/packages.ts: before tax); null when there's no saving
  saving: z.object({ percent: z.number().int().min(1).max(100), amount: z.number().min(0) }).nullable(),
});

export const getConsultantPackagesOutput = z.object({
  consultant: z.object({ cid: cidNumber, name: z.string().max(120) }).nullable(),
  packages: z.array(agentPackage).max(MAX_ACTIVE_PACKAGES),
  // not_found: not a bookable consultant; no_packages: no active package to sell
  note: z.enum(["not_found", "no_packages"]).nullable(),
});

// the booking summary card's data: the server's price (tax included), never the model's
export const agentBookingDraft = z.object({
  // the card's confirm; a saved chat never keeps it (a reopened summary asks the agent again)
  draftId: z.string().min(1).max(40).optional(),
  consultant: z.object({ cid: cidNumber, name: z.string().max(120) }),
  date: dateString,
  time: timeString,
  dateLabel: z.string().max(60),
  duration: z.number().int().positive(),
  // a package booking: its sessions (the date and time are the first session's); a chat saved
  // before packages has none
  package: z.object({ sessions: z.number().int().positive().max(20) }).nullable().optional(),
  method: z.enum(AGENT_PAYMENT_METHODS),
  prices: z.object({
    // sar with tax: before the coupon, the coupon's part, and what is charged
    price: z.number().min(0),
    discount: z.number().min(0),
    total: z.number().min(0),
    couponPercent: z.number().min(0).max(100).nullable(),
    campaign: z.string().max(120).nullable(),
  }),
  // what the card asks for: nothing, or the name only (the account's name doesn't fit the
  // booking's). the phone is always the account's: only a signed-in client books
  contact: z.enum(["none", "name"]),
  expiresInMinutes: z.number().int().positive(),
});

export const PREPARE_BOOKING_REASONS = [
  "call_limit",
  "not_found",
  "outside_window",
  "slot_taken",
  "duration",
  // the package is missing, switched off, or not this consultant's
  "package",
  "method",
  "coupon",
  "blocked",
  "limit",
  // the draft limit's counter couldn't answer: the honest busy line, not the limit's
  "limiter_unavailable",
  "unavailable",
  // not a signed-in client (the tool belongs to the client mode only)
  "sign_in",
  // the account's phone doesn't fit the booking (the card can't ask for it): customer service
  "phone",
] as const;

export const prepareBookingOutput = z.object({
  draft: agentBookingDraft.nullable(),
  reason: z.enum(PREPARE_BOOKING_REASONS).nullable(),
  message: z.string().max(200).nullable(),
  alternatives: z.array(slot).max(MAX_SLOT_ALTERNATIVES),
});

// ─── order outputs ────────────────────────────────────────────────────────────

// a session's state at riyadh now (lib/ai-agent/orders.ts): upcoming, now (5 min before to 35
// after its start), completed (passed, and marked done or attended by everyone), missed (passed
// otherwise: customer service)
export const ORDER_STATUSES = ["upcoming", "now", "completed", "missed"] as const;

// what an order's card offers, each through the link checker (/shwerni-ai-agent/go/…), which
// checks again before it redirects: join the session, review the consultant, his page, book the
// next session of a package or program. never a link that changes the order
export const ORDER_ACTIONS = ["join", "review", "consultant", "nextSession"] as const;
export type AgentOrderAction = (typeof ORDER_ACTIONS)[number];

// one order, as its card shows it: never a link, a token, a phone or a price
export const agentOrderBrief = z.object({
  oid: z.number().int().positive(),
  consultantName: z.string().max(120),
  // the session the brief is about: the next one (upcoming or now), else the latest
  session: z.number().int().positive(),
  dateLabel: z.string().max(60),
  timeLabel: z.string().max(40),
  duration: z.number().int().min(0).max(600),
  status: z.enum(ORDER_STATUSES),
  // a package or a program (several sessions)
  isPackage: z.boolean(),
  // a package's sessions not held yet (the booked upcoming ones included)
  sessionsLeft: z.number().int().min(0).max(100).optional(),
});

export const getMyOrdersOutput = z.object({
  orders: z.array(agentOrderBrief).max(MAX_ORDER_CARDS),
  // limit: the daily order lookups are used up (the support card shows)
  note: z.enum(["limit"]).nullable(),
});

export const getMyOrderOutput = z.discriminatedUnion("found", [
  z.object({
    found: z.literal(true),
    order: agentOrderBrief.extend({
      sessionCount: z.number().int().positive().max(100),
      gift: z.boolean(),
      refunded: z.boolean(),
    }),
    actions: z.array(z.enum(ORDER_ACTIONS)).max(ORDER_ACTIONS.length),
  }),
  // not_found: not one of the client's orders, or no such order (the same answer); limit: the
  // daily order lookups are used up
  z.object({ found: z.literal(false), reason: z.enum(["not_found", "limit"]) }),
]);

// ─── review outputs ───────────────────────────────────────────────────────────

// the sessions a pick lists at most
export const MAX_REVIEW_SESSIONS = 5;

// why no review card: the order checks first (not_found: not theirs or no such order; not_paid;
// not_completed: the session isn't completed yet; too_late: past REVIEW_WINDOW_DAYS; not_allowed: a
// center consultant or a gift they only paid for; duplicate: this session is already reviewed;
// none: nothing to review now), then what is missing (pick_session, need_rate, need_comment),
// comment: the comment isn't in their own messages; limit: the daily order lookups are used up
export const REVIEW_REASONS = [
  "not_found",
  "not_paid",
  "not_completed",
  "too_late",
  "not_allowed",
  "duplicate",
  "none",
  "pick_session",
  "need_rate",
  "need_comment",
  "comment",
  "limit",
] as const;
export type ReviewReason = (typeof REVIEW_REASONS)[number];

// one completed session the client can review
export const reviewSession = z.object({
  oid: z.number().int().positive(),
  session: z.number().int().positive().max(100),
  consultant: z.string().max(120),
  dateLabel: z.string().max(60),
});

// the review card: what will be sent, as the client wrote it; the name shown with the review
export const agentReviewDraft = reviewSession.extend({
  rate: z.number().int().min(1).max(5),
  comment: z.string().min(REVIEW_COMMENT_MIN).max(REVIEW_COMMENT_MAX),
  name: z.string().min(1).max(12),
});

export const prepareReviewOutput = z.object({
  review: agentReviewDraft.nullable(),
  reason: z.enum(REVIEW_REASONS).nullable(),
  // the sessions to pick from (pick_session), or the one being reviewed (need_rate, need_comment)
  sessions: z.array(reviewSession).max(MAX_REVIEW_SESSIONS),
});

// the review card's تأكيد (or the client's typed «تأكيد»): the order, its session, the stars and
// the comment; everything about the order is checked again on the server
export const confirmReviewInput = z.object({
  oid: z.number().int().positive().max(2_000_000_000),
  session: z.number().int().positive().max(100),
  rate: z.number().int().min(1).max(5),
  comment: z.string().trim().min(REVIEW_COMMENT_MIN).max(REVIEW_COMMENT_MAX),
});

export const REVIEW_CONFIRM_REASONS = [
  "invalid_input",
  "sign_in",
  "not_found",
  "not_paid",
  "not_completed",
  "too_late",
  "not_allowed",
  "duplicate",
  "limit",
  "limiter_unavailable",
  "rate_limited",
  "server_error",
] as const;
export type ReviewConfirmReason = (typeof REVIEW_CONFIRM_REASONS)[number];

export type ConfirmReviewResult = { ok: true } | { ok: false; reason: ReviewConfirmReason; message: string };

// a typed confirm's result in its fixed reply (a data part): the review card of that session
// shows it too. key: "oid:session"
export type ReviewResultNote = { key: string; result: ConfirmReviewResult };

/**
 * a review card's key: one session of one order
 * @param review the order and the session
 */
export const reviewKey = (review: { oid: number; session: number }) => `${review.oid}:${review.session}`;

// ─── consultant inputs ────────────────────────────────────────────────────────

// every consultant tool reads the session consultant's own data only: no input names a consultant

const consultantDate = dateString.describe(
  "the day (yyyy-MM-dd, riyadh), from today up to 30 days ahead; today and the weekdays come from the prompt's Now line",
);

export const getDayTimingsInput = z.object({ date: consultantDate });

export const getDayOrdersInput = z.object({ date: consultantDate });

// the consultant's summaries: today (his sessions today and this month's dues), performance (this
// month against last month)
export const CONSULTANT_SUMMARY_KINDS = ["today", "performance"] as const;
export const getConsultantSummaryInput = z.object({
  kind: z
    .enum(CONSULTANT_SUMMARY_KINDS)
    .describe("today: ملخص اليوم (today's sessions and this month's dues); performance: كيف أدائي (this month against last month)"),
});

// the number is only a pick among the session consultant's own paid orders
export const getOrderLinksInput = z.object({
  oid: z
    .number()
    .int()
    .positive()
    .max(2_000_000_000)
    .describe("the order number the consultant typed, or one from a getDayOrders result"),
});

export const getDashboardLinksInput = z.object({
  keys: z
    .array(z.enum(DASHBOARD_LINK_KEYS))
    .min(1)
    .max(4)
    .optional()
    .describe("the dashboard pages to link; omit for the main ones"),
});

export const consultantHelpInput = z.object({
  topic: z.enum(CONSULTANT_HELP_TOPICS).describe("what the consultant asks how to do"),
});

// ─── consultant outputs ───────────────────────────────────────────────────────

// a weekly time's state that day (constants/ai-agent/consultant.ts SLOT_STATE_LABELS)
export const SLOT_STATES = ["free", "booked", "held", "passed"] as const;

// the reads' failures: out_of_range (not today to 30 days ahead), limit (the daily reads are used
// up: the support card shows)
const consultantReadNote = z.enum(["out_of_range", "limit"]).nullable();

export const getDayTimingsOutput = z.object({
  date: dateString,
  dayLabel: z.string().max(60),
  weekday: z.nativeEnum(Weekday).nullable(),
  slots: z
    .array(
      z.object({
        time: timeString,
        label: z.string().max(40),
        state: z.enum(SLOT_STATES),
        // a session running now at this time
        current: z.boolean(),
      }),
    )
    .max(MAX_DAY_SLOTS + MAX_DAY_ORDERS),
  // the date has its own times (they replace its weekday's weekly times that day)
  ownTimes: z.boolean().optional(),
  note: consultantReadNote,
});

// a session's buttons for the consultant, each through the link checker (/shwerni-ai-agent/go/…),
// which checks his login and the order again: the meeting page (no token: his login) and the chat
export const CONSULTANT_ACTIONS = ["cjoin", "cchat"] as const;
export type AgentConsultantAction = (typeof CONSULTANT_ACTIONS)[number];

// one of the consultant's sessions: the client's first name only, never a phone, a link or a token
export const agentConsultantSession = z.object({
  oid: z.number().int().positive(),
  session: z.number().int().positive(),
  sessionCount: z.number().int().positive().max(100),
  dateLabel: z.string().max(60),
  time: timeString,
  timeLabel: z.string().max(40),
  duration: z.number().int().min(0).max(600),
  clientFirstName: z.string().max(40),
  status: z.enum(ORDER_STATUSES),
  actions: z.array(z.enum(CONSULTANT_ACTIONS)).max(CONSULTANT_ACTIONS.length),
});

export const getDayOrdersOutput = z.object({
  date: dateString,
  dayLabel: z.string().max(60),
  orders: z.array(agentConsultantSession).max(MAX_DAY_ORDERS),
  note: consultantReadNote,
});

// counts are whole numbers; money is the dues page's share (sar, 2 decimals)
const count = z.number().int().min(0).max(1_000_000);

// one month's numbers (data/ai-agent/consultant-summary.ts)
export const consultantMonthStats = z.object({
  label: z.string().max(40),
  paidBookings: count,
  completedSessions: count,
  reviews: count,
  averageRating: z.number().min(0).max(5).nullable(),
});

export const getConsultantSummaryOutput = z.object({
  kind: z.enum(CONSULTANT_SUMMARY_KINDS),
  today: z
    .object({
      dayLabel: z.string().max(60),
      sessions: count,
      completed: count,
      upcoming: count,
      missed: count,
      // the next session today that hasn't ended (its time and the client's first name)
      next: z.object({ timeLabel: z.string().max(40), clientFirstName: z.string().max(40) }).nullable(),
      dues: z.object({ monthLabel: z.string().max(40), orders: count, share: z.number().min(0).max(100_000_000) }),
    })
    .nullable(),
  performance: z.object({ current: consultantMonthStats, previous: consultantMonthStats }).nullable(),
  note: z.enum(["limit"]).nullable(),
});

export const getOrderLinksOutput = z.discriminatedUnion("found", [
  z.object({
    found: z.literal(true),
    oid: z.number().int().positive(),
    clientFirstName: z.string().max(40),
    sessions: z.array(agentConsultantSession).max(100),
  }),
  // not_found: not one of his paid orders, or no such order (the same answer)
  z.object({ found: z.literal(false), reason: z.enum(["not_found", "limit"]) }),
]);

export const getDashboardLinksOutput = z.object({
  links: z
    .array(z.object({ key: z.enum(DASHBOARD_LINK_KEYS), label: z.string().max(60), url: z.string().regex(/^\/dashboard(\/[a-z]+)?$/) }))
    .max(DASHBOARD_LINK_KEYS.length),
});

export const consultantHelpOutput = z.object({
  topic: z.enum(CONSULTANT_HELP_TOPICS),
  title: z.string().max(80),
  steps: z.array(z.string().max(300)).max(6),
  link: getDashboardLinksOutput.shape.links.element.nullable(),
});

// ─── the consultant's changes ─────────────────────────────────────────────────

// a write tool never writes: it saves a pending change (checked on the server) and shows its card;
// only the card's "تأكيد" applies it (/shwerni-ai-agent/change). no input names a consultant

export const proposeWeekdayTimingsInput = z.object({
  weekday: z.nativeEnum(Weekday).optional().describe("the weekday whose weekly times change (every week)"),
  add: z.array(timeString).max(48).optional().describe("times to add, HH:mm on the half hour (24h)"),
  remove: z.array(timeString).max(48).optional().describe("times to remove, HH:mm (24h)"),
});

export const proposeDateTimingsInput = z.object({
  date: dateString.describe("the one date whose times change (yyyy-MM-dd), today up to 30 days ahead"),
  add: z.array(timeString).max(48).optional().describe("times to add on that date, HH:mm on the half hour (24h)"),
  remove: z.array(timeString).max(48).optional().describe("times to remove on that date, HH:mm (24h)"),
  closeDay: z.boolean().optional().describe("true to remove every time of that date (no times that day)"),
  reset: z.boolean().optional().describe("true to bring the date back to its weekday's weekly times"),
});

export const proposeCouponInput = z.object({
  action: z.enum(["create", "delete"]),
  code: z.string().trim().min(1).max(20).describe("the code: 6 letters or digits for a new coupon; the coupon to delete"),
  discount: z.number().optional().describe("create: the percent, 1 to 50"),
  uses: z
    .number()
    .int()
    .min(0)
    .max(100000)
    .optional()
    .describe("create: how many times each client can use it; 0 = unlimited"),
  startsAt: dateString.optional().describe("create: yyyy-MM-dd; omit for today"),
  endsAt: dateString.nullable().optional().describe("create: yyyy-MM-dd after the start; null for no end date"),
  isPublic: z.boolean().optional().describe("create: true for every client (عام), false for private (خاص)"),
});

export const proposePricesInput = z.object({
  prices: z
    .array(z.object({ minutes: z.number().int().positive().max(240), price: z.number().positive().max(100000) }))
    .max(6)
    .optional()
    .describe("session prices to change, by length in minutes (SAR before tax)"),
  packages: z
    .array(
      z.object({
        count: z.number().int().positive().max(100).describe("sessions: 3, 4, 5, 6, 8 or 10"),
        cost: z.number().int().positive().max(1_000_000).describe("the package's price (SAR before tax)"),
        isActive: z.boolean(),
      }),
    )
    .max(6)
    .optional()
    .describe("packages to add or change"),
});

export const proposeDiscountMembershipInput = z.object({
  did: z
    .number()
    .int()
    .positive()
    .max(2_000_000_000)
    .optional()
    .describe("the campaign's did from this tool's own list; omit to list the platform's campaigns"),
  join: z.boolean().optional().describe("true to join, false to leave (with did)"),
});

export const CHANGE_KINDS = [
  "WEEKDAY_TIMINGS",
  "DATE_TIMINGS",
  "COUPON_CREATE",
  "COUPON_DELETE",
  "PRICES",
  "DISCOUNT_MEMBERSHIP",
] as const;
export type AgentChangeKind = (typeof CHANGE_KINDS)[number];

// the change card: what changes (before → after, built on the server) and its warnings. never the
// payload: the confirm reads it from the database by the card's id
export const agentChange = z.object({
  // the card's confirm; a reopened chat's page never gets it (a reopened card can't be confirmed;
  // the saved history keeps it for the server's own reads, conversation.ts forReopen)
  changeId: z.string().min(1).max(40).optional(),
  kind: z.enum(CHANGE_KINDS),
  title: z.string().max(80),
  subtitle: z.string().max(80).nullable(),
  lines: z
    .array(z.object({ label: z.string().max(60), before: z.string().max(1000).nullable(), after: z.string().max(1000).nullable() }))
    .max(16),
  warnings: z.array(z.string().max(200)).max(8),
  expiresInMinutes: z.number().int().positive(),
});

// why no card: invalid (the request breaks a rule; message says which), not_found (not one of
// his), not_approved (an account not approved yet), limit (the daily changes are used up),
// limiter_unavailable (the daily changes couldn't be counted: the honest busy line), call_limit
// (this message proposed enough), unchanged (nothing would change), pick (the discount tool's
// list), ended (a campaign that has ended), taken (the coupon code exists)
export const CHANGE_NOTES = [
  "invalid",
  "not_found",
  "not_approved",
  "limit",
  "limiter_unavailable",
  "call_limit",
  "unchanged",
  "pick",
  "ended",
  "taken",
] as const;

// what became of a card's pending change, for the model's history (set by the server from the
// database before each consultant turn; never the page's): applied, cancelled, failed (a confirm
// that stopped), expired (never confirmed), pending (still waiting for its تأكيد)
export const CHANGE_STATES = ["applied", "cancelled", "failed", "expired", "pending"] as const;

// the write tools whose cards carry a pending change
export const CHANGE_TOOLS = [
  "proposeWeekdayTimings",
  "proposeDateTimings",
  "proposeCoupon",
  "proposePrices",
  "proposeDiscountMembership",
] as const;
export type ChangeStateNote = (typeof CHANGE_STATES)[number];

export const proposeChangeOutput = z.object({
  change: agentChange.nullable(),
  result: z.enum(CHANGE_STATES).nullable().optional(),
  note: z.enum(CHANGE_NOTES).nullable(),
  // the server's own rule message (a price minimum, a coupon rule), for the model's one line
  message: z.string().max(200).nullable(),
  // the discount tool without a campaign: the platform's campaigns to pick from
  options: z
    .array(z.object({ did: z.number().int().positive(), name: z.string().max(120), joined: z.boolean(), endsAt: dateString }))
    .max(10),
});

// ─── the confirm endpoint ─────────────────────────────────────────────────────

// the summary card's confirm: the draft and, when the card asked for it, the name (never a price
// or a phone: the phone is the account's)
export const confirmBookingInput = z.object({
  draftId: z.string().min(1).max(40).regex(/^[a-z0-9]+$/i),
  name: z.string().max(60).optional(),
  acceptTerms: z.boolean(),
});

export const CONFIRM_REASONS = [
  "invalid_input",
  "sign_in",
  "name",
  "phone",
  "terms",
  "expired",
  "slot_taken",
  "price_changed",
  "unavailable",
  "coupon",
  "blocked",
  "method",
  "gateway",
  "limit",
  "limiter_unavailable",
  "rate_limited",
  "server_error",
] as const;
export type ConfirmReason = (typeof CONFIRM_REASONS)[number];

export type ConfirmBookingResult =
  | { ok: true; url: string; method: AgentPaymentMethod; total: number; holdMinutes: number }
  | { ok: false; reason: ConfirmReason; message: string; alternatives: z.infer<typeof slot>[] };

// the change card's confirm or cancel: the pending change's id only (everything else is read on
// the server); no action is a confirm
export const confirmChangeInput = z.object({
  changeId: z.string().min(1).max(40).regex(/^[a-z0-9]+$/i),
  action: z.enum(["confirm", "cancel"]).optional(),
});

export const CHANGE_REASONS = [
  "invalid_input",
  "not_found",
  "not_approved",
  "changed",
  "limit",
  "limiter_unavailable",
  "failed",
  "rate_limited",
  "server_error",
] as const;
export type ChangeReason = (typeof CHANGE_REASONS)[number];

// applied: the new state's lines (the card's result); cancelled: nothing changed
export type ConfirmChangeResult =
  | { ok: true; now: string[]; cancelled?: true }
  | { ok: false; reason: ChangeReason; message: string };

// a typed confirm's or cancel's result in its fixed reply (a data part): the card of that change
// shows it too
export type ChangeResultNote = { changeId: string; result: ConfirmChangeResult };

// each tool's schemas, by name (the history sanitizer checks old tool parts with them)
export const AGENT_TOOL_SCHEMAS = {
  searchConsultants: { input: searchConsultantsInput, output: searchConsultantsOutput },
  getConsultant: { input: getConsultantInput, output: getConsultantOutput },
  searchArticles: { input: searchArticlesInput, output: searchArticlesOutput },
  getActiveOffers: { input: getActiveOffersInput, output: getActiveOffersOutput },
  getServices: { input: getServicesInput, output: getServicesOutput },
  getSupport: { input: getSupportInput, output: getSupportOutput },
  showSafety: { input: showSafetyInput, output: showSafetyOutput },
  getAvailableTimes: { input: getAvailableTimesInput, output: getAvailableTimesOutput },
  getConsultantPackages: { input: getConsultantPackagesInput, output: getConsultantPackagesOutput },
  prepareBooking: { input: prepareBookingInput, output: prepareBookingOutput },
  showSignIn: { input: showSignInInput, output: showSignInOutput },
  getMyOrders: { input: getMyOrdersInput, output: getMyOrdersOutput },
  getMyOrder: { input: getMyOrderInput, output: getMyOrderOutput },
  prepareReview: { input: prepareReviewInput, output: prepareReviewOutput },
  getDayTimings: { input: getDayTimingsInput, output: getDayTimingsOutput },
  getDayOrders: { input: getDayOrdersInput, output: getDayOrdersOutput },
  getOrderLinks: { input: getOrderLinksInput, output: getOrderLinksOutput },
  getConsultantSummary: { input: getConsultantSummaryInput, output: getConsultantSummaryOutput },
  getDashboardLinks: { input: getDashboardLinksInput, output: getDashboardLinksOutput },
  consultantHelp: { input: consultantHelpInput, output: consultantHelpOutput },
  proposeWeekdayTimings: { input: proposeWeekdayTimingsInput, output: proposeChangeOutput },
  proposeDateTimings: { input: proposeDateTimingsInput, output: proposeChangeOutput },
  proposeCoupon: { input: proposeCouponInput, output: proposeChangeOutput },
  proposePrices: { input: proposePricesInput, output: proposeChangeOutput },
  proposeDiscountMembership: { input: proposeDiscountMembershipInput, output: proposeChangeOutput },
} satisfies Record<AgentToolName, { input: z.ZodTypeAny; output: z.ZodTypeAny }>;
