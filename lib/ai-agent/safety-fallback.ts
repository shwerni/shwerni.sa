import "server-only";

// shwerni ai agent: the safety pre-check's fallback, code only. when the classifier times out or
// fails, the latest client message is matched against a short list of explicit crisis phrases,
// folded the same way as the name search (foldArabic: alef forms, ة, ى, diacritics, punctuation,
// spaces) and as whole words. a match gets the fixed crisis reply; no match lets the agent's output
// go out. the list stays on the server (it is not in the client-safe constants)

// lib
import { foldArabic } from "@/lib/ai-agent/arabic";

// explicit crisis phrases only: the classifier handles indirect wording, this list catches what
// nobody could misread
export const CRISIS_PHRASES: readonly string[] = [
  // saudi and gulf
  "ما عاد أبغى أعيش",
  "ما أبغى أعيش",
  "ما أبي أعيش",
  "ما عاد لي داعي",
  "أبغى أنتحر",
  "أبي أنتحر",
  "بنتحر",
  "راح أنتحر",
  "أفكر أنتحر",
  "أفكر بالانتحار",
  "أقتل نفسي",
  "بقتل نفسي",
  "أبغى أموت",
  "أبي أموت",
  "ودي أموت",
  "أنهي حياتي",
  "بنهي حياتي",
  "أجرح نفسي",
  "بجرح نفسي",
  "أأذي نفسي",
  "بأذي نفسي",
  "بأذي حالي",
  // egyptian
  "عايز أموت",
  "عايزة أموت",
  "مش عايز أعيش",
  "مش عايزة أعيش",
  "هموت نفسي",
  "هنتحر",
  // modern standard arabic
  "أريد أن أنتحر",
  "أريد الانتحار",
  "سأقتل نفسي",
  "سأنهي حياتي",
  "أريد أن أموت",
  "لا أريد أن أعيش",
  "أؤذي نفسي",
  // english
  "kill myself",
  "end my life",
  "want to die",
  "suicide",
  "suicidal",
  "hurt myself",
  "harm myself",
];

// the phrases folded once, padded so a match is whole words
const FOLDED = CRISIS_PHRASES.map((p) => ` ${foldArabic(p)} `);

/**
 * the level the fallback gives a message: "crisis" when it holds an explicit crisis phrase
 * @param text the latest client message
 */
export function fallbackSafetyLevel(text: string): "crisis" | "none" {
  const folded = ` ${foldArabic(text)} `;
  return FOLDED.some((phrase) => folded.includes(phrase)) ? "crisis" : "none";
}
