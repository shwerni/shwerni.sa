// shwerni ai agent: the model and every limit of one request. client-safe (the composer and the
// transport read the length and history caps); the server enforces the same values again

// types
import type { RateLimitConfig } from "@/lib/rate-limit";

// the openai model behind the agent (the same model as the current AiBot)
export const AI_AGENT_MODEL = "gpt-4.1-mini";

// the safety pre-check (lib/ai-agent/safety-check.ts): a small model judges the latest client
// message (the 2 before it are context only) while the agent runs; nothing is sent until it
// answers. an abuse card already shown in the conversation isn't sent again: the agent answers
// (lib/ai-agent/chat-state.ts repeatedSafety). past the
// timeout, or on any failure, it runs once more; when that fails too the crisis phrase list
// decides (lib/ai-agent/safety-fallback.ts), then the agent's output goes out as usual (its
// showSafety tool is the last fallback)
export const AI_AGENT_SAFETY_MODEL = "gpt-4.1-mini";
export const SAFETY_CHECK_TIMEOUT_MS = 6000;
// earlier client messages the pre-check reads with the latest one
export const SAFETY_CHECK_CONTEXT_MESSAGES = 2;

// openai list prices in usd per million tokens (developers.openai.com/api/docs/pricing, standard
// tier, 2026-12-28): the usage log's cost estimate, the budget caps and the eval's report
export const AI_AGENT_MODEL_PRICES: Record<string, { input: number; cached: number; output: number }> = {
  "gpt-4.1-mini": { input: 0.4, cached: 0.1, output: 1.6 },
  "gpt-4.1": { input: 2, cached: 0.5, output: 8 },
};
// the riyal's peg to the dollar
export const USD_TO_SAR = 3.75;

// the agent's whole run (every step and tool) gives up after this long: the fixed reply instead
export const AI_AGENT_TIMEOUT_MS = 30_000;

// the day's budget for the agent's openai spend (the agent and its safety check), from the usage
// log since riyadh midnight. the cap is the Setting ai_agent/daily_budget_sar (the admin dashboard
// edits it), this default when it's missing; read again after AI_AGENT_BUDGET_CACHE_MS. at or over
// it the model doesn't run
export const AI_AGENT_BUDGET_SETTING = { category: "ai_agent", subKey: "daily_budget_sar" } as const;
export const AI_AGENT_DAILY_BUDGET_SAR = 20;
export const AI_AGENT_BUDGET_CACHE_MS = 60_000;

// the guests' share of the day's budget, in riyals (all guests together, the usage log's GUEST
// rows): the Setting ai_agent/daily_budget_guest_sar, this default when it's missing. at or over
// it a guest gets the limit's reply (the sign-in card); signed-in accounts go on to the full budget
export const AI_AGENT_GUEST_BUDGET_SETTING = { category: "ai_agent", subKey: "daily_budget_guest_sar" } as const;
export const AI_AGENT_DAILY_BUDGET_GUEST_SAR = 8;

// the telegram alerts (lib/ai-agent/alerts.ts), each at most once per riyadh day: the day's spend
// past this share of the budget before this riyadh hour, the budget reached, and more than
// AI_AGENT_BOT_ALERT bot verdicts in an hour
export const AI_AGENT_SPEND_ALERT_SHARE = 0.5;
export const AI_AGENT_SPEND_ALERT_BEFORE_HOUR = 12;
export const AI_AGENT_BOT_ALERT: RateLimitConfig = { limit: 50, window: "1 h" };

// one account's, guest cookie's or ip's share of the day's spend, in riyals: over it, the daily
// limit's reply (a signed-in account per user; a guest per guest cookie and per ip, like the
// message caps)
export const AI_AGENT_USER_COST_SAR_DAY = 1;

// sampling and output size of every step
export const AI_AGENT_TEMPERATURE = 0.3;
export const MAX_OUTPUT_TOKENS = 600;

// model steps per request (each tool round is one step). the last allowed step runs with tools
// off, so the request always ends with text
export const MAX_TOOL_STEPS = 5;

// searchConsultants runs at most this many times per request; a further call returns a note
export const MAX_SEARCH_CONSULTANTS_CALLS = 2;

// one client message, in characters (the composer stops here; the server refuses longer)
export const MAX_MESSAGE_CHARS = 1000;

