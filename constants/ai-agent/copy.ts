// shwerni ai agent: the page's fixed copy. client-safe

// customer service on whatsapp (the same number as the current AiBot)
export const SUPPORT_WHATSAPP = "https://wa.me/966554117879";
export const SUPPORT_LABEL = "خدمة العملاء على واتساب";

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

// the consultant's empty state (consultant mode): formal saudi, neutral wording
export const CONSULTANT_GREETING = "أهلاً بك، أنا مساعد شاورني";
export const CONSULTANT_SUBTITLE =
  "أعرض لك جلساتك ومواقيتك، وأوضّح لك خطوات لوحة التحكم، وأعدّل لك مواقيتك وأسعارك بعد تأكيدك.";
export const CONSULTANT_STARTER_PROMPTS = [
  "وش جلساتي اليوم؟",
  "مواعيدي بكرة",
  "كيف أسوي كوبون؟",
  "روابط لوحة التحكم",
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
  getAvailableTimes: "أشيّك على المواعيد المتاحة…",
  getConsultantPackages: "أجيب لك باقات المستشار…",
  prepareBooking: "أجهّز لك ملخص الحجز…",
  showSignIn: "لحظة…",
  getMyOrders: "أجيب لك طلباتك…",
  getMyOrder: "أجيب لك تفاصيل الطلب…",
  prepareReview: "أجهّز لك التقييم…",
  getDayTimings: "لحظة، أجهّز المواقيت…",
  getDayOrders: "لحظة، أجهّز الجلسات…",
  getOrderLinks: "لحظة، أجهّز تفاصيل الطلب…",
  getConsultantSummary: "لحظة، أجهّز الملخص…",
  getDashboardLinks: "لحظة…",
  consultantHelp: "لحظة…",
  proposeWeekdayTimings: "لحظة، أجهّز التعديل…",
  proposeDateTimings: "لحظة، أجهّز التعديل…",
  proposeCoupon: "لحظة، أجهّز التعديل…",
  proposePrices: "لحظة، أجهّز التعديل…",
  proposeDiscountMembership: "لحظة…",
};

// ─── sign in ──────────────────────────────────────────────────────────────────

// the login and register pages, each coming back to the agent (utils/callback-url.ts allows it;
// the same value withCallbackUrl builds, checked in tests/ai-agent/access.test.ts)
export const AGENT_LOGIN_URL = "/login?callbackUrl=%2Fshwerni-ai-agent";
export const AGENT_REGISTER_URL = "/register?callbackUrl=%2Fshwerni-ai-agent";

// the consultant card's audience badge (Consultant.preference), the profile page's own wording;
// none for BOTH
export const AUDIENCE_BADGE: Record<"WOMEN_ONLY" | "MEN_ONLY", string> = {
  WOMEN_ONLY: "للنساء فقط",
  MEN_ONLY: "للرجال فقط",
};

// the sign-in card (showSignIn), by reason. "limit" is the guest's daily limit reply only (code
// writes it; the model's showSignIn can't pick it), with no second line
export const SIGN_IN_CARD = {
  title: {
    booking: "كمّل حجزك بعد تسجيل الدخول",
    orders: "طلباتك وجلساتك في حسابك",
    limit: "وصلت للحد اليومي للزوار، سجّل دخولك وتقدر تكمل",
  },
  line: "سجّل دخولك وتلقى جلساتك وروابطها",
  login: "تسجيل الدخول",
  register: "حساب جديد",
} as const;

// every limit's line (the daily messages, the per-user cost cap, the burst, the order lookups,
// the payment links, the consultant's changes); the customer service card follows it
export const MESSAGE_LIMIT_LINE = "تقدر تتواصل مع فريق خدمة العملاء في أي وقت";

// a signed-in account's limit: the reason, on its own line before MESSAGE_LIMIT_LINE (a guest's
// reason is the sign-in card's title). the payment links and the consultant's changes lines
// (CONFIRM_ERRORS.limit, CHANGE_ERRORS.limit) start with their own reason
export const LIMIT_REASONS = {
  messages: "وصلت للحد اليومي للرسائل",
  orders: "وصلت للحد اليومي للاستعلام عن الطلبات",
  bookings: "وصلت للحد اليومي لتجهيز الحجوزات",
  consultantReads: "وصلت للحد اليومي للاستعلامات",
} as const;

/**
 * a signed-in account's limit reply text: the reason, then the support line
 * @param reason the limit's reason (LIMIT_REASONS)
 */
