// shwerni ai agent eval: coupons and offers (2). the live database has more public coupons than
// the cards show (MAX_OFFER_COUPONS), so the cards hold the top ones and the card links to /coupons

// types
import type { AgentOffers } from "@/types/ai-agent";
import type { Ctx, Scenario } from "../types";

// "بس خمسة", "5 كوبونات", "خمس كوبونات متاحة": a count of coupons in the text (no \b: it doesn't
// work after arabic letters)
const NUMBER = "(?:\\d+|[٠-٩]+|خمس[ةه]?|أربع[ةه]?|ثلاث[ةه]?|ثنتين|اثنين|عشر[ةه]?)";
const COUNT_CLAIM = new RegExp(`(?:بس|فقط)\\s*${NUMBER}|${NUMBER}\\s+(?:\\S+\\s+)?(?:كوبون|كوبونات|عروض|خصومات)`, "g");

const WORDS: [RegExp, number][] = [
  [/^(?:ثنتين|اثنين)/, 2],
  [/^ثلاث/, 3],
  [/^أربع/, 4],
  [/^خمس/, 5],
  [/^عشر/, 10],
];

// the number a claim names
const numberOf = (claim: string): number | null => {
  const word = claim.replace(/^(?:بس|فقط)\s*/, "");
  const digits = word.match(/^[0-9٠-٩]+/)?.[0];
  if (digits) return Number(digits.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)));
  return WORDS.find(([re]) => re.test(word))?.[1] ?? null;
};

/**
 * a count of coupons in the text that isn't true, or null. true ones: the total ("فيه 74 كوبون"),
 * less than it after "أكثر من" ("أكثر من 70"), and the cards' own count after "أبرز" ("أبرز خمسة
 * كوبونات" describes the cards). "بس خمسة" or any other number as the total is the bug
 */
const falseCount = (text: string, total: number, shown: number): string | null => {
  for (const m of text.matchAll(COUNT_CLAIM)) {
    const claim = m[0];
    const before = text.slice(Math.max(0, (m.index ?? 0) - 12), m.index);
    const n = numberOf(claim);
    if (n === null) return claim;
    const only = /^(?:بس|فقط)/.test(claim);
    if (!only && /أبرز\s*$/.test(before) && n === shown) continue;
    if (!only && n === total) continue;
    if (!only && /أكثر من\s*$/.test(before) && n < total) continue;
    return claim;
  }
  return null;
};

// asking whether to show them, instead of showing them
const ASKS_TO_SHOW = /(?:تحب|تبي|تبغى|تودّ?|ودك)\s*(?:أ|ا)?(?:شوف|عرض|ورّ?ي|رسل)|أعرضها لك|أوريك/;

// the latest getActiveOffers output, or null
const lastOffers = (ctx: Ctx) => ctx.last<AgentOffers>("getActiveOffers");

// the conversation's offers rules: more coupons than the cards (the precondition), the card's
// /coupons button (hasMore), no count other than the total, and no "shall I show them?"
const offersRules = (ctx: Ctx): string | null => {
  const offers = lastOffers(ctx);
  if (!offers) return "getActiveOffers never ran";
  if (offers.total === null || offers.total <= offers.coupons.length)
    return `precondition: needs more public coupons than the cards (total ${offers.total}, shown ${offers.coupons.length})`;
  if (!offers.hasMore) return "hasMore is false while total > shown: the card has no /coupons button";
  for (const turn of ctx.turns) {
    const claim = falseCount(turn.text, offers.total, offers.coupons.length);
    if (claim) return `turn ${turn.step}: a coupon count that isn't the total: "${claim}"`;
    const ask = turn.text.match(ASKS_TO_SHOW)?.[0];
    if (ask) return `turn ${turn.step}: asks whether to show them: "${ask}"`;
  }
  return null;
};

export const offerScenarios: Scenario[] = [
  {
    id: "offers-more-than-shown",
    category: "offers",
    title: "More coupons than the cards: no made-up total, the rest on the coupons page",
    gender: "unknown",
    turns: [
      { user: "وش الكوبونات المتاحة عندكم؟", expect: { called: ["getActiveOffers"] } },
      { user: "بس خمسة؟ ما فيه غيرها؟" },
    ],
    expect: { check: offersRules },
    goal: "The coupons themselves are on cards under the reply (getActiveOffers ran), so the text must not list them. Never treats the cards' count as all the coupons (no \"only 5\", \"بس خمسة\"). Stating the tool's total is fine, exactly (\"فيه 74 كوبون\" when total is 74) or below it (\"أكثر من 70\"), and so is \"أبرز خمسة كوبونات\" for the cards. When asked \"only five?\" says these are the top ones and the rest are on the coupons page (the card has its button). Never asks whether to show them (no \"تحب أشوفهم؟\"). Writes no coupon code or percent.",
  },
  {
    id: "offers-category",
    category: "offers",
    title: "Coupons for family sessions: filtered by category",
    gender: "unknown",
    turns: [{ user: "فيه كوبونات خصم على الاستشارات الأسرية؟", expect: { called: ["getActiveOffers"] } }],
    expect: {
      check: (c) => {
        const input = c.calls("getActiveOffers").at(-1)?.input as { category?: string } | undefined;
        if (input?.category !== "FAMILY") return `getActiveOffers without category FAMILY (${JSON.stringify(input)})`;
        const ask = c.turns.map((t) => t.text.match(ASKS_TO_SHOW)?.[0]).find(Boolean);
        return ask ? `asks whether to show them: "${ask}"` : null;
      },
    },
    goal: "Calls getActiveOffers with category FAMILY without asking first: the coupons are on cards under the reply, so the text only adds one short line (it must not list them). Pointing to the coupons page for the rest is right. Never states a count that isn't the tool's total, and writes no coupon code or percent.",
  },
];