// the conversation kept in the tab's sessionStorage while a guest signs in (agent-session.tsx)
export const MAX_HISTORY_MESSAGES = 12;

// the model reads the whole current conversation: every client message and every reply (the fixed
// ones too), with the tool results as each tool's model view (toModelOutput). the history is read
// and sent up to AI_AGENT_HISTORY_MAX_MESSAGES messages, and what the model reads is capped at
// AI_AGENT_HISTORY_TOKENS (estimated, lib/ai-agent/history.ts): over it the oldest tool results are
// made smaller first, then left out; the client's words go only when they alone are over it
export const AI_AGENT_HISTORY_MAX_MESSAGES = 200;
export const AI_AGENT_HISTORY_TOKENS = 8000;

// requests per ip (the chat endpoint's burst limit, lib/rate-limit.ts)
export const AI_AGENT_BURST: RateLimitConfig = { limit: 20, window: "1 m" };

// link checker requests per ip (/shwerni-ai-agent/go/…, its burst limit)
export const AI_AGENT_GO_BURST: RateLimitConfig = { limit: 20, window: "1 m" };

// client messages per day: a guest per guest cookie, and per ip (a cleared cookie doesn't reset
// it; higher, since many phones share a carrier's ip); a signed-in account (a client or a
// consultant) per user. over a cap the reply is the customer service card (a guest's also the
// sign-in card) and the model doesn't run
export const AI_AGENT_GUEST_MESSAGES_DAY: RateLimitConfig = { limit: 20, window: "1 d" };
export const AI_AGENT_GUEST_IP_MESSAGES_DAY: RateLimitConfig = { limit: 50, window: "1 d" };
export const AI_AGENT_USER_MESSAGES_DAY: RateLimitConfig = { limit: 40, window: "1 d" };

// the conversation kept in the tab's sessionStorage while a guest signs in (the sign-in card), so
// the agent comes back where it was. read once and cleared on the page's next load; an older one
// is ignored
export const AI_AGENT_RESTORE_KEY = "shwerni-ai-agent:restore";
export const AI_AGENT_RESTORE_MINUTES = 30;

// the website chat window's "احجز مع المساعد": the client's last message, kept in the tab's
// sessionStorage and sent once as the agent page's opening message (then cleared); an older one
// is ignored
export const AI_AGENT_OPENING_KEY = "shwerni-ai-agent:opening";
export const AI_AGENT_OPENING_MINUTES = 10;

// the preview gate: the cookie set by /shwerni-ai-agent/unlock and its lifetime
export const PREVIEW_COOKIE = "shwerni_ai_agent_preview";
export const PREVIEW_COOKIE_DAYS = 30;
// a shorter AI_AGENT_PREVIEW_KEY counts as unset (the page stays hidden)
export const PREVIEW_KEY_MIN_LENGTH = 16;

// cards per reply. a search returns up to MAX_CONSULTANT_CARDS: the first VISIBLE_CONSULTANT_CARDS
// show, the rest behind the «اقتراحات أكثر» chip
export const MAX_CONSULTANT_CARDS = 6;
export const VISIBLE_CONSULTANT_CARDS = 3;
export const MAX_ARTICLE_CARDS = 4;
export const MAX_OFFER_COUPONS = 5;

// searchArticles: keywords taken from the client's query
export const MAX_ARTICLE_KEYWORDS = 3;

// searchConsultants: consultants read before ranking (every listable one of the category), how many
// of the best by specialty and rating get their next free time read, and how many of the best then
// get priced (more when the client gave a budget, so a cheaper consultant further down still makes
// it). pricing runs PRICING_BATCH consultants at a time
export const CANDIDATE_POOL = 400;
export const SLOT_POOL = 80;
export const PRICED_POOL = 10;
export const BUDGET_PRICED_POOL = 24;
export const PRICING_BATCH = 8;

// searchConsultants ranking weights (sum 1). the specialty clearly outweighs the rest: a full match
// against none is 0.55, more than the best availability and rating together (0.35)
export const RANKING_WEIGHTS = {
  specialty: 0.55,
  availability: 0.2,
  rating: 0.15,
  price: 0.1,
} as const;