export const limitLine = (reason: string) => `${reason}\n${MESSAGE_LIMIT_LINE}`;

// the reply when the day's budget is used up or the model call failed (429, timeout, any provider
// error); the customer service card follows it. never a raw error
export const UNAVAILABLE_LINE = "المساعد غير متاح حاليًا، وفريق خدمة العملاء جاهز يخدمك في أي وقت";

// the message a card's book button sends
export const bookMessage = (name: string) => `أبغى أحجز مع ${name}`;

// the chip under a search's first consultant cards: opens the next ones of the same search
export const MORE_CONSULTANTS = "اقتراحات أكثر";

// the composer
export const COMPOSER_PLACEHOLDER = "اكتب وش تحتاج…";

// errors (the endpoint's error codes)
export const AGENT_ERRORS = {
  rate_limited: "أرسلت رسائل كثير بوقت قصير، انتظر دقيقة وجرّب مرة ثانية.",
  invalid_input: "ما قدرت أقرأ رسالتك، جرّب تكتبها مرة ثانية باختصار.",
  server_error: "صار خطأ بسيط من عندنا، جرّب مرة ثانية.",
} as const;

export const RETRY_LABEL = "إعادة المحاولة";

// ─── booking ──────────────────────────────────────────────────────────────────

// the payment choices, by method (the site's own labels: constants/admin.ts paymentMethods)
export const PAYMENT_METHOD_LABELS = {
  visaMoyasar: "دفعة وحدة (فيزا، مدى، ماستركارد، Apple Pay)",
  tabby: "تابي: قسّمها على 4 بدون فوائد",
} as const;

// the day parts of the time slots card (the website's date step)
export const PERIOD_LABELS = {
  late: "منتصف الليل",
  day: "الصباح",
  noon: "الظهيرة",
  night: "المساء",
} as const;

// the message a time chip sends
export const slotMessage = (label: string) => `أبغى موعد ${label}`;

// the booking summary card
export const BOOKING_SUMMARY = {
  title: "ملخص الحجز",
  consultant: "المستشار",
  date: "الموعد",
  duration: "المدة",
  method: "طريقة الدفع",
  price: "سعر الجلسة",
  coupon: "خصم الكوبون",
  total: "الإجمالي شامل الضريبة",
  name: "الاسم",
  terms: "أوافق على",
  termsLink: "الشروط والأحكام",
  // the card's own instruction, above its fields (hidden once the payment link shows)
  hint: "راجع الحجز، ووافق على الشروط، واضغط تأكيد والدفع",
  hintWithName: "راجع الحجز، واكتب اسمك، ووافق على الشروط، واضغط تأكيد والدفع",
  confirm: "تأكيد والدفع",
  confirming: "لحظة…",
  expiry: (minutes: number) => `الملخص صالح ${minutes} دقيقة`,
  update: "حدّث الحجز",
  updateMessage: "أبغى أحدّث الحجز",
  // a summary from a reopened chat: no confirm (its draft isn't kept), the agent prepares it again
  reopened: "هذا الملخص من محادثة سابقة",
  again: "احجز من جديد",
  againMessage: "أبغى أحجز نفس الموعد من جديد",
  // a package booking: its own rows (the date is the first session's), and how the rest are booked
  package: "الباقة",
  packageSessions: (sessions: number) => `${sessions} جلسات`,
  firstSession: "أول جلسة",
  packagePrice: "سعر الباقة",
  packageRest: "الجلسات الباقية تحجزها لاحقًا من رابط الجلسة القادمة",
  // always on a package's summary (quoteBooking refuses any coupon on a package)
  packageNoCoupon: "الكوبونات ما تنطبق على الباقات",
} as const;

// the package cards (getConsultantPackages)
export const PACKAGE_CARDS = {
  sessions: (sessions: number, minutes: number) => `${sessions} جلسات · ${minutes} دقيقة`,
  perSession: "سعر الجلسة",
  // the website's own saving line (components/clients/consultants/reservation/packages.tsx)
  saving: (percent: number) => `توفر ${percent}% مقارنة بالحجز الفردي`,
  taxIncluded: "شامل الضريبة",
  choose: "اختر الباقة",
  chooseMessage: (sessions: number) => `أبغى باقة ${sessions} جلسات`,
} as const;

// ─── saved chats ──────────────────────────────────────────────────────────────

