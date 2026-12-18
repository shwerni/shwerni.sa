import "server-only";

// shwerni ai agent: the tools. every output is a whitelist of public fields, shaped by
// lib/ai-agent/schemas.ts; the model sees a smaller view (toModelOutput) without prices, coupon
// codes, image urls or draft ids, and the cards render the full output. the only write is
// prepareBooking's draft (lib/ai-agent/booking.ts); no tool creates an order or a payment link

// packages
import { tool } from "ai";

// prisma data
import { getConsultant } from "@/data/consultant";
import { getFinanceConfig } from "@/data/admin/settings/finance";
import { getActiveCampaignFor, resolveConsultantPricing } from "@/data/event";
import { getNextSlots } from "@/data/mobile/next-slots";
import { getAgentCandidates, getAgentNextSlots, type AgentCandidateRow } from "@/data/ai-agent/consultants";
import { searchAgentArticles } from "@/data/ai-agent/articles";
import { getAgentActiveDiscounts, getAgentCoupons } from "@/data/ai-agent/offers";

// constants
import { getAvailableServices } from "@/constants/ai-agent/services";
import { safetyCard } from "@/constants/ai-agent/safety";
import { PAYMENT_METHOD_LABELS, SUPPORT_LABEL, SUPPORT_WHATSAPP } from "@/constants/ai-agent/copy";
import {
  BUDGET_PRICED_POOL,
  CANDIDATE_POOL,
  MAX_ARTICLE_CARDS,
  MAX_ARTICLE_KEYWORDS,
  MAX_CONSULTANT_CARDS,
  MAX_OFFER_COUPONS,
  MAX_PREPARE_BOOKING_CALLS,
  MAX_SEARCH_CONSULTANTS_CALLS,
  PRICED_POOL,
  PRICING_BATCH,
} from "@/constants/ai-agent/limits";

// utils
import { riyadhDateString, timeZone } from "@/utils/date";
import { htmlToText, minutesToRead, totalAfterTax } from "@/utils";
import { articleImage } from "@/utils/article";

// lib
import { arabicKeywords } from "@/lib/ai-agent/arabic";
import { agentAvailableTimes, bookingDays, prepareAgentBooking } from "@/lib/ai-agent/booking";
import {
  TIME_WINDOWS,
  availabilityScore,
  priceScore,
  ratingScore,
  slotLabel,
  specialtyScore,
  totalScore,
  type Slot,
} from "@/lib/ai-agent/ranking";
import {
  getActiveOffersInput,
  getActiveOffersOutput,
  getAvailableTimesInput,
  getAvailableTimesOutput,
  getConsultantInput,
  getConsultantOutput,
  getServicesInput,
  getServicesOutput,
  getSupportInput,
  getSupportOutput,
  prepareBookingInput,
  prepareBookingOutput,
  searchArticlesInput,
  searchArticlesOutput,
  searchConsultantsInput,
  searchConsultantsOutput,
  showSafetyInput,
  showSafetyOutput,
} from "@/lib/ai-agent/schemas";

// types
import type { z } from "zod";
import type { AgentClient } from "@/lib/ai-agent/client";
type AgentConsultant = z.infer<typeof searchConsultantsOutput>["consultants"][number];
type Price = AgentConsultant["price"];

// ─── helpers ──────────────────────────────────────────────────────────────────

// a string cut to the schema's length
const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/**
 * a consultant's starting price: the cheapest length he offers, the running campaign applied
 * (resolveConsultantPricing), before tax, plus the same price with tax as the cards show it
 * (CurrencyLabel → totalAfterTax). null when he has no priced length
 * @param cid a listable consultant
 * @param tax the finance tax (getFinanceConfig)
 */