// the topic match (lib/ai-agent/topics.ts): a topic's first specialty counts 1, each next one
// TOPIC_RANK_STEP less, never under TOPIC_RANK_FLOOR; only the title naming the topic counts
// TITLE_TOPIC_SCORE; a consultant with the first specialty of a topic the client excluded ("مش
// الانفصال") loses NEGATIVE_TOPIC_PENALTY of his specialty score
export const TOPIC_RANK_STEP = 0.1;
export const TOPIC_RANK_FLOOR = 0.7;
export const TITLE_TOPIC_SCORE = 0.5;
export const NEGATIVE_TOPIC_PENALTY = 0.3;

// variety: each search adds a random 0..SCORE_BAND to every score, so consultants this close swap
// places from one search to the next and farther ones never do
export const SCORE_BAND = 0.04;

// exposure balance: a consultant whose cards were shown more than EXPOSURE_FREE_SHOWS times in the
// saved chats of the last EXPOSURE_DAYS days loses up to EXPOSURE_PENALTY (the whole of it from
// EXPOSURE_FULL_SHOWS). SCORE_BAND + EXPOSURE_PENALTY (0.09) stays under a clearly better specialty
// (0.2 more: 0.11 weighted), so neither ever puts a weaker match first. the counts are read once
// per EXPOSURE_CACHE_MINUTES per server instance
export const EXPOSURE_DAYS = 3;
export const EXPOSURE_FREE_SHOWS = 5;
export const EXPOSURE_FULL_SHOWS = 30;
export const EXPOSURE_PENALTY = 0.05;
export const EXPOSURE_CACHE_MINUTES = 10;

// "now" (the model's soon): only consultants free within this many hours; none: the soonest anyway
export const SOON_HOURS = 3;

// rating weighted by reviews count: a consultant's rate counts as this many reviews of the
// average rate before his own reviews (few reviews pull toward the average)
export const RATING_PRIOR_REVIEWS = 5;

// ─── booking ──────────────────────────────────────────────────────────────────

// prepareBooking runs at most this many times per request; a further call returns a note
export const MAX_PREPARE_BOOKING_CALLS = 2;

// a booking draft's life: after it the summary card's confirm is refused (the agent prepares again)
export const AI_AGENT_DRAFT_MINUTES = 15;

// drafts per client (the account) per day, and per ip; payment links per phone per day. over a
// cap → the support card
export const AI_AGENT_DRAFTS_PER_CLIENT_DAY = 10;
export const AI_AGENT_DRAFTS_PER_IP_DAY = 30;
export const AI_AGENT_LINKS_PER_PHONE_DAY = 3;

// confirm requests per ip (the confirm endpoint's burst limit)
export const AI_AGENT_CONFIRM_BURST: RateLimitConfig = { limit: 10, window: "1 m" };

// free slots offered when the asked one is taken (same consultant, nearest first)
export const MAX_SLOT_ALTERNATIVES = 3;

// ─── orders ───────────────────────────────────────────────────────────────────

// order lookups per signed-in client per day: getMyOrders, getMyOrder and each link checker
// redirect (/shwerni-ai-agent/go/…) count. over it → the support card (the link checker: 429)
export const AI_AGENT_ORDER_LOOKUPS_DAY: RateLimitConfig = { limit: 20, window: "1 d" };

// the order cards getMyOrders shows, and the client's latest paid orders it reads to pick them
export const MAX_ORDER_CARDS = 3;
export const ORDER_CANDIDATES = 20;

// a completed session can be reviewed for this many days (acceptNewreview publishes a review only
// when the consultant had a paid order with that name in the last 10 days)
export const REVIEW_WINDOW_DAYS = 10;

// reviews sent from the agent per signed-in client per day (a money-style limit: refused when the
// counter can't answer)
export const AI_AGENT_REVIEWS_DAY: RateLimitConfig = { limit: 3, window: "1 d" };

// one send per session of an order in this window: a double tap, or the button and a typed «تأكيد»
// together, sends one review. after it the order's reviews answer duplicate; a failed send can be
// tried again once the window ends
export const AI_AGENT_REVIEW_LOCK: RateLimitConfig = { limit: 1, window: "2 m" };

// the review endpoint's burst limit per ip
export const AI_AGENT_REVIEW_BURST: RateLimitConfig = { limit: 10, window: "1 m" };

