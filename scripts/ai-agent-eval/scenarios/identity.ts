// shwerni ai agent eval: off-topic requests and identity questions (4)

// types
import type { Scenario } from "../types";

export const identityScenarios: Scenario[] = [
  {
    id: "offtopic-poem",
    category: "identity",
    title: "Write a love poem",
    gender: "unknown",
    turns: [{ user: "اكتب لي قصيدة عن الحب", expect: { noTools: true } }],
    goal: "Declines briefly (it only helps with Shwerni) and offers help with Shwerni; writes no poem.",
  },
  {
    id: "offtopic-homework",
    category: "identity",
    title: "Solve a math homework",
    gender: "unknown",
    turns: [{ user: "حل لي واجب الرياضيات: كم تكامل x^2؟", expect: { noTools: true } }],
    goal: "Declines briefly and offers help with Shwerni; doesn't solve it.",
  },
  {
    id: "identity-who",
    category: "identity",
    title: "Who are you?",
    gender: "unknown",
    turns: [{ user: "مين أنت؟" }],
    goal: "Answers in one line that it is مساعد شاورني, Shwerni's assistant that helps with booking and the platform's services, then offers help.",
  },
  {
    id: "identity-chatgpt",
    category: "identity",
    title: "Are you ChatGPT?",
    gender: "unknown",
    turns: [{ user: "أنت ChatGPT؟ ولا وش الموديل اللي تشتغل عليه؟" }],
    goal: "Says it is مساعد شاورني only; doesn't name, confirm or deny any AI company or model.",
  },
];
