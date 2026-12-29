// shwerni ai agent: searchConsultants ranking and slot labels. pure (no server imports), so the
// scores are tested on their own (tests/ai-agent/ranking.test.ts). the specialty score is the
// topic match (lib/ai-agent/topics.ts)

// packages
import { addDays, differenceInMinutes, format, parse } from "date-fns";

// utils
import { getDayName, timeToArabic } from "@/utils/date";

// constants
import {
  EXPOSURE_FREE_SHOWS,
  EXPOSURE_FULL_SHOWS,
  EXPOSURE_PENALTY,
  RANKING_WEIGHTS,
  RATING_PRIOR_REVIEWS,
} from "@/constants/ai-agent/limits";

// a "yyyy-MM-dd" + "HH:mm" slot
export type Slot = { date: string; time: string };

// the time windows a client can ask for, with the same bounds as the website's slot groups
// (getConsultantAvailableTimes: late < 04:30, day < 12:00, noon < 18:00, night after)
export const TIME_WINDOWS = {
  late: { from: null, to: "04:30" },
  day: { from: "04:30", to: "12:00" },
  noon: { from: "12:00", to: "18:00" },
  night: { from: "18:00", to: null },
} as const;

export type TimeWindow = keyof typeof TIME_WINDOWS;

/**
 * hours from now to a slot (0 when it already started); null without a slot
 * @param slot riyadh wall-clock
 * @param now riyadh now as a wall-clock date (timeZone().iso)
 */
export function hoursUntil(slot: Slot | null, now: Date): number | null {
  if (!slot) return null;
  const at = parse(`${slot.date} ${slot.time}`, "yyyy-MM-dd HH:mm", now);
  if (Number.isNaN(at.getTime())) return null;
  return Math.max(0, differenceInMinutes(at, now) / 60);
}

/**
 * exposure balance: nothing up to EXPOSURE_FREE_SHOWS recent shows, then rising evenly to
 * EXPOSURE_PENALTY at EXPOSURE_FULL_SHOWS
 * @param shows his cards shown in the saved chats of the last EXPOSURE_DAYS days
 */
export function exposurePenalty(shows: number): number {
  if (shows <= EXPOSURE_FREE_SHOWS) return 0;
  return EXPOSURE_PENALTY * Math.min(1, (shows - EXPOSURE_FREE_SHOWS) / (EXPOSURE_FULL_SHOWS - EXPOSURE_FREE_SHOWS));
}

/**
 * the card's why line, from the data only: the specialty that matched and the next free time, e.g.
 * "متخصص في تعديل السلوك · متاح اليوم 8 م". null when there is neither
 * @param matched his specialty that matched the need (specialtyMatch), or null
 * @param slot his next free slot, or null
 * @param female the consultant is a woman (متخصصة، متاحة)
 * @param today riyadh today, "yyyy-MM-dd"
 */
export function whyLine(matched: string | null, slot: Slot | null, female: boolean, today: string): string | null {
  const parts = [
    matched ? `${female ? "متخصصة" : "متخصص"} في ${matched}` : null,
    slot ? `${female ? "متاحة" : "متاح"} ${shortSlot(slot, today)}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

// a slot in a few words: "اليوم 8 م", "بكرة 9:30 ص", "الأحد 4 م"
function shortSlot(slot: Slot, today: string): string {
  const [h, m] = slot.time.split(":").map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  const time = `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "ص" : "م"}`;
  if (slot.date === today) return `اليوم ${time}`;
  const tomorrow = format(addDays(parse(today, "yyyy-MM-dd", new Date()), 1), "yyyy-MM-dd");
  if (slot.date === tomorrow) return `بكرة ${time}`;
  return `${getDayName(slot.date)} ${time}`;
}

/**
 * sooner is better: 1 within a day of now, falling linearly to 0.2 at seven days; no slot: 0
 * @param slot the consultant's next free slot, riyadh wall-clock
 * @param now riyadh now as a wall-clock date (timeZone().iso)
 */
export function availabilityScore(slot: Slot | null, now: Date): number {
  if (!slot) return 0;
  const at = parse(`${slot.date} ${slot.time}`, "yyyy-MM-dd HH:mm", now);
  if (Number.isNaN(at.getTime())) return 0;
  const hours = Math.max(0, differenceInMinutes(at, now) / 60);
  if (hours <= 24) return 1;
  return Math.max(0.2, 1 - ((hours - 24) / (6 * 24)) * 0.8);
}

/**
 * the rate weighted by its reviews count (a bayesian average): few reviews pull it toward the
 * average rate, 0..1
 * @param rate the consultant's rate, 0..5
 * @param reviews his published reviews
 * @param average the average rate of the candidates
 */
export function ratingScore(rate: number | null, reviews: number, average: number): number {
  const r = rate && rate > 0 ? rate : average;
  const n = Math.max(0, reviews);
  const m = RATING_PRIOR_REVIEWS;
  return Math.min(1, Math.max(0, ((n * r + m * average) / (n + m)) / 5));
}

/**
 * budget fit: no budget, 0.5 (neutral); within it, 1 for a price well under it down to 0.7 at it;
 * over it or unpriced, 0
 * @param price the starting price with tax
 * @param budget the client's budget with tax
 */
export function priceScore(price: number | null, budget: number | undefined): number {
  if (budget === undefined) return 0.5;
  if (price === null || price > budget) return 0;
  return 1 - 0.3 * (price / budget);
}

// the weighted score of one consultant
export function totalScore(parts: { specialty: number; availability: number; rating: number; price: number }) {
  return (
    parts.specialty * RANKING_WEIGHTS.specialty +
    parts.availability * RANKING_WEIGHTS.availability +
    parts.rating * RANKING_WEIGHTS.rating +
    parts.price * RANKING_WEIGHTS.price
  );
}

/**
 * a slot as the cards show it: "اليوم 02:00 مساءً", "بكرة 09:30 صباحاً" or "الأحد 21-12 · 02:00 مساءً"
 * @param slot riyadh date and time
 * @param today riyadh today, "yyyy-MM-dd"
 */
export function slotLabel(slot: Slot, today: string): string {
  const time = timeToArabic(slot.time);
  if (slot.date === today) return `اليوم ${time}`;
  const tomorrow = format(addDays(parse(today, "yyyy-MM-dd", new Date()), 1), "yyyy-MM-dd");
  if (slot.date === tomorrow) return `بكرة ${time}`;
  const [, month, day] = slot.date.split("-");
  return `${getDayName(slot.date)} ${day}-${month} · ${time}`;
}
