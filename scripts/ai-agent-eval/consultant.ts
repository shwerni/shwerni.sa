// shwerni ai agent eval: the signed-in eval consultant's day, in memory. never test orders or
// timings in the shared database. the consultant tools read these through the same scoping as the
// database queries (the session cid only), so another consultant's order answers not_found exactly
// like a missing one

// packages
import { addDays, format, parseISO } from "date-fns";

// lib
import { CONFLICT_WINDOW_MINUTES } from "@/lib/booking/free-slot-where";

// utils
import { timeZone } from "@/utils/date";

// types
import type { ConsultantOrderRow } from "@/data/ai-agent/consultant";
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

export const evalConsultantSource: AgentConsultantSource = {
  slots: async (cid, date) => {
    if (cid !== EVAL_CONSULTANT_CID) return [];
    const sessions = orders()
      .filter((o) => o.cid === cid)
      .flatMap((o) => o.meetings)
      .filter((m) => m.date === date);
    return WEEKLY_TIMES.map((time) => ({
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
};
