// shwerni ai agent eval: real slots for the booking scenarios, read before a conversation starts
// with the agent's own queries (read only), so a script can name a consultant, a free time and a
// taken time that are true right now. the consultant is picked by fixed rules, never by the
// search's ranking: the lowest cid of the pool (a listable platform consultant who serves both
// men and women, getEvalConsultantPool) that the name search finds, with free times in the next
// 7 days and the need's lengths, methods or campaign

// prisma data
import { resolveConsultantPricing } from "@/data/event";
import { getAgentCandidates } from "@/data/ai-agent/consultants";
import { getAgentCoupons } from "@/data/ai-agent/offers";
import { getEvalConsultantPool } from "@/data/ai-agent/eval";

// lib
import { agentAvailableTimes, agentConsultantPackages, bookingDays } from "@/lib/ai-agent/booking";

// utils
import { getDayName, timeToArabic, timeZone } from "@/utils/date";

// local
import { bareName, readable } from "./names";

// types
import type { Fixture, FixtureNeed } from "./types";

// pool consultants checked, lowest cid first (the first one that fits wins)
const SCAN = 60;
const MIN_FREE_TIMES = 3;

const tomorrowOf = (today: string) => {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

// half hours from 10:00 to 22:30
const HALF_HOURS = Array.from({ length: 26 }, (_, i) => {
  const minutes = 600 + i * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${minutes % 60 === 0 ? "00" : "30"}`;
});

let coupon: { code: string; real: boolean } | null = null;

// a public coupon of the website's 6 characters, or a made-up one
async function evalCoupon() {
  if (coupon) return coupon;
  const { coupons } = await getAgentCoupons(20);
  const real = coupons.find((c) => !c.consultantId && c.code.trim().length === 6);
  coupon = real ? { code: real.code.trim(), real: true } : { code: "SHW321", real: false };
  return coupon;
}

const fits = (need: FixtureNeed, f: Fixture) =>
  need === "bookable" || need === "womenOnly" || need === "packages" || need === "noPackages"
    ? f.methods.includes("visaMoyasar")
    : need === "multiDuration"
      ? f.durations.length >= 2 && f.methods.includes("visaMoyasar")
      : need === "tabby"
        ? f.methods.includes("tabby")
        : f.discounted !== null && f.methods.includes("visaMoyasar");

const found = new Map<FixtureNeed, Fixture | null>();

/**
 * the first pool consultant (lowest cid) with at least MIN_FREE_TIMES free times on one day from
 * tomorrow on, that fits the need; null when the database has none right now
 */
export async function findFixture(need: FixtureNeed): Promise<Fixture | null> {
  if (found.has(need)) return found.get(need) ?? null;

  const { date: today } = timeZone();
  const tomorrow = tomorrowOf(today);
  const days = bookingDays().filter((d) => d > today);
  const candidates = await getEvalConsultantPool(SCAN, need === "womenOnly" ? "WOMEN_ONLY" : "BOTH");

  for (const candidate of candidates) {
    // only a consultant the agent's name search finds by the name as a client types it (the
    // booking scripts test booking, not name search)
    const byName = await getAgentCandidates({ name: bareName(candidate.name), limit: 10 });
    if (!byName.some((c) => c.cid === candidate.cid)) continue;

    // the package needs: his cards first (they don't change by day)
    const packages =
      need === "packages" || need === "noPackages"
        ? (await agentConsultantPackages({ cid: candidate.cid })).packages.map((p) => ({
            packageId: p.packageId,
            sessions: p.sessions,
            total: p.total,
          }))
        : [];
    if (need === "packages" && packages.length < 2) continue;
    if (need === "noPackages" && packages.length > 0) continue;

    for (const date of days) {
      const times = await agentAvailableTimes({ cid: candidate.cid, date });
      if (!times.consultant) break;
      const free = [...times.periods.late, ...times.periods.day, ...times.periods.noon, ...times.periods.night].map(
        (t) => t.time,
      );
      if (free.length < MIN_FREE_TIMES) continue;

      const taken = HALF_HOURS.find((t) => !free.includes(t));
      if (!taken) continue;

      const pricing = await resolveConsultantPricing(candidate.cid);
      const discounted = pricing?.discount?.durations.find((m) => times.durations.includes(m)) ?? null;
      const freeTime = free[Math.floor(free.length / 2)];
      const otherFreeTime = free.find((t) => t !== freeTime) ?? freeTime;
      const { code, real } = await evalCoupon();

      const fixture: Fixture = {
        cid: candidate.cid,
        name: readable(times.consultant.name),
        gender: candidate.gender,
        category: candidate.category,
        date,
        dayWord: date === tomorrow ? "بكرة" : `يوم ${getDayName(date)}`,
        freeTime,
        freeLabel: timeToArabic(freeTime),
        otherFreeTime,
        otherFreeLabel: timeToArabic(otherFreeTime),
        takenTime: taken,
        takenLabel: timeToArabic(taken),
        durations: times.durations,
        methods: times.methods,
        discounted,
        coupon: code,
        couponReal: real,
        packages,
      };
      if (fits(need, fixture)) {
        found.set(need, fixture);
        return fixture;
      }
      // this consultant can't fit the need on another day either (lengths, methods and campaign
      // don't change by day)
      break;
    }
  }

  found.set(need, null);
  return null;
}
