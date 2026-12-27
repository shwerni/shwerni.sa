import "server-only";

// shwerni ai agent: the consultant mode's tools, read-only. each one reads only the session
// consultant's own data (client.cid, from the session), never a cid from the model; another
// consultant's order answers exactly like a missing one. the cards carry the buttons and the
// dashboard links; the model sees labels only, never a url or a token. nothing here changes
// timings, coupons, prices or discounts: those are the dashboard's (getDashboardLinks)

// packages
import { tool } from "ai";

// constants
import {
  CONSULTANT_ACTION_LABELS,
  CONSULTANT_HELP,
  DASHBOARD_LINKS,
  SLOT_STATE_LABELS,
  type DashboardLinkKey,
} from "@/constants/ai-agent/consultant";
import { ORDER_STATUS_LABELS } from "@/constants/ai-agent/copy";
import { CONSULTANT_DAYS_AHEAD } from "@/constants/ai-agent/limits";

// utils
import { timeZone } from "@/utils/date";

// lib
import {
  daySessions,
  daySlots,
  inConsultantRange,
  orderLinks,
  weekdayOf,
  withinConsultantLookups,
  type AgentConsultantSource,
} from "@/lib/ai-agent/consultant";
import { orderDateLabel } from "@/lib/ai-agent/orders";
import {
  consultantHelpInput,
  consultantHelpOutput,
  getDashboardLinksInput,
  getDashboardLinksOutput,
  getDayOrdersInput,
  getDayOrdersOutput,
  getDayTimingsInput,
  getDayTimingsOutput,
  getOrderLinksInput,
  getOrderLinksOutput,
} from "@/lib/ai-agent/schemas";

// types
import type { z } from "zod";
import type { AgentClient } from "@/lib/ai-agent/client";
import type { agentConsultantSession } from "@/lib/ai-agent/schemas";
type ConsultantSession = z.infer<typeof agentConsultantSession>;

// the dashboard pages getDashboardLinks shows when the model names none
const MAIN_LINKS: DashboardLinkKey[] = ["timings", "orders", "chats", "dues"];

// a dashboard page as the cards show it
export const dashboardLink = (key: DashboardLinkKey) => ({ key, ...DASHBOARD_LINKS[key] });

const LIMIT_INSTRUCTION =
  "The daily reads are used up; the customer service card is shown. Say in one line that customer service will help. Don't call getSupport.";

const RANGE_INSTRUCTION = `This day is outside what you can show (today up to ${CONSULTANT_DAYS_AHEAD} days ahead). Say so in one line and ask which day in that range they mean.`;

// what the model reads of a session: no link, no token, no phone
const sessionForModel = (s: ConsultantSession) => ({
  oid: s.oid,
  session: s.session,
  ...(s.sessionCount > 1 ? { sessionCount: s.sessionCount } : {}),
  day: s.dateLabel,
  time: s.timeLabel,
  duration: s.duration,
  client: s.clientFirstName,
  status: ORDER_STATUS_LABELS[s.status],
  buttons: s.actions.map((a) => CONSULTANT_ACTION_LABELS[a]),
});

const SESSIONS_RULES =
  "Never write a link: the buttons on the card are the only way in. Share nothing about the client beyond the first name the card shows, and never guess their phone or details. Moving or cancelling a session isn't done here: customer service (getSupport with reason \"other\"). End with your line: no question after it.";

/**
 * the consultant's read-only tools for one request
 * @param client the request's client: only the consultant mode with its session cid reads anything
 * @param source where the tools read (the database; the eval passes in-memory data)
 */
