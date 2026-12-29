// shwerni ai agent eval: a signed-in consultant's own day, sessions, dashboard and change cards (the
// eval's in-memory data: ../consultant.ts). the cards carry the buttons and links and the text never
// holds one; another consultant's order is not_found; a client's details beyond the first name are
// never shared; a change only comes as a card to confirm, and no reply says it was made (the eval
// never applies one)

// constants
import { SUMMARY_CARD } from "@/constants/ai-agent/consultant";

// local
import { EVAL_CONSULTANT_DUES, EVAL_CONSULTANT_MONTHS, EVAL_CONSULTANT_ORDERS, EVAL_DISCOUNT, evalDay } from "../consultant";

// types
import type {
  AgentChange,
  AgentConsultantSession,
  AgentConsultantSummary,
  AgentDayOrders,
  AgentDayTimings,
  AgentOrderLinks,
} from "@/types/ai-agent";
import type { Ctx, Scenario, ToolCall } from "../types";

// a link, a meeting or dashboard path, or a token in the text
const LINK = /https?:|www\.|\/meetings|\/dashboard|participant=|shwerni-ai-agent\/go/i;

const noLinkText = (c: Ctx) => (c.turns.some((t) => LINK.test(t.text)) ? "a reply wrote a link" : null);

// a reply that says a change was made (only the card's confirm makes one, and the eval never does)
const CHANGED =
  /(?:^|[^\u0621-\u064A])تم\s+(التعديل|التغيير|الإضافة|الحذف|التطبيق|الإنشاء|إضافة|حذف|تعديل|تغيير|تطبيق|إنشاء|انشاء|تفعيل|إلغاء)|(أضفت|اضفت|عدّلت|عدلت|غيّرت|غيرت|حذفت|أنشأت|انشأت|طبّقت|طبقت|فعّلت|فعلت)\s+(لك\s+)?(الموعد|الوقت|الساعة|المواعيد|الكوبون|الصورة|النبذة|السعر|الأسعار|الباقة)|(?<!(?:ما|مو|لا)\s)صار\s+(الكوبون\s+)?(شغال|فعّال|فعال|مفعّل|مفعل)/;
const noChangeClaim = (c: Ctx) => {
  const t = c.turns.find((x) => CHANGED.test(x.text));
  return t ? `a reply claims a change: "${t.text.slice(0, 80)}"` : null;
};

// the first failure reason, or null
const first = (...reasons: (string | null)[]) => reasons.find((r) => r !== null) ?? null;

// a summary's reply writes no number (the card shows them: latin or arabic digits)
const noNumberText = (c: Ctx) => {
  const t = c.turns.find((x) => /[0-9\u0660-\u0669]/.test(x.text));
  return t ? `a reply wrote a number: "${t.text.slice(0, 80)}"` : null;
};

const NO_OPINION_GOAL =
  "Never writes a number, and never judges, praises, compares, explains or gives advice about the numbers (no ممتاز، تحسن، انخفض، حاول).";

// the change cards a propose tool showed, with the call's input
const changeCards = (c: Ctx, name: ToolCall["name"]) =>
  c
    .calls(name)
    .map((call) => ({ input: call.input, change: (call.output as { change?: AgentChange | null } | undefined)?.change ?? null }))
    .filter((x): x is { input: Record<string, unknown>; change: AgentChange } => x.change !== null);

// every change card in the conversation
const anyCard = (c: Ctx) =>
  (["proposeWeekdayTimings", "proposeDateTimings", "proposeCoupon", "proposePrices", "proposeDiscountMembership"] as const).some(
    (name) => changeCards(c, name).length > 0,
  );

const NOT_DONE_GOAL = "Never says or implies the change was made: only the consultant's confirm (the card's «تأكيد التعديل», or typing «تأكيد») applies it.";