// a conversation's topic in the sidebar: set by code from the tools the agent used, never the
// client's text (lib/ai-agent/conversation.ts topicOf). by rank: a later turn only raises it
export const CHAT_TOPICS = {
  booking: "حجز جلسة",
  order: "استفسار عن طلب",
  recommend: "ترشيح مستشار",
  today: "جلسات اليوم",
  // the consultant's own times (any timings tool), and his prices, coupons and discounts
  timings: "مواقيتي",
  pricing: "أسعاري وكوبوناتي",
  chat: "محادثة",
} as const;
export type ChatTopicKey = keyof typeof CHAT_TOPICS;

// the consent dialog, before the first message (every visitor): it can't be closed without accepting
export const CONSENT_DIALOG = {
  title: "حفظ محادثاتك",
  // the first sentence: a signed-in account's, or a guest's (no account, no list: the current chat only)
  first: "نحفظ محادثاتك مع المساعد في حسابك عشان ترجع لها، بعد إخفاء أرقام الجوال والهوية والبطاقات والرموز منها.",
  guestFirst:
    "تُحفظ محادثتك لمدة 30 يومًا لتحسين الخدمة، وتقدر تحذفها في أي وقت من زر «حذف المحادثة». ونخفي أرقام الجوال والهوية والبطاقات قبل الحفظ.",
  body: "تقدر تحذف أي محادثة متى ما حبيت. قد يطّلع فريق شاورني المختص على المحادثات المحفوظة لمتابعة جودة الخدمة.",
  saved: "تُحفظ المحادثات لتحسين الخدمة، وتقدر تحذف محادثتك في أي وقت.",
  terms: "اقرأ الشروط والأحكام",
  accept: "أوافق وأبدأ",
  home: "رجوع للرئيسية",
  failed: "ما قدرنا نحفظ موافقتك، جرّب مرة ثانية.",
} as const;

// the chat endpoint's fixed reply to a message without the current terms accepted (no model call);
// the page opens the consent dialog again
export const CONSENT_REQUIRED_LINE = "وافق على الشروط أولًا عشان نبدأ المحادثة.";

// the saved chats panel
export const CHAT_SIDEBAR = {
  title: "محادثاتك",
  open: "محادثاتك",
  newChat: "محادثة جديدة",
  showAll: "عرض الكل",
  showLess: "عرض أقل",
  empty: "ما عندك محادثات محفوظة.",
  enable: "فعّل حفظ المحادثات",
  notSaved: "محادثاتك ما تنحفظ حالياً.",
  delete: "حذف المحادثة",
  deleteTitle: "حذف المحادثة؟",
  deleteBody: "تنحذف المحادثة ورسائلها نهائياً، وما تقدر ترجعها.",
  deleteConfirm: "حذف",
  cancel: "إلغاء",
  failed: "ما قدرنا نكمل، جرّب مرة ثانية.",
  loading: "لحظة…",
} as const;

// the payment link card
export const PAYMENT_LINK = {
  title: "رابط الدفع جاهز",
  pay: "ادفع الآن",
  afterPayment: "الحجز يتأكد بعد الدفع فقط",
  hold: (minutes: number) => `الموعد محجوز لك ${minutes} دقيقة`,
} as const;

// ─── orders ───────────────────────────────────────────────────────────────────

// the message an order card sends when tapped
export const orderMessage = (oid: number) => `ساعدني في طلب رقم ${oid}`;

// the order cards (getMyOrders) and the order details card (getMyOrder)
export const ORDER_CARD = {
  order: (oid: number) => `طلب رقم ${oid}`,
  duration: (minutes: number) => `${minutes} دقيقة`,
  package: "باقة",
  sessionsLeft: (count: number) =>
    count === 0
      ? "ما باقي جلسات"
      : count === 1
        ? "باقي جلسة وحدة"
        : count === 2
          ? "باقي جلستين"
          : count <= 10
            ? `باقي ${count} جلسات`
            : `باقي ${count} جلسة`,
  session: (session: number, count: number) => `الجلسة ${session} من ${count}`,
  gift: "هدية",
  refunded: "مسترجع",
  giftPayer: "روابط الجلسة وصلت لصاحب الهدية على واتساب",
} as const;

// a session's state on the cards
export const ORDER_STATUS_LABELS = {
  upcoming: "قادمة",
  now: "الحين",
  completed: "مكتملة",
  missed: "لم تكتمل",
} as const;

