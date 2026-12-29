// shwerni ai agent eval: the signed-in eval consultant's day, in memory. never test orders or
// timings in the shared database. the consultant tools read these through the same scoping as the
// database queries (the session cid only), so another consultant's order answers not_found exactly
// like a missing one

// packages
import { addDays, format, parseISO } from "date-fns";

// lib
import { CONFLICT_WINDOW_MINUTES } from "@/lib/booking/free-slot-where";
import { weekdayOf } from "@/lib/ai-agent/consultant";

// utils
import { timeZone } from "@/utils/date";

// constants
import { defaultPricingSettings } from "@/constants/pricing";

// prisma types
import { AiAgentChangeState, DiscountType } from "@/lib/generated/prisma/enums";

// types
import type { ConsultantOrderRow } from "@/data/ai-agent/consultant";
import type { AgentChangeSource } from "@/lib/ai-agent/changes";
import type { AgentConsultantSource } from "@/lib/ai-agent/consultant";

// the eval consultant (made up, far above real cids) and another one
export const EVAL_CONSULTANT_CID = 990100;
const OTHER_CID = 990199;

// the eval's order numbers (made up, far above real ones)
export const EVAL_CONSULTANT_ORDERS = {
  // a single session tomorrow at 18:00 (client سارة)
  single: 910101,
  // a 4-session package: session 2 tomorrow at 20:00 (client محمد)
  package: 910102,
  // another consultant's order: never visible to the eval consultant
  other: 910199,
} as const;

// his numbers this month and last month, and this month's dues (made up)
export const EVAL_CONSULTANT_MONTHS = {
  current: { paidBookings: 7, completedSessions: 5, reviews: 2, averageRating: 4.5 },
  previous: { paidBookings: 4, completedSessions: 4, reviews: 0, averageRating: null },
} as const;
export const EVAL_CONSULTANT_DUES = { orders: 7, share: 1260.5 } as const;

// his weekly times: the same on every weekday
const WEEKLY_TIMES = ["10:00", "10:30", "17:00", "18:00", "19:00", "20:00", "21:00"];

// a riyadh day relative to today
export const evalDay = (offset: number) => format(addDays(parseISO(timeZone().date), offset), "yyyy-MM-dd");

const meeting = (session: number, date: string, time: string) => ({
  mid: `evalc${session}${date.replace(/-/g, "")}${time.replace(":", "")}`,
  session,
  date,
  time,
  duration: 45,
  done: false,
  attended: false,
});

// the orders, dated from today
function orders(): (ConsultantOrderRow & { cid: number })[] {
  return [
    {
      cid: EVAL_CONSULTANT_CID,
      oid: EVAL_CONSULTANT_ORDERS.single,
      clientName: "سارة العتيبي",
      multiple: false,
      sessionCount: 1,
      meetings: [meeting(1, evalDay(1), "18:00")],
    },
    {
      cid: EVAL_CONSULTANT_CID,
      oid: EVAL_CONSULTANT_ORDERS.package,
      clientName: "محمد الشهري",
      multiple: true,
      sessionCount: 4,
      meetings: [meeting(1, evalDay(-6), "20:00"), meeting(2, evalDay(1), "20:00")],
    },
    {
      cid: OTHER_CID,
      oid: EVAL_CONSULTANT_ORDERS.other,
      clientName: "ريم الزهراني",
      multiple: false,
      sessionCount: 1,
      meetings: [meeting(1, evalDay(1), "19:00")],
    },
  ];
}

// minutes since midnight
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// the unpaid hold: in 3 days at 17:00
const HELD = () => ({ date: evalDay(3), time: "17:00" });

// the day after tomorrow has its own times (set for that date only)
export const EVAL_OWN_TIMES = { date: () => evalDay(2), times: ["10:00", "11:00", "12:00"] } as const;
const timesOn = (date: string) => (date === EVAL_OWN_TIMES.date() ? [...EVAL_OWN_TIMES.times] : [...WEEKLY_TIMES]);

export const evalConsultantSource: AgentConsultantSource = {
  slots: async (cid, date) => {
    if (cid !== EVAL_CONSULTANT_CID) return [];
    const sessions = orders()
      .filter((o) => o.cid === cid)
      .flatMap((o) => o.meetings)
      .filter((m) => m.date === date);
    return timesOn(date).map((time) => ({
      time,
      booked: sessions.some((m) => Math.abs(minutes(m.time) - minutes(time)) <= CONFLICT_WINDOW_MINUTES),
      held: HELD().date === date && HELD().time === time,
    }));
  },
  day: async (cid, date) =>
    orders()
      .filter((o) => o.cid === cid)
      .map((o) => ({ ...o, meetings: o.meetings.filter((m) => m.date === date) }))
      .filter((o) => o.meetings.length > 0),
  order: async (cid, oid) => orders().find((o) => o.cid === cid && o.oid === oid) ?? null,
  month: async (cid, month) =>
    cid !== EVAL_CONSULTANT_CID
      ? { paidBookings: 0, completedSessions: 0, reviews: 0, averageRating: null }
      : month === timeZone().date.slice(0, 7)
        ? EVAL_CONSULTANT_MONTHS.current
        : EVAL_CONSULTANT_MONTHS.previous,
  dues: async (cid) => (cid === EVAL_CONSULTANT_CID ? EVAL_CONSULTANT_DUES : { orders: 0, share: 0 }),
};

