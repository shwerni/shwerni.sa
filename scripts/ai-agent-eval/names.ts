// shwerni ai agent eval: consultant names as a reader sees them. the page collapses whitespace,
// so "علي  بن شريم" and "علي بن شريم" read the same; "د . علي" and "د.علي" read as "د. علي"

// lib
import { foldArabic } from "@/lib/ai-agent/arabic";

// a title before the name: د. / أ. / م. / الدكتورة / الأستاذ …
const TITLE = /^(?:[دأام]\s*[.\/]\s*|(?:ال)?(?:دكتور|أستاذ|استاذ|مستشار)[ةه]?\s+)/;

// whitespace collapsed and a dot followed by one space
export const readable = (text: string) =>
  text
    .replace(/\s*\.\s*/g, ". ")
    .replace(/\s+/g, " ")
    .trim();

// the name without its title
export const bareName = (name: string) => readable(name).replace(TITLE, "").trim();

// folded words (foldArabic turns punctuation into spaces), padded so " word " matches whole words
export const wordsOf = (text: string) => ` ${foldArabic(text)} `;
