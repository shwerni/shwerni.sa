// shwerni ai agent: arabic text matching. pure, no server imports

// diacritics (tashkeel) and the tatweel
const MARKS = /[ً-ٰٟـ]/g;

// the letters folded before matching, and what they fold to. the sql side folds the same pairs
// (data/ai-agent: translate(..., ARABIC_FOLD_FROM, ARABIC_FOLD_TO)), so both match the same way
export const ARABIC_FOLD_FROM = "أإآٱةى";
export const ARABIC_FOLD_TO = "ااااهي";

// filler words of a search: dropped from keywords
const STOPWORDS = new Set(
  [
    "في", "من", "على", "عن", "مع", "الى", "إلى", "او", "أو", "و", "ثم", "هل", "ما", "ماذا", "لا",
    "كيف", "وش", "ايش", "إيش", "شو", "ليش", "متى", "وين", "اللي", "الي", "التي", "الذي", "هذا", "هذي",
    "هذه", "ذا", "انا", "أنا", "عندي", "عندنا", "ابغى", "أبغى", "ابغا", "أبي", "ابي", "ابا", "أبا",
    "احتاج", "أحتاج", "ودي", "بغيت", "ممكن", "لو", "يعني", "شي", "شيء", "مقال", "مقالة", "مقالات",
    "اقرا", "أقرأ", "اقرأ", "موضوع", "مواضيع", "بخصوص", "حول", "كل", "بعض", "جدا", "مره",
    "مرة", "كثير", "شوي", "عند", "لي",
  ].map((w) => foldArabic(w)),
);

/**
 * lowercase, no diacritics or tatweel, alef forms → ا, ة → ه, ى → ي, punctuation → space
 * @param text any text
 */
export function foldArabic(text: string): string {
  let out = text.toLowerCase().replace(MARKS, "");
  for (let i = 0; i < ARABIC_FOLD_FROM.length; i++) {
    out = out.split(ARABIC_FOLD_FROM[i]).join(ARABIC_FOLD_TO[i]);
  }
  return out
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// a word's stem for substring matching: the definite article and a leading و / ب / ل go, so
// "والزواج" and "بالزواج" both match "زواج"
function stem(word: string): string {
  let w = word;
  if (w.length > 4 && /^[وبلف]ال/.test(w)) w = w.slice(1);
  if (w.length > 4 && w.startsWith("ال")) w = w.slice(2);
  return w;
}

/**
 * the search words of a text: folded, without filler words and one-letter words, stemmed,
 * deduplicated, in order, at most `max`
 * @param text the client's words
 * @param max the most keywords to return
 */
export function arabicKeywords(text: string, max = Infinity): string[] {
  const words = foldArabic(text).split(" ");
  const out: string[] = [];
  for (const word of words) {
    if (word.length < 2 || STOPWORDS.has(word)) continue;
    const s = stem(word);
    if (s.length < 2 || out.includes(s)) continue;
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

// the titles before a consultant's name, folded: د. / أ. (one letter once folded) and the words
const NAME_TITLES = new Set(
  ["د", "ا", "م", "دكتور", "الدكتور", "دكتوره", "الدكتوره", "استاذ", "الاستاذ", "استاذه", "الاستاذه"].map((w) =>
    foldArabic(w),
  ),
);

/**
 * a consultant name as a search key: folded (alef forms, ة, ى, punctuation, spaces), without the
 * titles in front (د. / أ. / الدكتور / الأستاذ). the stored names are folded the same way in sql
 * (data/ai-agent/consultants.ts), titles kept: the key is matched inside them
 * @param name the name as the client wrote it
 */
export function nameKey(name: string): string {
  const words = foldArabic(name).split(" ").filter(Boolean);
  while (words.length > 1 && NAME_TITLES.has(words[0])) words.shift();
  return words.join(" ");
}

// a session length the client wrote, folded: "30 دقيقة" / "٦٠ دقايق" / "نص ساعة"
const MINUTES_WORDS = /(\d{2,3}) ?(?:دقيقه|دقايق|دقائق)|(نصف? ساعه)/g;

// the words that name a payment method, folded
const METHOD_WORDS: Array<[RegExp, string]> = [
  [/دفعه (?:وحده|واحده)|فيزا|مدي|بطاقه|ابل باي/g, "visaMoyasar"],
  [/تابي|تقسيط|اقساط/g, "tabby"],
];

/**
 * the session length and payment method the client already wrote, each only when it is one the
 * consultant offers; the latest mention wins, null when they never gave one
 * @param texts the client's messages, oldest first
 * @param durations the lengths the consultant offers
 * @param methods the payment methods allowed now
 */
export function givenChoices<M extends string>(
  texts: string[],
  durations: number[],
  methods: readonly M[],
): { minutes: number | null; method: M | null } {
  let minutes: number | null = null;
  let method: M | null = null;
  for (const raw of texts) {
    const text = foldArabic(raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)));
    let at = -1;
    for (const m of text.matchAll(MINUTES_WORDS)) {
      const value = m[2] ? 30 : Number(m[1]);
      if (durations.includes(value) && (m.index ?? 0) > at) {
        minutes = value;
        at = m.index ?? 0;
      }
    }
    at = -1;
    for (const [words, key] of METHOD_WORDS) {
      for (const m of text.matchAll(words)) {
        if (methods.includes(key as M) && (m.index ?? 0) > at) {
          method = key as M;
          at = m.index ?? 0;
        }
      }
    }
  }
  return { minutes, method };
}