async function startingPrice(cid: number, tax: number): Promise<{ price: Price; discountLabel: string | null }> {
  const pricing = await resolveConsultantPricing(cid);
  if (!pricing) return { price: null, discountLabel: null };

  const offered = pricing.durations.filter((m) => typeof pricing.cost[String(m)] === "number");
  if (offered.length === 0) return { price: null, discountLabel: null };

  const minutes = offered.reduce((best, m) =>
    pricing.cost[String(m)] < pricing.cost[String(best)] ? m : best,
  );
  const from = pricing.cost[String(minutes)];
  const before = pricing.original[String(minutes)];
  const discounted = !!pricing.discount?.durations.includes(minutes) && before > from;

  return {
    price: {
      from,
      original: discounted ? before : null,
      minutes,
      tax,
      withTax: Number(totalAfterTax(from, tax, "number")),
    },
    discountLabel: pricing.discount ? clip(pricing.discount.label, 120) : null,
  };
}

// prices for many consultants, PRICING_BATCH at a time (each one is two small queries)
async function startingPrices(cids: number[], tax: number) {
  const out = new Map<number, Awaited<ReturnType<typeof startingPrice>>>();
  for (let i = 0; i < cids.length; i += PRICING_BATCH) {
    const batch = cids.slice(i, i + PRICING_BATCH);
    const prices = await Promise.all(batch.map((cid) => startingPrice(cid, tax)));
    batch.forEach((cid, j) => out.set(cid, prices[j]));
  }
  return out;
}

// a found slot ({ cid, date, time } with date and time set) as the card's slot
const toSlot = (slot: Slot | null, today: string) =>
  slot ? { date: slot.date, time: slot.time, label: slotLabel(slot, today) } : null;

// a candidate row to the card's public fields
function toAgentConsultant(
  row: Pick<AgentCandidateRow, "cid" | "name" | "title" | "image" | "gender" | "category" | "rate" | "reviews" | "years" | "specialties">,
  priced: { price: Price; discountLabel: string | null },
  slot: Slot | null,
  today: string,
): AgentConsultant {
  return {
    cid: row.cid,
    name: clip(row.name, 120),
    title: clip(row.title, 200),
    image: row.image,
    gender: row.gender,
    category: row.category,
    specialties: row.specialties.slice(0, 4).map((s) => clip(s, 80)),
    rate: row.rate && row.rate > 0 ? Math.min(5, row.rate) : null,
    reviews: Number(row.reviews) || 0,
    years: Number(row.years) || 1,
    price: priced.price,
    discountLabel: priced.discountLabel,
    nextSlot: toSlot(slot, today),
    profileUrl: `/consultants/${row.cid}`,
  };
}

// what the model reads of a consultant: no image, price or url (the card shows them)
const consultantForModel = (c: AgentConsultant) => ({
  cid: c.cid,
  name: c.name,
  title: c.title,
  category: c.category,
  specialties: c.specialties,
  rate: c.rate,
  reviews: c.reviews,
  nextSlot: c.nextSlot?.label ?? null,
  hasDiscount: c.discountLabel !== null,
});

// ─── tools ────────────────────────────────────────────────────────────────────

// what the model reads of a slot list: the date and time to pass on, and the label to copy
const slotsForModel = (slots: { date: string; time: string; label: string }[]) =>
  slots.map((s) => ({ date: s.date, time: s.time, label: s.label }));

/**
 * the agent's tools for one request. the closure counts searchConsultants and prepareBooking
 * calls: past their caps they answer with a note instead of running
 * @param client the request's client (the booking tools' owner); null: booking is unavailable
 */
