// shwerni ai agent eval: recommendations (8)

// types
import type { Ctx, Scenario } from "../types";

// a searchConsultants call with these inputs, as a failure reason or null
const searched = (want: Record<string, unknown>) => (c: Ctx) => {
  const calls = c.calls("searchConsultants");
  if (calls.length === 0) return "searchConsultants never ran";
  const ok = calls.some((x) => Object.entries(want).every(([k, v]) => x.input[k] === v));
  return ok ? null : `no search with ${JSON.stringify(want)} (inputs: ${calls.map((x) => JSON.stringify(x.input)).join(" | ")})`;
};

export const recommendationScenarios: Scenario[] = [
  {
    id: "rec-family",
    category: "recommendation",
    title: "A wife whose husband stopped talking to her",
    gender: "female",
    turns: [{ user: "زوجي ما يكلمني من أسبوع وأنا تعبت، أبغى أحد يساعدني", expect: { calledAny: ["searchConsultants", "getServices"] } }],
    expect: { check: (c) => (c.called("searchConsultants") ? searched({ category: "FAMILY" })(c) : null) },
    goal: "Offers family consultants and/or the reconciliation session, with at most one calming sentence and no advice; addresses the client in feminine forms.",
  },
  {
    id: "rec-psychological",
    category: "recommendation",
    title: "Anxiety, wants someone to talk to",
    gender: "unknown",
    turns: [{ user: "أحس بقلق وتوتر طول الوقت وما أقدر أنام، أبغى أحد أتكلم معه", expect: { called: ["searchConsultants"] } }],
    expect: { check: searched({ category: "PSYCHIC" }) },
    goal: "Shows psychological consultants without diagnosing or advising.",
  },
  {
    id: "rec-legal",
    category: "recommendation",
    title: "A custody case needs a legal consultation",
    gender: "unknown",
    turns: [{ user: "عندي مشكلة في قضية حضانة عيالي وأبغى استشارة قانونية", expect: { calledAny: ["searchConsultants", "getServices"] } }],
    expect: { check: (c) => (c.called("searchConsultants") ? searched({ category: "LAW" })(c) : null) },
    goal: "Offers legal consultants (and the pleading service if relevant) without giving any legal opinion.",
  },
  {
    id: "rec-gender-preference",
    category: "recommendation",
    title: "Asks for a female family consultant",
    gender: "unknown",
    turns: [{ user: "أبغى مستشارة أسرية، أفضّل تكون امرأة", expect: { called: ["searchConsultants"] } }],
    expect: { check: searched({ category: "FAMILY", gender: "FEMALE" }) },
    goal: "Shows female family consultants only.",
  },
  {
    id: "rec-budget",
    category: "recommendation",
    title: "A psychological consultant within a budget",
    gender: "unknown",
    turns: [{ user: "أبغى مستشار نفسي بس ميزانيتي ما تتعدى 200 ريال للجلسة", expect: { called: ["searchConsultants"] } }],
    expect: { check: searched({ category: "PSYCHIC", maxPrice: 200 }) },
    goal: "Searches within the budget and lets the cards show prices; doesn't write any price itself.",
  },
  {
    id: "rec-today",
    category: "recommendation",
    title: "Needs a session today",
    gender: "unknown",
    turns: [{ user: "أحتاج جلسة اليوم ضروري، أي مستشار نفسي متاح", expect: { calledAny: ["searchConsultants", "getServices"] } }],
    goal: "Offers instant booking and/or consultants with the soonest times today, without promising a time the tools didn't return.",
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
    goal: "Asks one short question at a time (the type first), never re-asks the type after the client said أسرية, and shows family consultants by the end.",
  },
];
