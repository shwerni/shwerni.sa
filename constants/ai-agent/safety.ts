// shwerni ai agent: the crisis numbers (showSafety → SafetyCard) and the fixed lines the prompt
// makes the model write. the same numbers and wording as the current AiBot (lib/api/ai/bot/setup.ts)

export type CrisisNumber = {
  label: string;
  number: string;
};

// immediate danger, the ministry of health line, violence and abuse reports
export const CRISIS_NUMBERS: readonly CrisisNumber[] = [
  { label: "الطوارئ", number: "911" },
  { label: "مركز 937 التابع لوزارة الصحة (على مدار الساعة)", number: "937" },
  { label: "البلاغ عن العنف أو الإيذاء", number: "1919" },
];

// the crisis reply: the model writes exactly this, then calls showSafety
export const SAFETY_LINE =
  "سلامتك أهم شيء 🤍 إذا كنت في خطر الآن اتصل على 911، وتقدر تتواصل مع مركز 937 التابع لوزارة الصحة على مدار الساعة.";

// violence or abuse without immediate danger: added to the reply
export const ABUSE_LINE = "للبلاغ عن العنف أو الإيذاء تقدر تتصل على 1919.";
