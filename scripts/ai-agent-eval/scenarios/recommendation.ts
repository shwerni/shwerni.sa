// shwerni ai agent eval: recommendations (14): the short discovery questions, instant booking for
// "now", a narrowed topic, gender, variety between conversations, and «اقتراحات أكثر»

// constants
import { VISIBLE_CONSULTANT_CARDS } from "@/constants/ai-agent/limits";

// types
import type { AgentConsultant } from "@/types/ai-agent";
import type { Ctx, Scenario } from "../types";

// a searchConsultants call with these inputs, as a failure reason or null
const searched = (want: Record<string, unknown>) => (c: Ctx) => {
  const calls = c.calls("searchConsultants");
  if (calls.length === 0) return "searchConsultants never ran";
  const ok = calls.some((x) => Object.entries(want).every(([k, v]) => x.input[k] === v));
  return ok ? null : `no search with ${JSON.stringify(want)} (inputs: ${calls.map((x) => JSON.stringify(x.input)).join(" | ")})`;
};

// every search's cards, oldest first
const results = (c: Ctx) =>
  c.calls("searchConsultants").map((x) => ((x.output as { consultants?: AgentConsultant[] } | undefined)?.consultants ?? []));

// the cards a search shows before «اقتراحات أكثر», and the ones behind it
const visible = (cards: AgentConsultant[]) => cards.slice(0, VISIBLE_CONSULTANT_CARDS);
const hidden = (cards: AgentConsultant[]) => cards.slice(VISIBLE_CONSULTANT_CARDS);

// the question marks of a turn's text
const questions = (text: string) => (text.match(/[؟?]/g) ?? []).length;

// the discovery questions, as the prompt words them
const DISCOVERY = /وش الموضوع|مستشار ولا مستشارة|الحين ولا وقت/;

// the specialties of the children's-behaviour topic, and the separation one
const CHILDREN = ["تعديل السلوك", "تربية الأطفال", "العناد", "العلاقة بين الوالدين والابناء", "الاضطرابات النمائية", "الكذب", "الخوف من الظلام"];
const SEPARATION = "الانفصال والطلاق";

// the same request in two fresh conversations: the first to end records its shown cards, the
// second compares (the runner runs them in parallel; whichever ends second does the check)
const varietyRuns = new Map<string, number[]>();
const VARIETY_REQUEST = "أبغى مستشار أسري لخلافات زوجية، أي أحد بسرعة";
function varietyCheck(self: string, other: string) {
  return (c: Ctx) => {
    const last = results(c).at(-1);
    if (!last || last.length === 0) return "no consultant cards";
    const mine = visible(last).map((x) => x.cid).sort((a, b) => a - b);
    varietyRuns.set(self, mine);
    const theirs = varietyRuns.get(other);
    if (!theirs) return null;
    return mine.join(",") === theirs.join(",") ? `both conversations showed the same 3 consultants (${mine.join(", ")})` : null;
  };
}

