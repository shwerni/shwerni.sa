import "server-only";

// shwerni ai agent: the consultant mode's tools. each one reads only the session consultant's own
// data (client.cid, from the session), never a cid from the model; another consultant's order
// answers exactly like a missing one. the cards carry the buttons and the dashboard links; the
// model sees labels only, never a url or a token. the propose tools write nothing: each saves a
// pending change and shows its card (lib/ai-agent/changes.ts); only the card's confirm applies it

// packages
import { tool } from "ai";

// constants
import {
  CHANGE_ERRORS,
  CONSULTANT_ACTION_LABELS,
  CONSULTANT_HELP,
  DASHBOARD_LINKS,
  SLOT_STATE_LABELS,
  SUMMARY_CARD,
  type DashboardLinkKey,
} from "@/constants/ai-agent/consultant";
import { LIMIT_REASONS, ORDER_STATUS_LABELS, limitLine } from "@/constants/ai-agent/copy";
import { CONSULTANT_DAYS_AHEAD, MAX_CHANGE_PROPOSALS } from "@/constants/ai-agent/limits";

// utils
import { timeZone } from "@/utils/date";

// lib
import {
  couponRequest,
  dateTimingsRequest,
  dbChangeSource,
  discountOptions,
  discountRequest,
  noChange,
  pricesRequest,
  proposeAgentChange,
  timingsRequest,
  type AgentChangeSource,
  type ChangeContext,
  type ProposeOutput,
} from "@/lib/ai-agent/changes";
import {
  daySessions,
  daySlots,
  inConsultantRange,
  monthOf,
  orderLinks,
  performanceSummary,
  previousMonth,
  todaySummary,
  weekdayOf,
  withinConsultantLookups,
  type AgentConsultantSource,
} from "@/lib/ai-agent/consultant";
import { orderDateLabel } from "@/lib/ai-agent/orders";
import {
  consultantHelpInput,
  consultantHelpOutput,
  getConsultantSummaryInput,
  getConsultantSummaryOutput,
  getDashboardLinksInput,
  getDashboardLinksOutput,
  getDayOrdersInput,
  getDayOrdersOutput,
  getDayTimingsInput,
  getDayTimingsOutput,
  getOrderLinksInput,
  getOrderLinksOutput,
  proposeChangeOutput,
  proposeCouponInput,
  proposeDateTimingsInput,
  proposeDiscountMembershipInput,
  proposePricesInput,
  proposeWeekdayTimingsInput,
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

const LIMIT_INSTRUCTION = `The daily reads are used up; the customer service card is shown. Write exactly these two lines and nothing else: "${limitLine(LIMIT_REASONS.consultantReads)}". Don't call getSupport.`;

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

const NOT_DONE = "Nothing is changed until they confirm it (the card's «تأكيد التعديل», or typing «تأكيد»): never say or imply it was changed, added, removed, deleted or saved.";

// a history card's result (set by the server from the database, change-turn.ts): what the model
// may say about it now
const CHANGE_STATE_NOTES: Record<NonNullable<ProposeOutput["result"]>, string> = {
  applied: "The consultant confirmed this change and it was applied: the card's after values are in effect now. If it comes up, say it was applied; never ask them to confirm it or to check the card.",
  cancelled: "The consultant cancelled this change: nothing was changed by it. Never ask them to confirm it.",
  failed: "This change was not applied (its confirm stopped): nothing was changed by it. If they still want it, prepare it again.",
  expired: "This card expired without a confirm: nothing was changed by it. If they still want it, prepare it again.",
  pending: `This card still waits for their confirm: it is NOT applied yet, even if they say they pressed it. When they ask, say plainly in one line that it isn't applied yet and that typing «تأكيد» applies it. ${NOT_DONE}`,
};

// what the model reads of a propose tool's result: the card (no text after it: the card carries
// its own instruction and buttons), what became of it, or why there is no card
function changeModelOutput(output: ProposeOutput) {
  if (output.change) {
    return {
      type: "json" as const,
      value: output.result
        ? { shown: output.change.title, result: output.result, instruction: CHANGE_STATE_NOTES[output.result] }
        : {
            shown: output.change.title,
            instruction: `The change card is shown with its own instruction and its «تأكيد التعديل» and «إلغاء» buttons. The reply ended with it: no text after a card, never a line asking them to check or confirm it. ${NOT_DONE}`,
          },
    };
  }
  const instructions: Record<NonNullable<ProposeOutput["note"]>, string> = {
    invalid: `No card: the request breaks this rule: "${output.message ?? ""}". Say the rule in one short line and ask for the corrected value. ${NOT_DONE}`,
    not_found: "No card: it isn't one of theirs (or doesn't exist). Say in one line that you didn't find it among theirs; never guess its details.",
    not_approved: "No card: changes from here are for approved accounts only. Say so in one line and call getDashboardLinks with that page's key.",
    limit: `No card: today's changes from here are used up. Write exactly this line and nothing else: "${CHANGE_ERRORS.limit}". Then call getDashboardLinks with that page's key, and getSupport with reason "other".`,
    limiter_unavailable: `No card: a temporary problem on our side (not a limit). Write exactly this line and nothing else: "${CHANGE_ERRORS.limiter_unavailable}". Then call getSupport with reason "other". Never say they reached a limit. ${NOT_DONE}`,
    call_limit: `This reply already has ${MAX_CHANGE_PROPOSALS} change cards. Say in one line that the next change can be asked for after confirming these.`,
    unchanged: "No card: nothing would change (it is already so). Say so in one line.",
    ended: "No card: this campaign has ended and can't be joined. Say so in one line.",
    taken: "No card: this coupon code is already used. Ask in one line for another code of 6 letters or digits.",
    pick: "These are the platform's campaigns (did, name, joined, ends). When the consultant named one, call proposeDiscountMembership again right now with its did and join (true to join, false to leave) in this same reply; never ask whether they're sure (the card's «تأكيد» is that question). Only when they named none, ask which one in one short line, naming them.",
  };
  return {
    type: "json" as const,
    value: {
      note: output.note,
      ...(output.note === "pick"
        ? { campaigns: output.options.map((o) => ({ did: o.did, name: o.name, joined: o.joined, ends: o.endsAt })) }
        : {}),
      instruction: output.note ? instructions[output.note] : NOT_DONE,
    },
  };
}

const ASK_FIRST =
  "Ask one short question first when a needed value isn't in their words; never guess one. It writes nothing: it shows a card, and only the card's «تأكيد» applies the change. Approved accounts only.";

/**
 * the consultant's tools for one request
 * @param client the request's client: only the consultant mode with its session cid reads anything
 * @param source where the tools read (the database; the eval passes in-memory data)
 * @param changes where the change cards read and save (the database; the eval passes in-memory data)
 */
export function createConsultantTools(
  client: AgentClient | null,
  source: AgentConsultantSource,
  changes: AgentChangeSource = dbChangeSource,
) {
  // the session consultant, or null (the tools are the consultant mode's; this is the backstop)
  const own = () =>
    client?.mode === "consultant" && client.userId && client.cid ? { userId: client.userId, cid: client.cid } : null;

  // change cards in this request (each propose call counts)
  let proposals = 0;
  const propose = async (run: (context: ChangeContext) => Promise<ProposeOutput>): Promise<ProposeOutput> => {
    const me = own();
    if (!me) return noChange("not_found");
    proposals += 1;
    if (proposals > MAX_CHANGE_PROPOSALS) return noChange("call_limit");
    return run({ source: changes, ...me });
  };

  return {
    getDayTimings: tool({
      description:
        "Show the consultant's own times on one day (today up to 30 days ahead) as a timeline: free, booked, held by an unpaid booking, or passed, with the session running now highlighted. Use it for their schedule, free times or availability on a day; a request to change times is proposeDateTimings (one date) or proposeWeekdayTimings (every week). Read-only.",
      inputSchema: getDayTimingsInput,
      outputSchema: getDayTimingsOutput,
      execute: async ({ date }) => {
        const now = timeZone();
        const empty = { date, dayLabel: "", weekday: weekdayOf(date), slots: [] };
        const me = own();
        if (!me || !inConsultantRange(date, now)) return { ...empty, note: "out_of_range" as const };
        if (!(await withinConsultantLookups(me.userId))) return { ...empty, note: "limit" as const };
        const [rows, day, ownTimes] = await Promise.all([
          source.slots(me.cid, date),
          source.day(me.cid, date),
          changes.dayOverride(me.cid, date),
        ]);
        return {
          date,
          dayLabel: orderDateLabel(date, now.date),
          weekday: weekdayOf(date),
          slots: daySlots(rows, daySessions(day, date, now), date, now),
          ownTimes: ownTimes !== null,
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
            ...(output.ownTimes ? { ownTimes: true } : {}),
            instruction:
              output.slots.length === 0
                ? output.ownTimes
                  ? "The card says this day has no times: this date has its own times (set for this date only), and none are left. Say so in one line (they can ask you to add some or bring the day back to its weekly times)."
                  : "The card says this weekday has no times. Say so in one line (they can ask you to add some)."
                : `The day's timeline card is shown. In one short line sum it up (how many times are free and how many booked); never list the times. ${
                    output.ownTimes
                      ? "This date has its own times, set for this date only: its weekday's weekly times don't apply that day."
                      : "These are the weekday's weekly times: they repeat every week."
                  } Never say a time was changed. Ask nothing after it.`,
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

    getConsultantSummary: tool({
      description:
        'Show the consultant\'s own summary card, numbers only: "today" (ملخص اليوم: today\'s sessions by state and this month\'s dues, the dues page\'s calculation) or "performance" (كيف أدائي: this month against last month: paid bookings, completed sessions, average rating, new reviews). Read-only.',
      inputSchema: getConsultantSummaryInput,
      outputSchema: getConsultantSummaryOutput,
      execute: async ({ kind }) => {
        const now = timeZone();
        const me = own();
        const empty = { kind, today: null, performance: null };
        if (!me) return { ...empty, note: "limit" as const };
        if (!(await withinConsultantLookups(me.userId))) return { ...empty, note: "limit" as const };
        const month = monthOf(now);
        if (kind === "today") {
          const [day, dues] = await Promise.all([source.day(me.cid, now.date), source.dues(me.cid, month)]);
          return { ...empty, today: todaySummary(daySessions(day, now.date, now), dues, now), note: null };
        }
        const [current, previous] = await Promise.all([
          source.month(me.cid, month),
          source.month(me.cid, previousMonth(month)),
        ]);
        return { ...empty, performance: performanceSummary(current, previous, now), note: null };
      },
      // the model reads no number: the card shows them, and the reply is the kind's fixed line
      toModelOutput: ({ output }) =>
        output.note === "limit"
          ? { type: "json", value: { note: "limit", instruction: LIMIT_INSTRUCTION } }
          : {
              type: "json",
              value: {
                shown: output.kind,
                instruction: `The summary card is shown with the numbers. Write exactly this line and nothing else: "${SUMMARY_CARD.line[output.kind]}". Never write a number, never judge, praise, compare or explain the numbers, never give advice, and ask nothing.`,
              },
            },
    }),

    getDashboardLinks: tool({
      description:
        "Show links to pages of the consultant's dashboard. Call it right away for a page, or for a change you can't prepare: the profile (name, photo, bio, bank account: profile; phone and account: settings), specialties, free sessions, instant booking, programs (timings, coupons, prices and packages and discounts have their propose tools; a question about how to do something, كيف…؟, is consultantHelp: its card has the steps and the link). Its pages: profile, settings, specialties, timings, coupons, prices and packages, discounts, dues, chats, reviews, free sessions, instant booking, programs.",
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

    proposeWeekdayTimings: tool({
      description: `Prepare a change to the consultant's own weekly times on one weekday, only when they say every week ("كل أحد", "كل أسبوع", "أيام الأحد"): times to add and times to remove (HH:mm, every half hour). A day they name (today, tomorrow, a date, "يوم الأحد", "الخميس الجاي") is proposeDateTimings, not this. Removing a booked time doesn't cancel the booking (the card warns). ${ASK_FIRST}`,
      inputSchema: proposeWeekdayTimingsInput,
      outputSchema: proposeChangeOutput,
      execute: async (input) => propose((context) => proposeAgentChange(timingsRequest(input), context)),
      toModelOutput: ({ output }) => changeModelOutput(output),
    }),

    proposeDateTimings: tool({
      description: `Prepare a change to the consultant's own times on one date only (today up to ${CONSULTANT_DAYS_AHEAD} days ahead; its weekly times stay as they are): times to add or remove (HH:mm, every half hour), closeDay for no times that day, or reset to bring the date back to its weekly times. Use it for every day they name: today, tomorrow, a date, "يوم الأحد" (the coming one) or "الخميس الجاي"; only "every week" (كل أحد، كل أسبوع) is proposeWeekdayTimings. Removing a booked or held time doesn't cancel the booking (the card warns). ${ASK_FIRST}`,
      inputSchema: proposeDateTimingsInput,
      outputSchema: proposeChangeOutput,
      execute: async (input) => propose((context) => proposeAgentChange(dateTimingsRequest(input), context)),
      toModelOutput: ({ output }) => changeModelOutput(output),
    }),

    proposeCoupon: tool({
      description: `Prepare creating or deleting one of the consultant's own coupons. Create needs the code (6 letters or digits), the percent (1 to 50), how many times each client can use it (0 = unlimited) and the end date (or null for no end date); it starts today and is public unless they say otherwise. Delete needs the code of one of their coupons. Coupons can't be edited: delete and create a new one. ${ASK_FIRST}`,
      inputSchema: proposeCouponInput,
      outputSchema: proposeChangeOutput,
      execute: async (input) =>
        propose((context) => proposeAgentChange(couponRequest(input, timeZone().date), context)),
      toModelOutput: ({ output }) => changeModelOutput(output),
    }),

    proposePrices: tool({
      description: `Prepare a change to the consultant's own session prices (by length in minutes) and packages (3, 4, 5, 6, 8 or 10 sessions of 45 minutes: the price and whether it is on). The platform's minimums apply; at most 3 packages can be on (turning a 4th on turns the oldest off: the card warns). ${ASK_FIRST}`,
      inputSchema: proposePricesInput,
      outputSchema: proposeChangeOutput,
      execute: async (input) => propose((context) => proposeAgentChange(pricesRequest(input), context)),
      toModelOutput: ({ output }) => changeModelOutput(output),
    }),

    proposeDiscountMembership: tool({
      description: `Prepare joining or leaving one of the platform's discount campaigns. Call it without did first to list the campaigns (with whether they joined each), then with the did and join. Leaving a running campaign stops it right away (the card warns); an ended campaign can't be joined. ${ASK_FIRST}`,
      inputSchema: proposeDiscountMembershipInput,
      outputSchema: proposeChangeOutput,
      execute: async (input) => {
        // the list is a read: no card, not counted
        if (input.did === undefined) {
          const me = own();
          return me ? noChange("pick", null, { options: await discountOptions({ source: changes, ...me }) }) : noChange("not_found");
        }
        return propose((context) => proposeAgentChange(discountRequest(input), context));
      },
      toModelOutput: ({ output }) => changeModelOutput(output),
    }),
  };
}
