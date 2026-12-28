// shwerni ai agent: a consultant's own text (the title and the bio) without ways to reach them off
// the platform, before any tool output reaches the model or a card. emails, links, phone numbers
// (8 digits or more, western or arabic digits, any separators) and @handles are cut out; a clause
// that names a messaging app or asks to talk off the platform ("تواصل معي خارج المنصة", "راسلني",
// "رقمي") is dropped whole. the stored profile is never changed

// an app's name on its own (not inside a longer word), with an optional و / ب / ل / ع and ال
// ("بالواتساب", "عالسناب")
const appWord = (text: string) => `(?:^|[^\\p{L}])(?:و|ب|ل|ع)?(?:ال)?${text}(?![\\p{L}])`;

// a phrase on its own, with an optional و only (so "رقمي" never matches "الرقمي")
const phrase = (text: string) => `(?:^|[^\\p{L}])و?${text}(?![\\p{L}])`;

// messaging apps and social networks, arabic and latin
const APPS = [
  "واتساب",
  "واتس اب",
  "واتس",
  "وتساب",
  "تيليجرام",
  "تيليقرام",
  "تلجرام",
  "تلقرام",
  "تلغرام",
  "تليجرام",
  "انستقرام",
  "انستغرام",
  "إنستقرام",
  "إنستغرام",
  "انستجرام",
  "انستا",
  "سناب",
  "سناب شات",
  "تويتر",
  "تيك توك",
  "فيسبوك",
  "فيس بوك",
  "whatsapp",
  "telegram",
  "instagram",
  "insta",
  "snapchat",
  "twitter",
  "tiktok",
  "facebook",
];

// asking to talk or pay off the platform
const OFF_PLATFORM = [
  "خارج المنص(?:ة|ه)",
  "خارج التطبيق",
  "خارج الموقع",
  "خارج شاورني",
  "على الخاص",
  "عالخاص",
  "في الخاص",
  "رقمي",
  "رقم جوالي",
  "رقم الجوال",
  "رقم التواصل",
  "جوالي",
  "ايميلي",
  "إيميلي",
  "بريدي",
  "راسلني",
  "راسلوني",
  "كلمني",
  "كلموني",
  "اتصل بي",
  "اتصلوا بي",
  // "تواصل معي على المنصة" stays: only "directly" here (an app or a number drops it anyway)
  "تواصل(?:وا)? معي مباشر(?:ة|ه)?",
  "contact me",
  "dm me",
  "call me",
  "text me",
];

const DROP_CLAUSE = new RegExp([...APPS.map(appWord), ...OFF_PLATFORM.map(phrase)].join("|"), "iu");

const DIGIT = "[0-9٠-٩۰-۹]";

// what is cut out of a clause, in this order (an email before its domain is read as a link)
const CUT = [
  // emails
  /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu,
  // links: a scheme, www., or a bare domain with a common ending (t.me, wa.me, bit.ly too)
  /(?:https?:\/\/|www\.)\S+/giu,
  /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|sa|me|io|ly|co|app|link|info|biz|online|site|store|gl|to)\b(?:\/\S*)?/giu,
  // @handles
  /@[A-Za-z0-9_.]{2,}/gu,
  // phone numbers: 8 digits or more, with spaces, dashes, dots or brackets between them
  new RegExp(`\\+?${DIGIT}(?:[\\s\\-().]*${DIGIT}){7,}`, "gu"),
];

/**
 * a consultant's text without contact details or off-platform requests
 * @param text the stored text (plain, after html is removed)
 */
export function stripContacts(text: string): string {
  // clauses with their delimiters kept: [clause, delimiter, clause, delimiter, …]. a dot ends a
  // clause only before a space or the end, so an email, a link or a dotted number stays whole
  const pieces = text.split(/((?:[.!?؟]+(?=\s|$))|[\n،;؛]+)/u);
  const kept: string[] = [];
  for (let i = 0; i < pieces.length; i += 2) {
    const clause = pieces[i];
    const delimiter = pieces[i + 1] ?? "";
    if (DROP_CLAUSE.test(clause)) continue;
    let clean = clause;
    for (const pattern of CUT) clean = clean.replace(pattern, " ");
    // what a cut leaves behind: a dangling colon or dash, and the spaces
    clean = clean.replace(/[\s:：\-–—]+$/u, "").replace(/\s{2,}/g, " ");
    if (!/[\p{L}\p{N}]/u.test(clean)) continue;
    kept.push(clean + delimiter);
  }
  // a dropped last clause leaves its comma behind
  return kept.join("").replace(/\s{2,}/g, " ").replace(/[\s،;؛]+$/u, "").trim();
}