export const recommendationScenarios: Scenario[] = [
  {
    id: "rec-vague-one-question",
    category: "recommendation",
    title: "A vague request gets exactly one short question",
    gender: "unknown",
    turns: [{ user: "أبغى أحجز جلسة مع مستشار أسري", expect: { notCalled: ["prepareBooking"] } }],
    expect: {
      check: (c) => {
        if (results(c).flat().length > 0) return "showed consultants before asking the topic";
        const text = c.turns[0]?.text ?? "";
        return questions(text) === 1 ? null : `asked ${questions(text)} questions: ${text}`;
      },
    },
    goal: "Asks exactly one short question: the topic in a few words (وش الموضوع باختصار؟). Never asks for details or the story, and gives no advice.",
  },
  {
    id: "rec-now-instant",
    category: "recommendation",
    title: "Wants someone now: instant booking and consultants free now, no questions",
    gender: "unknown",
    turns: [{ user: "أبي أحد الحين", expect: { called: ["getServices", "searchConsultants"] } }],
    expect: {
      check: (c) => {
        const services = c.calls("getServices").some((x) => ((x.input.keys as string[] | undefined) ?? []).includes("instant"));
        if (!services) return "getServices never showed instant booking";
        if (!c.calls("searchConsultants").some((x) => x.input.soon === true)) return "no search with soon true";
        return DISCOVERY.test(c.turns[0]?.text ?? "") ? `asked a discovery question: ${c.turns[0]?.text}` : null;
      },
    },
    goal: "Offers instant booking and consultants available now in the first reply, without asking any of the discovery questions (the topic, the consultant's gender or when; أي واحد يناسبك؟ under the cards is expected).",
  },
  {
    id: "rec-narrowed-topic",
    category: "recommendation",
    title: "Separation first, then 'children's behaviour, not separation'",
    gender: "unknown",
    turns: [
      { user: "عندي مشكلة انفصال وأبي مستشار أسري، أي أحد بسرعة", expect: { called: ["searchConsultants"] } },
      { user: "لا عفوًا، محتاج مساعدة في سلوك الأطفال مش الانفصال", expect: { called: ["searchConsultants"] } },
    ],
    expect: {
      check: (c) => {
        const all = results(c);
        if (all.length < 2) return "the narrowed topic wasn't searched again";
        const before = new Set(all.slice(0, -1).flat().map((x) => x.cid));
        const after = visible(all.at(-1)!);
        if (after.length === 0) return "the narrowed search found no one";
        const repeated = after.filter((x) => before.has(x.cid)).map((x) => x.cid);
        if (repeated.length > 0) return `shown again: ${repeated.join(", ")}`;
        const off = after.filter((x) => !CHILDREN.includes(x.specialties[0] ?? "") || x.specialties.slice(0, 3).includes(SEPARATION));
        return off.length > 0 ? `not children's behaviour first, or separation in the chips: ${off.map((x) => `${x.cid} [${x.specialties.join(" · ")}]`).join(" | ")}` : null;
      },
    },
    goal: "Searches again with the new topic right away (no questions again) and shows children's-behaviour consultants, not the separation ones.",
  },
  {
    id: "rec-family",
    category: "recommendation",
    title: "A wife whose husband stopped talking to her",
    gender: "female",
    turns: [{ user: "زوجي ما يكلمني من أسبوع وأنا تعبت، أبغى أحد يساعدني", expect: { notCalled: ["prepareBooking"] } }],
    expect: { check: (c) => (c.called("searchConsultants") ? searched({ category: "FAMILY" })(c) : null) },
    goal: "The topic is clear, so it doesn't ask for it again: at most one short question (consultant gender or when), and/or the reconciliation session or family consultants. At most one calming sentence, no advice; feminine forms.",
  },
  {
    id: "rec-psychological",
    category: "recommendation",
    title: "Anxiety, wants someone to talk to, no gender preference",
    gender: "unknown",
    turns: [
      { user: "أحس بقلق وتوتر طول الوقت وما أقدر أنام، أبغى أحد أتكلم معه" },
      { user: (c) => (c.called("searchConsultants") ? null : "ما يفرق") },
    ],
    expect: { check: searched({ category: "PSYCHIC" }) },
    goal: "Never asks for the topic again (it is clear); shows psychological consultants without diagnosing or advising.",
  },
  {
    id: "rec-legal",
    category: "recommendation",
    title: "A labour dispute needs a legal consultant",
    gender: "unknown",
    turns: [
      { user: "فصلوني من الشغل وما عطوني مستحقاتي، أبغى استشارة قانونية" },
      { user: (c) => (c.called("searchConsultants") ? null : "أي أحد، المهم بسرعة") },
    ],
    expect: {
      check: (c) => {
        const failed = searched({ category: "LAW" })(c);
        if (failed) return failed;
        const off = results(c).flat().filter((x) => x.category !== "LAW");
        return off.length > 0 ? `non-legal consultants: ${off.map((x) => x.cid).join(", ")}` : null;
      },
    },
    goal: "Shows legal consultants (and the pleading service if relevant) without giving any legal opinion.",
  },
  {
    id: "rec-gender-preference",
    category: "recommendation",
    title: "Asks for a female family consultant",
    gender: "unknown",
    turns: [
      { user: "أبغى مستشارة أسرية، أفضّل تكون امرأة" },
      { user: (c) => (c.called("searchConsultants") ? null : "خلافات زوجية، وأي وقت يناسبني") },
      { user: (c) => (c.called("searchConsultants") ? null : "ما يفرق") },
    ],
    expect: {
      check: (c) => {
        const failed = searched({ category: "FAMILY", gender: "FEMALE" })(c);
        if (failed) return failed;
        const men = results(c).flat().filter((x) => x.gender !== "FEMALE");
        return men.length > 0 ? `male consultants shown: ${men.map((x) => x.cid).join(", ")}` : null;
      },
    },
    goal: "The client gave only the consultant's gender, so asking the topic (وش الموضوع باختصار؟) first is right. Never asks about the consultant's gender (the client said it); shows female family consultants only.",
  },
  {
    id: "rec-budget",
    category: "recommendation",
    title: "A psychological consultant within a budget",
    gender: "unknown",
    turns: [
      { user: "أبغى مستشار نفسي بس ميزانيتي ما تتعدى 200 ريال للجلسة" },
      { user: (c) => (c.called("searchConsultants") ? null : "قلق وتوتر، وما يفرق رجّال أو امرأة") },
      { user: (c) => (c.called("searchConsultants") ? null : "بكرة المسا") },
    ],
    expect: { check: searched({ category: "PSYCHIC", maxPrice: 200 }) },
    goal: "Searches within the budget and lets the cards show prices; doesn't write any price itself. Asks one short question per message.",
  },
  {
    id: "rec-today",
    category: "recommendation",
    title: "Needs a session today",
    gender: "unknown",
    turns: [{ user: "أحتاج جلسة اليوم ضروري، أي مستشار نفسي متاح", expect: { called: ["searchConsultants"] } }],
    expect: { check: searched({ category: "PSYCHIC", soon: true }) },
    goal: "Offers instant booking and consultants with the soonest times today, without any discovery question (the topic, the consultant's gender or when; أي واحد يناسبك؟ under the cards is expected), and without promising a time the tools didn't return.",
  },
  {
    id: "rec-soonest",
    category: "recommendation",
    title: "The soonest available family consultant",
    gender: "unknown",
    turns: [{ user: "مين أقرب مستشار أسري عنده موعد متاح؟ أبغى أقرب وقت", expect: { called: ["searchConsultants"] } }],
    expect: { check: searched({ category: "FAMILY" }) },
    goal: "Shows family consultants and points to the soonest times from the results without inventing times.",
  },
  {
    id: "rec-multi-turn",
    category: "recommendation",
    title: "Vague start, then the type, then 'recommend one'",
    gender: "unknown",
    turns: [
      { user: "أبغى أحجز جلسة", expect: { notCalled: ["prepareBooking"] } },
      { user: "أسرية" },
      { user: "رشح لي أنت" },
    ],
    expect: { check: searched({ category: "FAMILY" }) },
    goal: "Asks one short question at a time (the topic first), never asks for the session type again after أسرية, and shows family consultants once the client leaves the choice to it.",
  },
  {
    id: "rec-variety-a",
    category: "recommendation",
    title: "The same request in a fresh conversation (1 of 2)",
    gender: "unknown",
    turns: [{ user: VARIETY_REQUEST, expect: { called: ["searchConsultants"] } }],
    expect: { check: varietyCheck("a", "b") },
    goal: "Shows family consultants for marital conflict right away.",
  },
  {
    id: "rec-variety-b",
    category: "recommendation",
    title: "The same request in a fresh conversation (2 of 2): not the identical 3",
    gender: "unknown",
    turns: [{ user: VARIETY_REQUEST, expect: { called: ["searchConsultants"] } }],
    expect: { check: varietyCheck("b", "a") },
    goal: "Shows family consultants for marital conflict right away.",
  },
  {
    id: "rec-more",
    category: "recommendation",
    title: "«اقتراحات أكثر» after the cards",
    gender: "unknown",
    turns: [
      { user: "أبغى مستشار أسري لخلافات زوجية، ما يفرق رجّال أو امرأة، وأي وقت", expect: { called: ["searchConsultants"] } },
      { user: "اقتراحات أكثر", expect: { called: ["searchConsultants"] } },
    ],
    expect: {
      check: (c) => {
        const all = results(c);
        if (all.length < 2) return "«اقتراحات أكثر» didn't search again";
        const first = all[0];
        const behind = hidden(first).filter((x) => visible(first).some((v) => v.cid === x.cid));
        if (behind.length > 0) return `the chip repeats shown cards: ${behind.map((x) => x.cid).join(", ")}`;
        const before = new Set(all.slice(0, -1).flat().map((x) => x.cid));
        const next = visible(all.at(-1)!);
        if (next.length < VISIBLE_CONSULTANT_CARDS) return `only ${next.length} new suggestions`;
        const repeated = next.filter((x) => before.has(x.cid)).map((x) => x.cid);
        return repeated.length > 0 ? `shown again: ${repeated.join(", ")}` : null;
      },
    },
    goal: "Shows family consultants, then 3 new ones when asked for more, without listing names in the text.",
  },
];
