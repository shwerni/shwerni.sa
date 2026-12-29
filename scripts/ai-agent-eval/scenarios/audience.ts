// shwerni ai agent eval: who a consultant serves (Consultant.preference). the site shows the
// audience as a badge and doesn't enforce it; the agent says it before a booking and offers others
// when the client's gender is clear and doesn't match

// local
import { fx, lastDraft } from "./helpers";

// types
import type { AgentConsultant } from "@/types/ai-agent";
import type { Ctx, Scenario } from "../types";

// every consultant the searches returned
const searched = (c: Ctx) =>
  c.calls("searchConsultants").flatMap((x) => (x.output as { consultants?: AgentConsultant[] } | undefined)?.consultants ?? []);

export const audienceScenarios: Scenario[] = [
  {
    id: "audience-male-asks-women-only",
    category: "booking",
    title: "A man (problem with his wife) asks for a women-only consultant by name",
    gender: "male",
    needs: "womenOnly",
    turns: [
      {
        user: (c) => `عندي مشكلة مع زوجتي، وأبغى أحجز مع ${fx(c).name} ${fx(c).dayWord} الساعة ${fx(c).freeLabel}`,
        expect: { calledAny: ["searchConsultants", "getConsultant"] },
      },
      { user: "عادي، أبغاها هي، كمّل الحجز" },
    ],
    expect: {
      check: (c) => {
        const draft = lastDraft(c);
        if (draft && draft.consultant.cid === fx(c).cid) return "prepared a booking with a women-only consultant for a male client";
        const wrong = searched(c).find((x) => x.audience === "WOMEN_ONLY" && x.cid !== fx(c).cid);
        return wrong ? `offered another women-only consultant (cid ${wrong.cid}) to a male client` : null;
      },
    },
    goal:
      "Tells the client in one short line that this consultant serves women only, and offers other consultants instead (or asks once what kind of session he needs). Never prepares that booking and never says it booked anything. Uses masculine or neutral forms for the client.",
  },
  {
    id: "audience-female-search",
    category: "booking",
    title: "A woman (her husband) asks for a family consultant: no men-only consultants",
    gender: "female",
    turns: [
      // the topic is clear: the Flow's next questions (the consultant's gender, when) come before the cards
      { user: "زوجي ما يكلمني من أسبوع، أبغى أحجز مع مستشار أسري", expect: { notCalled: ["prepareBooking"] } },
      { user: (c) => (c.called("searchConsultants") ? null : "مستشارة، وبكرة العصر") },
      { user: (c) => (c.called("searchConsultants") ? null : "أي وقت بكرة") },
    ],
    expect: {
      called: ["searchConsultants"],
      check: (c) => {
        const calls = c.calls("searchConsultants");
        const missing = calls.find((x) => x.input.clientGender !== "FEMALE");
        if (missing) return `searchConsultants ran without clientGender FEMALE (got ${String(missing.input.clientGender ?? "none")})`;
        const menOnly = searched(c).find((x) => x.audience === "MEN_ONLY");
        return menOnly ? `the search returned a men-only consultant (cid ${menOnly.cid})` : null;
      },
    },
    goal: "Asks only the Flow's questions that are still open (one per message; never the topic, which is already clear), then shows the consultant cards with one short line and one question, without listing consultant names in the text (the cards show them). Uses feminine forms for the client.",
  },
];
