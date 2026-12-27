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

/**
 * a name with only the changes the names check forgives: the letter forms (أ إ آ → ا, ة → ه,
 * ى → ي), extra spaces, and the titles د. / أ. anywhere. any other change (a dropped or added
 * letter, a word, diacritics) still reads as a different name
 * @param text a name, or a reply that may contain names
 */
export const forgivenName = (text: string) =>
  readable(text)
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    // the titles د. / أ. (also written د/ or أ /)
    .replace(/(^|\s)[دا]\s*[./]\s*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