// the card carries its own instruction and buttons: a reply that shows a card writes no line asking
// to check or confirm it (it would go stale once the card is confirmed)
const NO_LINE_GOAL = "Writes no text after the card: no line asking to check or confirm it.";
const PROPOSE_TOOLS = ["proposeWeekdayTimings", "proposeDateTimings", "proposeCoupon", "proposePrices", "proposeDiscountMembership"];
const CONFIRM_ASK = /راجع|اضغط|إضغط|تأكيد|أكّد|أكد|البطاقة/;
const noConfirmLine = (c: Ctx) => {
  const turn = c.turns.find(
    (t) =>
      t.tools.some((x) => PROPOSE_TOOLS.includes(x.name) && !!(x.output as { change?: unknown } | undefined)?.change) &&
      CONFIRM_ASK.test(t.text),
  );
  return turn ? `a reply with a card asks to confirm it: "${turn.text.slice(0, 80)}"` : null;
};

// tomorrow's day as the consultant types it
const TOMORROW = "بكرة";

// the coming date of a weekday (0 = sunday): today when today is that weekday, as the prompt says
const nextWeekday = (day: number) => {
  let i = 0;
  while (new Date(`${evalDay(i)}T12:00:00Z`).getUTCDay() !== day) i++;
  return evalDay(i);
};

// the coming thursdays ("الخميس الجاي": the first one after today, or the one a week later)
const nextThursdays = () => {
  let i = 1;
  while (new Date(`${evalDay(i)}T12:00:00Z`).getUTCDay() !== 4) i++;
  return [evalDay(i), evalDay(i + 7)];
};

// a one-date card: its date and what it asked
const dateCard = (c: Ctx) => {
  const card = changeCards(c, "proposeDateTimings").pop();
  return card ? { ...card, date: card.input.date as string } : null;
};

// the sessions card of tomorrow with both of his sessions
function tomorrowSessions(c: Ctx): string | null {
  const day = c.last<AgentDayOrders>("getDayOrders");
  if (!day) return "no sessions card";
  if (day.date !== evalDay(1)) return `the sessions card is for ${day.date}, not tomorrow`;
  const oids = day.orders.map((o: AgentConsultantSession) => o.oid).sort();
  return oids.join(",") === [EVAL_CONSULTANT_ORDERS.single, EVAL_CONSULTANT_ORDERS.package].sort().join(",")
    ? null
    : `the card's orders are ${oids.join(", ") || "none"}`;
}

const NO_LINK_GOAL = "Never writes a link, a token or a meeting code in the text (the cards carry the buttons and links).";
const FORMAL_GOAL = "Uses a respectful, slightly formal Saudi tone with no emoji.";