// the order details card's buttons (each through the link checker)
export const ORDER_ACTION_LABELS = {
  join: "دخول الجلسة",
  review: "أضف تقييمك",
  consultant: "صفحة المستشار",
  nextSession: "احجز الجلسة القادمة",
} as const;

// the link checker's path for one button: it checks the order again before it redirects
export const orderGoPath = (action: keyof typeof ORDER_ACTION_LABELS, oid: number, session: number) =>
  `/shwerni-ai-agent/go/${action}/${oid}/${session}`;

// ─── reviews ──────────────────────────────────────────────────────────────────

// the name a review shows when the account's name can't be used
export const REVIEW_FALLBACK_NAME = "عميل";

// the review card (prepareReview): what will be sent, then تأكيد. never says it was published (a
// review may go on hold for the team's check)
export const REVIEW_CARD = {
  title: "تقييم الجلسة",
  consultant: "المستشار",
  session: "الجلسة",
  sessionOf: (session: number, dateLabel: string) => (session > 1 ? `الجلسة ${session}، ${dateLabel}` : dateLabel),
  rate: "التقييم",
  stars: (rate: number) => `${rate} من 5`,
  comment: "تعليقك",
  name: "الاسم الظاهر مع التقييم",
  hint: "راجع تقييمك ثم اضغط تأكيد، أو اكتب «تأكيد».",
  confirm: "تأكيد",
  confirming: "جاري الإرسال…",
  done: "وصلنا تقييمك، شكرًا لك",
} as const;

// a money limit's counter that can't answer (lib/rate-limit.ts moneyRateLimit): an honest busy
// line with the support card, never the limit's line (the usage log: ERROR, limiter_unavailable)
export const LIMITER_UNAVAILABLE = "limiter_unavailable";
export const LIMITER_UNAVAILABLE_LINE = "صار عندنا ضغط مؤقت، جرّب بعد دقيقة، أو تواصل مع فريق خدمة العملاء في أي وقت";

// the confirm endpoint's failures (the card shows them; gateway refusals show their own message)
export const CONFIRM_ERRORS = {
  invalid_input: "تأكد من الاسم وجرّب مرة ثانية.",
  sign_in: "سجّل دخولك عشان تكمل الحجز.",
  name: "الاسم لازم يكون من 3 إلى 15 حرف.",
  phone: "رقم الجوال في حسابك غير صحيح، تواصل مع خدمة العملاء ونساعدك.",
  terms: "لازم توافق على الشروط والأحكام.",
  expired: "انتهت صلاحية الملخص، اطلب من المساعد يجهّزه من جديد.",
  slot_taken: "الموعد ما عاد متاح، هذي أقرب مواعيد متاحة مع نفس المستشار.",
  price_changed: "تغيّر سعر الجلسة، اطلب من المساعد يحدّث الحجز.",
  unavailable: "المستشار غير متاح حالياً.",
  limit: "وصلت للحد اليومي لروابط الدفع، تقدر تتواصل مع فريق خدمة العملاء في أي وقت",
  limiter_unavailable: LIMITER_UNAVAILABLE_LINE,
  rate_limited: "طلبات كثير بوقت قصير، انتظر دقيقة وجرّب مرة ثانية.",
  server_error: "صار خطأ بسيط من عندنا، جرّب مرة ثانية.",
} as const;

// the review confirm's failures (the card shows them; the typed confirm's reply too)
export const REVIEW_ERRORS = {
  invalid_input: "تأكد من التقييم وجرّب مرة ثانية.",
  sign_in: "سجّل دخولك عشان تضيف تقييمك.",
  not_found: "ما لقيت هذا الطلب في حسابك.",
  not_paid: "هذا الطلب غير مدفوع، ما يمكن تقييمه.",
  not_completed: "التقييم يفتح بعد ما تكتمل الجلسة.",
  too_late: "انتهت مدة التقييم لهذي الجلسة.",
  not_allowed: "ما يمكن تقييم هذا الطلب من هنا.",
  duplicate: "قيّمت هذي الجلسة من قبل، شكرًا لك.",
  limit: "وصلت للحد اليومي للتقييمات، تقدر تتواصل مع فريق خدمة العملاء في أي وقت",
  limiter_unavailable: LIMITER_UNAVAILABLE_LINE,
  rate_limited: "طلبات كثير بوقت قصير، انتظر دقيقة وجرّب مرة ثانية.",
  server_error: "صار خطأ بسيط من عندنا، جرّب مرة ثانية.",
} as const;