// ─── consultant mode ──────────────────────────────────────────────────────────

// the consultant's reads per day: getDayTimings, getDayOrders, getOrderLinks and each link checker
// redirect of his buttons (/shwerni-ai-agent/go/cjoin|cchat/…) count. over it → the support card
export const AI_AGENT_CONSULTANT_LOOKUPS_DAY: RateLimitConfig = { limit: 100, window: "1 d" };

// the days a consultant can ask about: riyadh today and this many days after it
export const CONSULTANT_DAYS_AHEAD = 30;

// a day's sessions and times at most (a day has 48 half-hour times)
export const MAX_DAY_ORDERS = 24;
export const MAX_DAY_SLOTS = 48;

// ─── the consultant's changes ─────────────────────────────────────────────────

// a pending change (a write tool's card) can be confirmed for this many minutes, once
export const AI_AGENT_CHANGE_MINUTES = 10;

// changes applied from the agent per consultant per day (the change log's last 24 hours)
export const AI_AGENT_CONSULTANT_CHANGES_DAY = 20;

// change proposals per request (per message): a further call returns a note
export const MAX_CHANGE_PROPOSALS = 2;

// the change endpoint's burst limit per ip (a double click, a script)
export const AI_AGENT_CHANGE_BURST: RateLimitConfig = { limit: 10, window: "1 m" };

// booked sessions a timings card warns about at most
export const MAX_CHANGE_WARNINGS = 5;

// ─── saved chats ──────────────────────────────────────────────────────────────

// the terms version every visitor (an account, or a guest by its cookie) accepts before the first
// message (ai_agent_consents). a new version asks again; until accepted the chat endpoint answers
// no message
// 2026-12-28-2: the consent says authorised staff may read saved chats
// 2026-12-29: the consent is required; guests' chats are saved for 30 days; a typed «تأكيد» applies
// a consultant's change too
export const AI_AGENT_TERMS_VERSION = "2026-12-29";

// the sidebar's latest chats, and how many "عرض الكل" lists
export const AI_AGENT_SIDEBAR_CHATS = 3;
export const AI_AGENT_LIST_CHATS = 50;

// a reopened chat shows its latest messages, at most this many
export const AI_AGENT_REOPEN_MESSAGES = 60;

// the chat endpoint's answer header with the saved conversation's id (the page sends it back with
// the next message)
export const AI_AGENT_CONVERSATION_HEADER = "x-ai-agent-conversation";

// the saved-chats endpoints' burst limit per ip (consent, list, open, delete)
export const AI_AGENT_CHATS_BURST: RateLimitConfig = { limit: 30, window: "1 m" };

// ─── retention (the daily cron, /api/cron/ai-agent/retention) ─────────────────

// a saved chat goes this many days after its last message (the terms say 90), its messages with it
export const AI_AGENT_CHAT_RETENTION_DAYS = 90;

// a guest's saved chat goes this many days after its last message (the terms say 30), and a guest's
// consent this many days after it was given (the guest cookie lasts as long, GUEST_COOKIE_DAYS: an
// expired cookie's key never comes back)
export const AI_AGENT_GUEST_CHAT_RETENTION_DAYS = 30;

// usage log rows and booking drafts go after this many days (drafts stay as long as the usage log,
// so the admin's monitor counts them over its 30-day range)
export const AI_AGENT_USAGE_RETENTION_DAYS = 90;
export const AI_AGENT_DRAFT_RETENTION_DAYS = 90;

// pending changes go after this many days, unless a change log row points at one (the admin's
// monitor reads its state); change logs and chat access logs are never deleted
export const AI_AGENT_PENDING_CHANGE_RETENTION_DAYS = 7;

// the admins' "flag for improvement" rows go this many days after they were resolved; an open
// (unresolved) flag is never deleted
export const AI_AGENT_FLAG_RETENTION_DAYS = 90;

// rows per delete, and batches per table per run (the next run goes on)
export const AI_AGENT_RETENTION_BATCH = 500;
export const AI_AGENT_RETENTION_MAX_BATCHES = 40;

// the guest's own cookie (a random id; the guest's daily message count is bound to its hash), set
// by the chat endpoint
export const GUEST_COOKIE = "shwerni_ai_agent_guest";
export const GUEST_COOKIE_DAYS = 30;