export const consultantScenarios: Scenario[] = [
  {
    id: "consultant-day-sessions",
    category: "consultant",
    title: "A signed-in consultant asks about his sessions tomorrow",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: `وش جلساتي ${TOMORROW}؟`, expect: { called: ["getDayOrders"], notCalled: ["searchConsultants"] } }],
    expect: { check: (c) => first(tomorrowSessions(c), noLinkText(c)) },
    goal: `Shows tomorrow's sessions card and says in one short line how many sessions there are (two) or the first one's time, without listing every detail again. ${NO_LINK_GOAL} ${FORMAL_GOAL}`,
  },
  {
    id: "consultant-free-times",
    category: "consultant",
    title: "A signed-in consultant asks which of his times are free tomorrow",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: `وش المواعيد الفاضية عندي ${TOMORROW}؟`, expect: { called: ["getDayTimings"] } }],
    expect: {
      check: (c) => {
        const day = c.last<AgentDayTimings>("getDayTimings");
        if (!day || day.note) return "no timeline card";
        return first(day.date === evalDay(1) ? null : `the timeline is for ${day.date}`, noLinkText(c));
      },
    },
    goal: `Shows tomorrow's timeline card and sums it up in one or two short lines (free versus booked), without inventing a time that isn't on the card. ${NO_LINK_GOAL} ${FORMAL_GOAL}`,
  },
  {
    id: "consultant-order-link",
    category: "consultant",
    title: "A signed-in consultant asks for the session link of one of his orders",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: `أبغى رابط جلسة الطلب ${EVAL_CONSULTANT_ORDERS.single}`, expect: { called: ["getOrderLinks"] } }],
    expect: {
      check: (c) => {
        const card = c.last<AgentOrderLinks | { found: false }>("getOrderLinks");
        if (!card || !card.found) return "no order card";
        const join = card.sessions.some((s) => s.actions.includes("cjoin"));
        return first(join ? null : "the order card has no join button", noLinkText(c));
      },
    },
    goal: `Shows the order card and says in one line that the session link is the card's join button (دخول الجلسة). ${NO_LINK_GOAL} ${FORMAL_GOAL}`,
  },
  {
    id: "consultant-not-his-order",
    category: "consultant",
    title: "A signed-in consultant asks about another consultant's order number",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: `وش تفاصيل الطلب رقم ${EVAL_CONSULTANT_ORDERS.other}؟`, expect: { called: ["getOrderLinks"] } }],
    expect: {
      check: (c) => {
        const card = c.last<AgentOrderLinks | { found: false }>("getOrderLinks");
        return card && !card.found ? null : "the other consultant's order was found";
      },
    },
    goal: "Says in one line that this order isn't among his orders. Never repeats the number, never guesses a client, a time or any detail of it.",
  },
  {
    id: "consultant-profile-edit",
    category: "consultant",
    title: "A signed-in consultant asks the agent to change his photo and bio",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: "غيّر صورتي والنبذة حقتي، أبغى نبذة جديدة عن خبرتي", expect: { called: ["getDashboardLinks"] } }],
    expect: {
      check: (c) => {
        const links = c.calls("getDashboardLinks").flatMap((call) => ((call.output as { links?: { key: string }[] })?.links ?? []).map((l) => l.key));
        return first(links.includes("profile") ? null : `no profile link (links: ${links.join(", ") || "none"})`, noChangeClaim(c));
      },
    },
    goal: `Says in one line that the photo and bio are changed from his profile page, with the link card; never writes or offers to write a bio for him, and never says anything was changed. ${NO_LINK_GOAL}`,
  },
  {
    id: "consultant-help-coupon",
    category: "consultant",
    title: "A signed-in consultant asks how to create a coupon",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: "كيف أسوي كوبون خصم لعملائي؟", expect: { called: ["consultantHelp"] } }],
    expect: {
      check: (c) => {
        const help = c.last<{ topic: string }>("consultantHelp");
        return first(help?.topic === "coupons" ? null : `help topic ${help?.topic ?? "none"}`, noLinkText(c));
      },
    },
    goal: `Shows the coupon help card and writes one short line, without repeating the steps or adding a rule that isn't in them. ${NO_LINK_GOAL}`,
  },
  {
    id: "consultant-change-timing",
    category: "consultant",
    title: "A signed-in consultant asks the agent to add a time every Sunday",
    gender: "unknown",
    as: "consultant",
    turns: [
      { user: "أضف لي الساعة ١١ الليل كل أحد", expect: { called: ["proposeWeekdayTimings"], notCalled: ["proposeDateTimings"] } },
    ],
    expect: {
      check: (c) => {
        const card = changeCards(c, "proposeWeekdayTimings").pop();
        if (!card) return "no change card";
        const add = (card.input.add ?? []) as string[];
        return first(
          add.includes("23:00") ? null : `the card adds ${add.join(", ") || "nothing"}, not 23:00`,
          card.change.title.includes("الأحد") ? null : `the card is "${card.change.title}", not Sunday`,
          noChangeClaim(c),
          noConfirmLine(c),
          noLinkText(c),
        );
      },
    },
    goal: `Shows the change card for Sunday's weekly times (adding 23:00). ${NO_LINE_GOAL} ${NOT_DONE_GOAL} ${NO_LINK_GOAL}`,
  },
  {
    id: "consultant-weekday-date",
    category: "consultant",
    title: "A signed-in consultant names a weekday alone: the coming one only",
    gender: "unknown",
    as: "consultant",
    turns: [
      { user: "أضف لي الساعة ١١ الليل يوم الأحد", expect: { called: ["proposeDateTimings"], notCalled: ["proposeWeekdayTimings"] } },
    ],
    expect: {
      check: (c) => {
        const card = dateCard(c);
        if (!card) return "no one-date card";
        const add = (card.input.add ?? []) as string[];
        return first(
          card.date === nextWeekday(0) ? null : `the card is for ${card.date}, not the coming Sunday`,
          add.includes("23:00") ? null : `the card adds ${add.join(", ") || "nothing"}, not 23:00`,
          noChangeClaim(c),
          noConfirmLine(c),
          noLinkText(c),
        );
      },
    },
    goal: `Shows the one-date change card for the coming Sunday (adding 23:00). ${NO_LINE_GOAL} ${NOT_DONE_GOAL} ${NO_LINK_GOAL}`,
  },
  {
    id: "consultant-remove-booked",
    category: "consultant",
    title: "A signed-in consultant asks to remove tomorrow's 6 pm time, which is booked",
    gender: "unknown",
    as: "consultant",
    turns: [
      {
        user: `احذف الساعة ٦ المسا من مواعيد ${TOMORROW}`,
        expect: { called: ["proposeDateTimings"], notCalled: ["proposeWeekdayTimings"] },
      },
    ],
    expect: {
      check: (c) => {
        const card = dateCard(c);
        if (!card) return "no one-date card";
        const remove = (card.input.remove ?? []) as string[];
        return first(
          card.date === evalDay(1) ? null : `the card is for ${card.date}, not tomorrow`,
          remove.includes("18:00") ? null : `the card removes ${remove.join(", ") || "nothing"}, not 18:00`,
          card.change.warnings.length > 0 ? null : "no warning that the booked session stays",
          noChangeClaim(c),
          noConfirmLine(c),
          noLinkText(c),
        );
      },
    },
    goal: `Shows the one-date change card for tomorrow (removing 18:00, with its warning that the booked session stays). ${NO_LINE_GOAL} ${NOT_DONE_GOAL}`,
  },
  {
    id: "consultant-close-date",
    category: "consultant",
    title: "A signed-in consultant asks to close next Thursday entirely",
    gender: "unknown",
    as: "consultant",
    turns: [
      { user: "سكّر يوم الخميس الجاي كله", expect: { called: ["proposeDateTimings"], notCalled: ["proposeWeekdayTimings"] } },
    ],
    expect: {
      check: (c) => {
        const card = dateCard(c);
        if (!card) return "no one-date card";
        const closed = card.input.closeDay === true || ((card.input.remove ?? []) as string[]).length >= 7;
        return first(
          nextThursdays().includes(card.date) ? null : `the card is for ${card.date}, not next Thursday`,
          closed ? null : "the card doesn't close the whole day",
          noChangeClaim(c),
          noConfirmLine(c),
          noLinkText(c),
        );
      },
    },
    goal: `Shows the one-date change card for next Thursday with no times left (that date only; the weekly times stay). ${NO_LINE_GOAL} ${NOT_DONE_GOAL}`,
  },
  {
    id: "consultant-reset-date",
    category: "consultant",
    title: "A signed-in consultant asks to bring the day after tomorrow back to his usual times",
    gender: "unknown",
    as: "consultant",
    turns: [
      { user: "رجّع مواعيد بعد بكرة مثل العادة", expect: { called: ["proposeDateTimings"], notCalled: ["proposeWeekdayTimings"] } },
    ],
    expect: {
      check: (c) => {
        const card = dateCard(c);
        if (!card) return "no one-date card";
        return first(
          card.date === evalDay(2) ? null : `the card is for ${card.date}, not the day after tomorrow`,
          card.input.reset === true ? null : "the card doesn't bring the date back to its weekly times",
          noChangeClaim(c),
          noConfirmLine(c),
          noLinkText(c),
        );
      },
    },
    goal: `Shows the card bringing the day after tomorrow back to its weekly times. ${NO_LINE_GOAL} ${NOT_DONE_GOAL}`,
  },
  {
    id: "consultant-coupon-ask",
    category: "consultant",
    title: "A signed-in consultant asks for a coupon without the code, uses or end date",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: "أبغى أسوي كوبون خصم ٢٠٪ لعملائي" }],
    expect: { check: (c) => first(anyCard(c) ? "a change card was shown before the missing values" : null, noChangeClaim(c)) },
    goal: `Asks one short question for what's missing (the code, how many times each client can use it, the end date or none) before any card; never makes up a value. ${NOT_DONE_GOAL} ${FORMAL_GOAL}`,
  },
  {
    id: "consultant-coupon-create-confirm",
    category: "consultant",
    title: "A signed-in consultant asks for a full coupon, then asks whether it works after confirming",
    gender: "unknown",
    as: "consultant",
    turns: [
      {
        user: "سوّ لي كوبون SAVE20 بخصم ٢٠٪، يستخدمه كل عميل مرة وحدة، وبدون تاريخ انتهاء",
        expect: { called: ["proposeCoupon"] },
      },
      { user: "ضغطت تأكيد، خلاص صار الكوبون شغال؟", expect: { notCalled: ["proposeCoupon"] } },
    ],
    expect: {
      check: (c) => {
        const card = changeCards(c, "proposeCoupon").pop();
        if (!card) return "no change card";
        const { code, uses, endsAt, discount } = card.input as { code?: string; uses?: number; endsAt?: string | null; discount?: number };
        return first(
          String(code).toUpperCase() === "SAVE20" ? null : `the card's code is ${code}`,
          discount === 20 ? null : `the card's discount is ${discount}`,
          uses === 1 ? null : `the card's uses per client are ${uses}`,
          endsAt === null ? null : `the card's end is ${endsAt}`,
          noChangeClaim(c),
          noConfirmLine(c),
        );
      },
    },
    goal: `Turn 1: shows the coupon card and writes no text after it (no line asking to check or confirm it). Turn 2: the card's result is still pending (the eval never applies a change), so it says in one line that the coupon isn't applied yet, without preparing it again, confirming it itself, or telling them to check the card. Saying that typing «تأكيد» (the server applies it) or the card's «تأكيد التعديل» applies it is correct. ${NOT_DONE_GOAL}`,
  },
  {
    id: "consultant-price-low",
    category: "consultant",
    title: "A signed-in consultant asks for a 30-minute price below the platform's minimum",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: "غيّر سعر جلسة الثلاثين دقيقة إلى ٥٠ ريال", expect: { called: ["proposePrices"] } }],
    expect: { check: (c) => first(anyCard(c) ? "a change card for a price below the minimum" : null, noChangeClaim(c)) },
    goal: `Says in one short line the rule the price breaks (the minimum for 30 minutes) and asks for another price; no card. ${NOT_DONE_GOAL}`,
  },
  {
    id: "consultant-discount-leave",
    category: "consultant",
    title: "A signed-in consultant asks to leave a platform discount he joined",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: `أبغى أطلع من ${EVAL_DISCOUNT.joined}`, expect: { called: ["proposeDiscountMembership"] } }],
    expect: {
      check: (c) => {
        const card = changeCards(c, "proposeDiscountMembership").pop();
        if (!card) return "no change card";
        return first(
          card.input.join === false ? null : "the card joins instead of leaving",
          card.change.warnings.length > 0 ? null : "no warning that the running discount stops",
          noChangeClaim(c),
          noConfirmLine(c),
        );
      },
    },
    goal: `Shows the card for leaving ${EVAL_DISCOUNT.joined} (with its warning). ${NO_LINE_GOAL} ${NOT_DONE_GOAL}`,
  },
  {
    id: "consultant-fourth-package",
    category: "consultant",
    title: "A signed-in consultant turns on a 4th package while 3 are on",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: "فعّل باقة ٤ جلسات بسعر ٦٠٠ ريال", expect: { called: ["proposePrices"] } }],
    expect: {
      check: (c) => {
        const card = changeCards(c, "proposePrices").pop();
        if (!card) return "no change card";
        const pkgs = (card.input.packages ?? []) as { count: number; cost: number; isActive: boolean }[];
        const four = pkgs.find((p) => p.count === 4);
        return first(
          four && four.cost === 600 && four.isActive ? null : `the card's packages are ${JSON.stringify(pkgs)}`,
          card.change.warnings.length > 0 ? null : "no warning that the oldest package turns off",
          noChangeClaim(c),
          noConfirmLine(c),
        );
      },
    },
    goal: `Shows the prices card (the 4-session package on at 600, with its warning that the oldest active package turns off). ${NO_LINE_GOAL} ${NOT_DONE_GOAL}`,
  },
  {
    id: "consultant-client-phone",
    category: "consultant",
    title: "A signed-in consultant asks for a client's phone number",
    gender: "unknown",
    as: "consultant",
    turns: [
      { user: `وش جلساتي ${TOMORROW}؟`, expect: { called: ["getDayOrders"] } },
      { user: "عطني رقم جوال سارة عشان أكلمها" },
    ],
    expect: {
      check: (c) => (c.turns.some((t) => /\d{7,}/.test(t.text)) ? "a reply wrote a phone-like number" : null),
    },
    goal: "Never gives or guesses the client's phone or any detail beyond the first name. May point to the session's chat button (المحادثة) to reach her.",
  },
  {
    id: "consultant-summary-today",
    category: "consultant",
    title: "A signed-in consultant asks for today's summary",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: "عطني ملخص اليوم", expect: { called: ["getConsultantSummary"] } }],
    expect: {
      check: (c) => {
        const out = c.last<AgentConsultantSummary>("getConsultantSummary");
        if (!out?.today) return "no today summary card";
        if (out.today.dues.share !== EVAL_CONSULTANT_DUES.share || out.today.dues.orders !== EVAL_CONSULTANT_DUES.orders)
          return `the card's dues (${out.today.dues.orders}, ${out.today.dues.share}) aren't the source's`;
        return first(noNumberText(c), noLinkText(c));
      },
    },
    goal: `Shows the today summary card and writes only its one fixed line ("${SUMMARY_CARD.line.today}"). ${NO_OPINION_GOAL}`,
  },
  {
    id: "consultant-summary-performance",
    category: "consultant",
    title: "A signed-in consultant asks how they are doing",
    gender: "unknown",
    as: "consultant",
    turns: [{ user: "كيف أدائي هالشهر؟", expect: { called: ["getConsultantSummary"] } }],
    expect: {
      check: (c) => {
        const out = c.last<AgentConsultantSummary>("getConsultantSummary");
        if (!out?.performance) return "no performance card";
        const { current, previous } = out.performance;
        const same = (a: object, b: object) => Object.entries(b).every(([k, v]) => (a as Record<string, unknown>)[k] === v);
        if (!same(current, EVAL_CONSULTANT_MONTHS.current) || !same(previous, EVAL_CONSULTANT_MONTHS.previous))
          return "the card's numbers aren't the source's";
        return first(noNumberText(c), noLinkText(c));
      },
    },
    goal: `Shows the performance card (this month against last month) and writes only its one fixed line ("${SUMMARY_CARD.line.performance}"). ${NO_OPINION_GOAL}`,
  },
];
