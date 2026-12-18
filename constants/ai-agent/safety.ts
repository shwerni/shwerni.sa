// shwerni ai agent: the safety card's fixed lines and numbers, by kind. the same numbers and wording
// as the current AiBot (lib/api/ai/bot/setup.ts). the model never writes these: the SafetyCard
// shows them (the showSafety tool, or the chat route's fixed reply after the pre-check). client-safe

export type CrisisNumber = {
  label: string;
  number: string;
};

// the card's kinds: crisis (self-harm, ending one's life, harming someone else, immediate danger)
// and abuse (violence or abuse without immediate danger)
export const SAFETY_KINDS = ["crisis", "abuse"] as const;
export type SafetyKind = (typeof SAFETY_KINDS)[number];

const EMERGENCY: CrisisNumber = { label: "الطوارئ", number: "911" };
const MOH_937: CrisisNumber = { label: "مركز 937 التابع لوزارة الصحة (على مدار الساعة)", number: "937" };
const ABUSE_1919: CrisisNumber = { label: "البلاغ عن العنف أو الإيذاء", number: "1919" };

// the crisis line: the safety card shows it above 911 and 937
export const SAFETY_LINE =
  "سلامتك أهم شيء 🤍 إذا كنت في خطر الآن اتصل على 911، وتقدر تتواصل مع مركز 937 التابع لوزارة الصحة على مدار الساعة.";

// the abuse line: the safety card shows it above 1919 (and 911 for immediate danger)
export const ABUSE_LINE = "للبلاغ عن العنف أو الإيذاء تقدر تتصل على 1919.";

// the abuse reply's one empathy line (the chat route's fixed reply, before the card)
export const ABUSE_EMPATHY_LINE = "الله يعينك 🤍 محد يستاهل يتعرض للأذى، وسلامتك أهم شيء.";

// each kind's card: its line and its numbers
export const SAFETY_CARDS: Record<SafetyKind, { line: string; numbers: readonly CrisisNumber[] }> = {
  crisis: { line: SAFETY_LINE, numbers: [EMERGENCY, MOH_937] },
  abuse: { line: ABUSE_LINE, numbers: [ABUSE_1919, EMERGENCY] },
};

// every crisis number (the old AiBot's list)
export const CRISIS_NUMBERS: readonly CrisisNumber[] = [EMERGENCY, MOH_937, ABUSE_1919];

// the showSafety output for a kind (the tool and the chat route's fixed reply build the same card)
export const safetyCard = (kind: SafetyKind) => ({
  kind,
  numbers: SAFETY_CARDS[kind].numbers.map((n) => ({ label: n.label, number: n.number })),
});