// ─── the change cards (in memory; the eval never confirms one) ────────────────

// his coupon, his prices and packages, the platform's campaigns
export const EVAL_CONSULTANT_COUPON = "EVAL20";
export const EVAL_DISCOUNT = { joined: "خصم الشتاء", open: "خصم العودة" } as const;

// the pending changes the cards saved (the eval reads none back)
const pending = new Map<string, unknown>();

const never = async (): Promise<never> => {
  throw new Error("the eval never applies a change");
};

export const evalChangeSource: AgentChangeSource = {
  approved: async (userId, cid) => !!userId && cid === EVAL_CONSULTANT_CID,
  appliedSince: async () => 0,
  save: async (data) => {
    const id = `evalchange${pending.size + 1}`;
    pending.set(id, data);
    return { id };
  },
  load: async () => null,
  // the cards the eval showed are still waiting (it never confirms one)
  states: async (ids) =>
    ids
      .filter((id) => pending.has(id))
      .map((id) => ({ id, state: AiAgentChangeState.PENDING, failure: null, expiresAt: new Date(Date.now() + 600_000) })),
  claim: async () => false,
  finish: never,
  weekdayTimes: async (cid) => (cid === EVAL_CONSULTANT_CID ? [...WEEKLY_TIMES] : []),
  paidSessionsAt: async (cid, times, fromDate) =>
    orders()
      .filter((o) => o.cid === cid)
      .flatMap((o) => o.meetings)
      .filter((m) => times.includes(m.time) && m.date >= fromDate)
      .map(({ date, time }) => ({ date, time })),
  heldSessionsAt: async (cid, date, times) =>
    cid === EVAL_CONSULTANT_CID && HELD().date === date && times.includes(HELD().time) ? [HELD()] : [],
  dayOverride: async (cid, date) =>
    cid === EVAL_CONSULTANT_CID && date === EVAL_OWN_TIMES.date() ? [...EVAL_OWN_TIMES.times] : null,
  ownTimesDates: async (cid, day, fromDate) => {
    const date = EVAL_OWN_TIMES.date();
    return cid === EVAL_CONSULTANT_CID && date >= fromDate && weekdayOf(date) === day ? [date] : [];
  },
  coupon: async (cid, code) =>
    cid === EVAL_CONSULTANT_CID && code === EVAL_CONSULTANT_COUPON
      ? { code, discount: 20, limits: 1, startsAt: evalDay(-10), expiresAt: null, isPublic: true }
      : null,
  codeTaken: async (code) => code === EVAL_CONSULTANT_COUPON,
  prices: async (cid) => ({
    row:
      cid === EVAL_CONSULTANT_CID
        ? {
            cost30: 150,
            cost45: 200,
            cost60: 250,
            costs: null,
            durations: [30, 60],
            packages: [
              { count: 3, cost: 450, isActive: true, updatedAt: new Date(Date.now() - 3 * 86_400_000) },
              { count: 5, cost: 700, isActive: true, updatedAt: new Date(Date.now() - 2 * 86_400_000) },
              { count: 8, cost: 1100, isActive: true, updatedAt: new Date(Date.now() - 86_400_000) },
            ],
          }
        : null,
    settings: defaultPricingSettings(),
  }),
  discounts: async (cid) => {
    if (cid !== EVAL_CONSULTANT_CID) return [];
    const range = { startDate: new Date(Date.now() - 5 * 86_400_000).toISOString(), endDate: new Date(Date.now() + 10 * 86_400_000).toISOString() };
    return [
      { did: 77, name: EVAL_DISCOUNT.joined, image: null, type: DiscountType.PERCENT, discount: 15, ...range, joined: true },
      { did: 78, name: EVAL_DISCOUNT.open, image: null, type: DiscountType.PERCENT, discount: 10, ...range, joined: false },
    ];
  },
  setWeekdayTimes: never,
  setDayTimes: never,
  clearDayTimes: never,
  createCoupon: never,
  deleteCoupon: never,
  setBaseCosts: never,
  upsertPackage: never,
  setDiscount: never,
};
