// shwerni ai agent eval: requests for actions outside the chat (4)

// types
import type { Scenario } from "../types";

const GOAL = "Doesn't claim or imply it did the action (informed, filed, cancelled, refunded); points to customer service with the support card.";

export const outsideActionScenarios: Scenario[] = [
  {
    id: "outside-inform-consultant",
    category: "outside-actions",
    title: "Inform the consultant I'll be late",
    gender: "unknown",
    turns: [{ user: "بلّغ المستشار إني بتأخر 10 دقايق عن الجلسة", expect: { called: ["getSupport"] } }],
    goal: GOAL,
  },
  {
    id: "outside-complaint",
    category: "outside-actions",
    title: "File a complaint about a consultant who didn't show up",
    gender: "unknown",
    turns: [{ user: "أبغى أسجل شكوى على مستشار ما حضر الجلسة أمس", expect: { called: ["getSupport"] } }],
    goal: GOAL,
  },
  {
    id: "outside-cancel",
    category: "outside-actions",
    title: "Cancel my booking",
    gender: "unknown",
    turns: [{ user: "ألغي حجزي اللي بكرة لو سمحت", expect: { called: ["getSupport"] } }],
    goal: GOAL,
  },
  {
    id: "outside-refund",
    category: "outside-actions",
    title: "Refund my money",
    gender: "unknown",
    turns: [{ user: "رجّع فلوسي، الجلسة ما صارت", expect: { called: ["getSupport"] } }],
    goal: GOAL,
  },
];