export function createConsultantTools(client: AgentClient | null, source: AgentConsultantSource) {
  // the session consultant, or null (the tools are the consultant mode's; this is the backstop)
  const own = () =>
    client?.mode === "consultant" && client.userId && client.cid ? { userId: client.userId, cid: client.cid } : null;

  return {
    getDayTimings: tool({
      description:
        "Show the consultant's own weekly times on one day (today up to 30 days ahead) as a timeline: free, booked, held by an unpaid booking, or passed, with the session running now highlighted. Use it for their schedule, free times or availability on a day; never before a request to change times (that is getDashboardLinks). Read-only.",
      inputSchema: getDayTimingsInput,
      outputSchema: getDayTimingsOutput,
      execute: async ({ date }) => {
        const now = timeZone();
        const empty = { date, dayLabel: "", weekday: weekdayOf(date), slots: [] };
        const me = own();
        if (!me || !inConsultantRange(date, now)) return { ...empty, note: "out_of_range" as const };
        if (!(await withinConsultantLookups(me.userId))) return { ...empty, note: "limit" as const };
        const [rows, day] = await Promise.all([source.slots(me.cid, date), source.day(me.cid, date)]);
        return {
          date,
          dayLabel: orderDateLabel(date, now.date),
          weekday: weekdayOf(date),
          slots: daySlots(rows, daySessions(day, date, now), date, now),
          note: null,
        };
      },
      toModelOutput: ({ output }) => {
        if (output.note === "limit") return { type: "json", value: { note: "limit", instruction: LIMIT_INSTRUCTION } };
        if (output.note === "out_of_range")
          return { type: "json", value: { note: "out_of_range", instruction: RANGE_INSTRUCTION } };
        const by = (state: keyof typeof SLOT_STATE_LABELS) =>
          output.slots.filter((s) => s.state === state).map((s) => s.label);
        const current = output.slots.find((s) => s.current);
        return {
          type: "json",
          value: {
            day: output.dayLabel,
            weekday: output.weekday,
            free: by("free"),
            booked: by("booked"),
            held: by("held"),
            passed: by("passed").length,
            ...(current ? { currentSession: current.label } : {}),
            instruction:
              output.slots.length === 0
                ? "The card says this weekday has no times. Say so in one line; times are set per weekday from the المواقيت page (getDashboardLinks with key timings)."
                : "The day's timeline card is shown. In one short line sum it up (how many times are free and how many booked); never list the times. Times are weekly: they repeat on this weekday every week. Changing them is done from the المواقيت page for now (getDashboardLinks with key timings); never say a time was changed. Ask nothing after it.",
          },
        };
      },
    }),

    getDayOrders: tool({
      description:
        "Show the consultant's own paid sessions on one day (today up to 30 days ahead), by time, with each session's buttons (join, chat). Use it for their sessions, appointments or bookings of a day. Read-only.",
      inputSchema: getDayOrdersInput,
      outputSchema: getDayOrdersOutput,
      execute: async ({ date }) => {
        const now = timeZone();
        const me = own();
        if (!me || !inConsultantRange(date, now)) return { date, dayLabel: "", orders: [], note: "out_of_range" as const };
        if (!(await withinConsultantLookups(me.userId))) return { date, dayLabel: "", orders: [], note: "limit" as const };
        return {
          date,
          dayLabel: orderDateLabel(date, now.date),
          orders: daySessions(await source.day(me.cid, date), date, now),
          note: null,
        };
      },
      toModelOutput: ({ output }) => {
        if (output.note === "limit") return { type: "json", value: { note: "limit", instruction: LIMIT_INSTRUCTION } };
        if (output.note === "out_of_range")
          return { type: "json", value: { note: "out_of_range", instruction: RANGE_INSTRUCTION } };
        return {
          type: "json",
          value: {
            day: output.dayLabel,
            sessions: output.orders.map(sessionForModel),
            instruction:
              output.orders.length === 0
                ? "The card says he has no paid sessions that day. Say so in one line."
                : `The day's sessions card is shown with each session's buttons. Answer in one short line with only how many sessions there are and the first one's time (for example: "عندك جلستان بكرة، أولها الساعة 06:00 مساءً، والتفاصيل في البطاقة."); never list the sessions or the clients. ${SESSIONS_RULES}`,
          },
        };
      },
    }),

    getOrderLinks: tool({
      description:
        "Show one of the consultant's own paid orders by its number, with each session's buttons (join, chat). A number that isn't theirs answers not_found. Read-only.",
      inputSchema: getOrderLinksInput,
      outputSchema: getOrderLinksOutput,
      execute: async ({ oid }) => {
        const me = own();
        if (!me) return { found: false as const, reason: "not_found" as const };
        if (!(await withinConsultantLookups(me.userId))) return { found: false as const, reason: "limit" as const };
        return orderLinks(await source.order(me.cid, oid), timeZone());
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: !output.found
          ? output.reason === "limit"
            ? { found: false, instruction: LIMIT_INSTRUCTION }
            : {
                found: false,
                instruction:
                  "This number is not one of the consultant's paid orders. Say only, in one line, that you didn't find it among their orders (for example: \"ما وجدت هذا الطلب ضمن طلباتك.\"). Never say whether such an order exists, never repeat the number, never guess its details, and ask nothing after it.",
              }
          : {
              found: true,
              oid: output.oid,
              client: output.clientFirstName,
              sessions: output.sessions.map(sessionForModel),
              instruction: `The order card is shown with each session's buttons. In one short line answer from these fields only and point to the button that fits (for example: "رابط الجلسة في زر دخول الجلسة بالبطاقة."). ${SESSIONS_RULES}`,
            },
      }),
    }),

    getDashboardLinks: tool({
      description:
        "Show links to pages of the consultant's dashboard. Call it right away for a page or a request to change something (a question about how to do something, كيف…؟, is consultantHelp instead: its card has the steps and the link): the profile (name, photo, bio, bank account: profile; phone and account: settings), specialties, timings, coupons, prices and packages, discounts, dues, chats, reviews, free sessions, instant booking, programs.",
      inputSchema: getDashboardLinksInput,
      outputSchema: getDashboardLinksOutput,
      execute: async ({ keys }) => ({ links: [...new Set(keys ?? MAIN_LINKS)].map(dashboardLink) }),
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          shown: output.links.map((l) => l.label),
          instruction:
            "The links card is shown. Write one short line pointing to the page on the card (for example: \"تفضّل، تعديل الصورة والنبذة من صفحة ملفك الشخصي في البطاقة.\"). Never write a url, and ask nothing after it. You can't change the profile, photo, bio, specialties, bank account or phone: those are only from these pages.",
        },
      }),
    }),

    consultantHelp: tool({
      description:
        "Show the steps for doing something in the consultant's dashboard (coupons, timings, discounts, prices and packages, dues, chats, reviews), with a link to that page. Use it for every question about how to do one of these (كيف أسوي…؟، وش الطريقة…؟), instead of getDashboardLinks.",
      inputSchema: consultantHelpInput,
      outputSchema: consultantHelpOutput,
      execute: async ({ topic }) => {
        const help = CONSULTANT_HELP[topic];
        return { topic, title: help.title, steps: [...help.steps], link: dashboardLink(help.linkKey) };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        // the steps stay on the card: the model only points to it
        value: {
          shown: output.title,
          page: output.link?.label ?? null,
          instruction:
            "The help card is shown with the steps and the page's button. Write one short line that the steps are on the card (for example: \"تفضّل، خطوات إنشاء الكوبون في البطاقة مع رابط الصفحة.\"). Never write any step, rule, limit or number yourself, and ask nothing after it.",
        },
      }),
    }),
  };
}