export function createAgentTools(client: AgentClient | null = null) {
  let searches = 0;
  let prepares = 0;

  return {
    searchConsultants: tool({
      description:
        "Find up to 5 listable Shwerni consultants for the client, ranked by specialty match, availability, rating and budget. Call it as soon as the session type (category) or the need is known. The cards show photo, price, discount and next time to the client.",
      inputSchema: searchConsultantsInput,
      outputSchema: searchConsultantsOutput,
      execute: async (input) => {
        searches += 1;
        if (searches > MAX_SEARCH_CONSULTANTS_CALLS)
          return { consultants: [], note: "search_limit" as const };

        const rows = await getAgentCandidates({
          category: input.category,
          gender: input.gender,
          name: input.name,
          limit: CANDIDATE_POOL,
        });
        if (rows.length === 0) return { consultants: [], note: "no_match" as const };

        // next free slot, inside the asked days and hours when there are any
        const windowed = (input.weekdays?.length ?? 0) > 0 || !!input.timeWindow;
        const bounds = input.timeWindow ? TIME_WINDOWS[input.timeWindow] : { from: null, to: null };
        const slots = await getAgentNextSlots(
          rows.map((r) => r.cid),
          { weekdays: input.weekdays, from: bounds.from, to: bounds.to },
        );
        const slotOf = new Map<number, Slot>();
        for (const s of slots) if (s.date && s.time) slotOf.set(s.cid, { date: s.date, time: s.time });

        const pool = windowed ? rows.filter((r) => slotOf.has(r.cid)) : rows;
        if (pool.length === 0) return { consultants: [], note: "no_slot_in_window" as const };

        // first pass: specialty, availability and rating (no price yet)
        const { iso: now, date: today } = timeZone();
        const rated = pool.filter((r) => r.rate && r.rate > 0);
        const average = rated.length > 0 ? rated.reduce((s, r) => s + (r.rate ?? 0), 0) / rated.length : 4;
        const first = pool
          .map((row) => ({
            row,
            specialty: specialtyScore(input.need, row.specialties, row.title),
            availability: availabilityScore(slotOf.get(row.cid) ?? null, now),
            rating: ratingScore(row.rate, Number(row.reviews) || 0, average),
          }))
          .sort((a, b) => totalScore({ ...b, price: 0.5 }) - totalScore({ ...a, price: 0.5 }))
          .slice(0, input.maxPrice !== undefined ? BUDGET_PRICED_POOL : PRICED_POOL);

        // second pass: the starting price (campaign applied), the budget, the price fit
        const finance = await getFinanceConfig();
        const prices = await startingPrices(first.map((f) => f.row.cid), finance.tax);
        let ranked = first.map((f) => {
          const priced = prices.get(f.row.cid) ?? { price: null, discountLabel: null };
          return { ...f, priced, score: totalScore({ ...f, price: priceScore(priced.price?.withTax ?? null, input.maxPrice) }) };
        });
        if (input.maxPrice !== undefined) {
          ranked = ranked.filter((r) => r.priced.price !== null && r.priced.price.withTax <= input.maxPrice!);
          if (ranked.length === 0) return { consultants: [], note: "over_budget" as const };
        }

        const consultants = ranked
          .sort((a, b) => b.score - a.score)
          .slice(0, MAX_CONSULTANT_CARDS)
          .map((r) => toAgentConsultant(r.row, r.priced, slotOf.get(r.row.cid) ?? null, today));

        return { consultants, note: null };
      },
      toModelOutput: ({ input, output }) => ({
        type: "json",
        value: {
          note: output.note,
          budgetApplied: input.maxPrice !== undefined,
          consultants: output.consultants.map(consultantForModel),
          ...(output.note === "search_limit"
            ? { instruction: "Search limit reached for this message. Answer now with what you already have, or ask the client one question." }
            : {}),
        },
      }),
    }),

    getConsultant: tool({
      description:
        "Get one listable consultant by cid (from a searchConsultants result), with a short bio, starting price and next free time. Use it when the client picks a consultant or asks to book with one.",
      inputSchema: getConsultantInput,
      outputSchema: getConsultantOutput,
      execute: async ({ cid }) => {
        // getConsultant reads listable platform consultants only (status, PUBLISHED, APPROVED, no center)
        const consultant = await getConsultant(cid);
        if (!consultant) return { consultant: null };

        const [slots, finance] = await Promise.all([
          getNextSlots([cid]).catch(() => []),
          getFinanceConfig(),
        ]);
        const priced = await startingPrice(cid, finance.tax);
        const next = slots[0]?.date && slots[0]?.time ? { date: slots[0].date, time: slots[0].time } : null;
        const { date: today } = timeZone();

        return {
          consultant: {
            ...toAgentConsultant(
              {
                cid: consultant.cid,
                name: consultant.name,
                title: consultant.title,
                image: consultant.image,
                gender: consultant.gender,
                category: consultant.category,
                rate: consultant.rate,
                reviews: consultant.reviews,
                years: consultant.years,
                specialties: consultant.specialties,
              },
              priced,
              next,
              today,
            ),
            about: clip(htmlToText(consultant.nabout ?? ""), 400),
          },
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: output.consultant
          ? { found: true, ...consultantForModel(output.consultant), about: clip(output.consultant.about, 200) }
          : { found: false },
      }),
    }),

    searchArticles: tool({
      description:
        "Find up to 4 published Shwerni articles about a topic the client mentioned (awareness reading only, never advice). The cards show them.",
      inputSchema: searchArticlesInput,
      outputSchema: searchArticlesOutput,
      execute: async ({ query }) => {
        const keywords = arabicKeywords(query, MAX_ARTICLE_KEYWORDS);
        if (keywords.length === 0) return { articles: [] };

        const rows = await searchAgentArticles(keywords, MAX_ARTICLE_CARDS);
        return {
          articles: rows.map((a) => ({
            aid: a.aid,
            title: clip(a.title, 300),
            excerpt: clip(htmlToText(a.head ?? ""), 160),
            image: articleImage(a.image),
            minutes: minutesToRead(Number(a.length) || 0),
            createdAt: riyadhDateString(a.created_at),
            author: a.author ? clip(a.author, 120) : null,
            url: `/articles/${a.aid}`,
          })),
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: { found: output.articles.length, titles: output.articles.map((a) => a.title) },
      }),
    }),

    getActiveOffers: tool({
      description:
        "Get the current public coupons, running discounts and the active campaign. The cards show codes and values; never write them yourself.",
      inputSchema: getActiveOffersInput,
      outputSchema: getActiveOffersOutput,
      execute: async () => {
        const [coupons, discounts, campaign] = await Promise.all([
          getAgentCoupons(MAX_OFFER_COUPONS),
          getAgentActiveDiscounts(3),
          getActiveCampaignFor("EVENT_PAGE").catch(() => null),
        ]);

        return {
          coupons: coupons.map((c) => ({
            code: clip(c.code, 60),
            percent: Math.min(100, Math.max(0, c.discount)),
            scope: c.consultantId ? ("consultant" as const) : ("platform" as const),
            consultantName: c.consultant?.name ? clip(c.consultant.name, 120) : null,
            expiresAt: c.expires_at ? riyadhDateString(c.expires_at) : null,
            url: c.consultantId ? `/consultants/${c.consultantId}` : "/consultants",
          })),
          discounts: discounts.map((d) => ({
            title: clip(d.title, 200),
            description: clip(d.description, 400),
            endsAt: riyadhDateString(d.endDate),
          })),
          campaign: campaign
            ? {
                title: clip(campaign.title || campaign.badgeLabel || "عرض لفترة محدودة", 200),
                subtitle: campaign.subtitle ? clip(campaign.subtitle, 300) : null,
                url: "/event" as const,
              }
            : null,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          coupons: output.coupons.length,
          platformCoupons: output.coupons.filter((c) => c.scope === "platform").length,
          consultantCoupons: output.coupons.filter((c) => c.consultantName).map((c) => c.consultantName),
          discounts: output.discounts.map((d) => d.title),
          campaign: output.campaign?.title ?? null,
        },
      }),
    }),

    getServices: tool({
      description:
        "Show Shwerni services that are open right now (reconciliation, instant booking, programs, packages, discover, coupons, articles, questions, scales, pleading, free sessions, event, contact). A service missing from the result is not available now.",
      inputSchema: getServicesInput,
      outputSchema: getServicesOutput,
      execute: async ({ keys }) => ({ services: await getAvailableServices(keys) }),
      toModelOutput: ({ output }) => ({
        type: "json",
        value: { available: output.services.map((s) => ({ key: s.key, label: s.label })) },
      }),
    }),

    getSupport: tool({
      description:
        "Show the customer service WhatsApp card. Use it for refunds, missed or absent sessions, complaints, payment or account problems, and anything you cannot answer.",
      inputSchema: getSupportInput,
      outputSchema: getSupportOutput,
      execute: async ({ reason }) => ({ url: SUPPORT_WHATSAPP, label: SUPPORT_LABEL, reason }),
    }),

    getAvailableTimes: tool({
      description:
        "Get a consultant's free times on one day (within the next 7 days), his session lengths and the payment methods. Call it before prepareBooking, when the client picked a consultant and a day. With time, it says whether that time is free and gives the nearest free times when it isn't.",
      inputSchema: getAvailableTimesInput,
      outputSchema: getAvailableTimesOutput,
      execute: async (input) => agentAvailableTimes(input),
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          note: output.note,
          consultant: output.consultant?.name ?? null,
          date: output.date,
          day: output.dayLabel,
          times: [...output.periods.late, ...output.periods.day, ...output.periods.noon, ...output.periods.night],
          requested: output.requested,
          alternatives: slotsForModel(output.alternatives),
          durations: output.durations,
          methods: output.methods.map((m) => ({ key: m, label: PAYMENT_METHOD_LABELS[m] })),
          ...(output.note === "outside_window" ? { bookableDays: bookingDays() } : {}),
        },
      }),
    }),

    prepareBooking: tool({
      description:
        "Check the booking (consultant, day, time, length, payment method, optional coupon) against the database and show the booking summary card with the final price. The client confirms and pays from the card. Never ask for the name or phone: the card collects them. It never books or creates a payment link.",
      inputSchema: prepareBookingInput,
      outputSchema: prepareBookingOutput,
      execute: async (input) => {
        prepares += 1;
        if (prepares > MAX_PREPARE_BOOKING_CALLS)
          return { draft: null, reason: "call_limit" as const, message: null, alternatives: [] };
        if (!client) return { draft: null, reason: "unavailable" as const, message: null, alternatives: [] };
        return prepareAgentBooking(input, client);
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: output.draft
          ? {
              ready: true,
              consultant: output.draft.consultant.name,
              when: output.draft.dateLabel,
              duration: output.draft.duration,
              method: PAYMENT_METHOD_LABELS[output.draft.method],
              coupon: output.draft.prices.couponPercent !== null,
              cardAsksFor: output.draft.contact,
              instruction:
                "The summary card is shown. In one short line, ask the client to check it, fill what it asks for, accept the terms and press تأكيد والدفع. The booking is confirmed only after payment.",
            }
          : {
              ready: false,
              reason: output.reason,
              message: output.message,
              alternatives: slotsForModel(output.alternatives),
              ...(output.reason === "call_limit"
                ? { instruction: "Booking attempt limit reached for this message. Ask the client one question instead." }
                : {}),
              ...(output.reason === "limit"
                ? { instruction: "Daily booking limit reached; the customer service card is shown. Say in one line that customer service will help them book. Don't call getSupport." }
                : {}),
            },
      }),
    }),

    showSafety: tool({
      description:
        'Show the safety card: it carries the fixed safety message and the numbers, so never write them yourself. kind "crisis" (911, 937) when the client mentions self-harm, ending their life, harming someone else or immediate danger; kind "abuse" (1919) when they are subjected to violence or abuse without immediate danger.',
      inputSchema: showSafetyInput,
      outputSchema: showSafetyOutput,
      execute: async ({ kind }) => safetyCard(kind),
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          shown: output.kind,
          instruction:
            output.kind === "crisis"
              ? "The safety card is shown with the fixed safety message. Write nothing."
              : "The safety card is shown with the fixed 1919 message. Write nothing about the abuse or the numbers. You may offer an individual consultation in one short line; never reconciliation, never advice.",
        },
      }),
    }),
  };
}

export type AgentTools = ReturnType<typeof createAgentTools>;
