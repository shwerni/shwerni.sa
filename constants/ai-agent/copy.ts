// shwerni ai agent: the page's fixed copy. client-safe

// customer service on whatsapp (the same number as the current AiBot)
export const SUPPORT_WHATSAPP = "https://wa.me/966554117879";

// the empty state
export const AGENT_TITLE = "مساعد شاورني";
export const AGENT_GREETING = "هلا والله، أنا مساعد شاورني 🤍";
export const AGENT_SUBTITLE = "قول لي وش تحتاج، وأدلّك على المستشار أو الخدمة الأنسب لك.";

// the starter chips: each one is sent as a normal client message
export const STARTER_PROMPTS = [
  "أبغى أحجز جلسة مع مستشار أسري",
  "أحتاج أحد أتكلم معه اليوم",
  "أبغى جلسة صلح",
  "وش العروض المتاحة الحين؟",
] as const;

// the line shown while a tool runs, by tool name
export const TOOL_STATUS: Record<string, string> = {
  searchConsultants: "أدوّر لك على مستشارين مناسبين…",
  getConsultant: "أجيب لك تفاصيل المستشار…",
  searchArticles: "أدوّر لك على مقالات تفيدك…",
  getActiveOffers: "أشيّك على العروض الحالية…",
  getServices: "أجهّز لك الخدمة المناسبة…",
  getSupport: "أجهّز لك رابط خدمة العملاء…",
  showSafety: "لحظة…",
};

// the message a card's book button sends
export const bookMessage = (name: string) => `أبغى أحجز مع ${name}`;

// the composer
export const COMPOSER_PLACEHOLDER = "اكتب رسالتك…";

// errors (the endpoint's error codes)
export const AGENT_ERRORS = {
  rate_limited: "أرسلت رسائل كثير بوقت قصير، انتظر دقيقة وجرّب مرة ثانية.",
  invalid_input: "ما قدرت أقرأ رسالتك، جرّب تكتبها مرة ثانية باختصار.",
  server_error: "صار خطأ بسيط من عندنا، جرّب مرة ثانية.",
} as const;

export const RETRY_LABEL = "إعادة المحاولة";
