// shwerni ai agent: the consultant mode's fixed copy, its dashboard links and its help answers.
// client-safe (the cards read the labels; the tools and the schemas read the keys)

// constants
import { LIMITER_UNAVAILABLE_LINE } from "@/constants/ai-agent/copy";

// ─── dashboard links ──────────────────────────────────────────────────────────

// the consultant dashboard's pages (constants/menu.ts cdashboard, the menu's own names). the
// agent never edits the profile (name, photo, bio, specialties, bank, phone): it gives these links
export const DASHBOARD_LINKS = {
  profile: { label: "ملفك الشخصي", url: "/dashboard" },
  settings: { label: "الإعدادات", url: "/dashboard/profile" },
  timings: { label: "المواقيت", url: "/dashboard/timings" },
  instant: { label: "حجز فوري", url: "/dashboard/instant" },
  orders: { label: "الطلبات", url: "/dashboard/orders" },
  dues: { label: "المستحقات", url: "/dashboard/dues" },
  chats: { label: "المحادثات", url: "/dashboard/chats" },
  packages: { label: "الأسعار والباقات", url: "/dashboard/packages" },
  specialty: { label: "التخصصات الدقيقة", url: "/dashboard/specialty" },
  coupons: { label: "الكوبونات", url: "/dashboard/coupons" },
  discounts: { label: "الخصومات", url: "/dashboard/discounts" },
  freesession: { label: "الجلسات المجانية", url: "/dashboard/freesession" },
  reviews: { label: "التقييمات", url: "/dashboard/reviews" },
  programs: { label: "البرامج", url: "/dashboard/programs" },
} as const;

export type DashboardLinkKey = keyof typeof DASHBOARD_LINKS;
export const DASHBOARD_LINK_KEYS = Object.keys(DASHBOARD_LINKS) as [DashboardLinkKey, ...DashboardLinkKey[]];

// ─── help ─────────────────────────────────────────────────────────────────────

// how to do things in the dashboard, step by step (consultantHelp). the steps follow the pages'
// own buttons and rules; the agent reads them as they are and never adds its own
export const CONSULTANT_HELP = {
  coupons: {
    title: "إنشاء كوبون خصم",
    steps: [
      "افتح صفحة الكوبونات، ثم «إضافة كوبون جديد».",
      "اكتب رمز الكوبون من 6 خانات، ونسبة الخصم من 1 إلى 50٪.",
      "حدّد عدد مرات الاستخدام وتاريخ البدء والانتهاء، وهل الكوبون عام لكل العملاء أو خاص.",
      "اضغط «أضف الكوبون». وتقدر تحذف أي كوبون من جدول كوبوناتك.",
    ],
    linkKey: "coupons",
  },
  timings: {
    title: "ضبط مواقيتك",
    steps: [
      "افتح صفحة المواقيت واختر اليوم.",
      "حدّد الأوقات المناسبة لك من الجدول (كل نصف ساعة).",
      "اضغط «حفظ الاختيارات»، أو اطلب مني أعدّلها لك.",
      "المواقيت تنطبق على نفس اليوم من كل أسبوع إلى أن تغيّرها، والحجوزات القائمة تبقى كما هي.",
    ],
    linkKey: "timings",
  },
  discounts: {
    title: "الانضمام لخصومات المنصة",
    steps: [
      "افتح صفحة الخصومات لتشاهد الخصومات المتاحة من المنصة.",
      "اضغط «عرض التفاصيل» على الخصم لتشاهد نوعه وقيمته ومدته.",
      "اضغط «تقديم على الخصم» للانضمام، أو «إلغاء التقديم» للخروج منه.",
    ],
    linkKey: "discounts",
  },
  packages: {
    title: "الأسعار والباقات",
    steps: [
      "افتح صفحة الأسعار والباقات.",
      "من «أسعار الجلسات الأساسية» عدّل سعر كل مدة، ثم «حفظ الأسعار».",
      "من «باقات الجلسات المتعددة» حدّد سعر الباقة (3 أو 4 أو 5 أو 6 أو 8 أو 10 جلسات، مدة كل جلسة 45 دقيقة)، ثم «تحديث الباقة».",
      "يمكن تفعيل 3 باقات في نفس الوقت كحد أقصى، ولكل سعر حد أدنى تحدده المنصة.",
    ],
    linkKey: "packages",
  },
  dues: {
    title: "المستحقات",
    steps: [
      "افتح صفحة المستحقات واختر الشهر.",
      "تظهر لك طلبات الشهر وإجماليها ونسبتك.",
      "اضغط على أي طلب لتشاهد تفاصيله: الخصم وحصتك وحصة المنصة.",
      "تقدر تصدّر القائمة كملف. ولأي سؤال عن التحويل تواصل مع خدمة العملاء.",
    ],
    linkKey: "dues",
  },
  chats: {
    title: "محادثات العملاء",
    steps: [
      "افتح صفحة المحادثات لتشاهد محادثات جلساتك المدفوعة.",
      "اختر الجلسة وراسل العميل منها.",
      "أو اسألني عن جلسات يوم معيّن، وأعطيك زر المحادثة لكل جلسة.",
    ],
    linkKey: "chats",
  },
  reviews: {
    title: "تقييمات العملاء",
    steps: [
      "افتح صفحة التقييمات لتشاهد تقييمات عملائك وتعليقاتهم.",
      "يضيف العميل تقييمه من صفحتك بعد جلسته، ويظهر بعد المراجعة.",
    ],
    linkKey: "reviews",
  },
} as const satisfies Record<string, { title: string; steps: readonly string[]; linkKey: DashboardLinkKey }>;

export type ConsultantHelpTopic = keyof typeof CONSULTANT_HELP;
export const CONSULTANT_HELP_TOPICS = Object.keys(CONSULTANT_HELP) as [ConsultantHelpTopic, ...ConsultantHelpTopic[]];

// ─── the day's times and sessions ─────────────────────────────────────────────

// a weekly time's state on a day: free, booked (a paid session or a free session within 30 minutes
// of it), held (an unpaid booking of the last 15 minutes), passed (earlier today)
export const SLOT_STATE_LABELS = {
  free: "متاح",
  booked: "محجوز",
  held: "قيد الحجز",
  passed: "انتهى",
} as const;

// the day timeline card (getDayTimings)
export const DAY_TIMELINE = {
  title: (dayLabel: string) => `مواقيت ${dayLabel}`,
  current: "الجلسة الحالية",
  empty: "ما فيه مواقيت لهذا اليوم",
  weekly: "المواقيت أسبوعية: تتكرر في نفس اليوم من كل أسبوع",
  // the date has its own times (proposeDateTimings): not the weekly ones
  ownTimes: "مواقيت خاصة لهذا اليوم",
} as const;

/**
 * the day timeline's note: the date's own times, or the weekly note
 * @param ownTimes the date has its own times (getDayTimings)
 */
export const dayTimelineNote = (ownTimes: boolean | undefined) => (ownTimes ? DAY_TIMELINE.ownTimes : DAY_TIMELINE.weekly);

// the consultant's order buttons (each through the link checker, which checks his login again)
export const CONSULTANT_ACTION_LABELS = {
  cjoin: "دخول الجلسة",
  cchat: "المحادثة",
} as const;

// the day's sessions card (getDayOrders) and one order's card (getOrderLinks)
export const CONSULTANT_ORDER_CARD = {
  dayTitle: (dayLabel: string) => `جلسات ${dayLabel}`,
  empty: "ما فيه جلسات في هذا اليوم",
  order: (oid: number) => `طلب رقم ${oid}`,
  session: (session: number, count: number) => (count > 1 ? `الجلسة ${session} من ${count}` : null),
  duration: (minutes: number) => `${minutes} دقيقة`,
} as const;

// the summary cards (getConsultantSummary): numbers only, built by code. the model writes only
// the kind's fixed line (line), never a number or an opinion
export const SUMMARY_CARD = {
  todayTitle: (dayLabel: string) => `ملخص ${dayLabel}`,
  sessions: "جلسات اليوم",
  completed: "مكتملة",
  upcoming: "قادمة",
  missed: "لم تكتمل",
  next: (timeLabel: string, client: string) => `الجلسة القادمة: ${timeLabel} مع ${client}`,
  noSessions: "ما فيه جلسات اليوم",
  dues: (monthLabel: string) => `مستحقات ${monthLabel}`,
  duesOrders: (count: number) => (count === 1 ? "طلب واحد" : count === 2 ? "طلبين" : `${count} طلبات`),
  duesNote: "تفاصيلها في صفحة المستحقات",
  performanceTitle: "أداؤك هذا الشهر والشهر الماضي",
  paidBookings: "الحجوزات المدفوعة",
  completedSessions: "الجلسات المكتملة",
  averageRating: "متوسط التقييم",
  reviews: "التقييمات الجديدة",
  noRating: "—",
  line: {
    today: "هذا ملخص يومك ومستحقات الشهر.",
    performance: "هذي أرقام هذا الشهر مقارنة بالشهر الماضي.",
  },
} as const;

// the help card (consultantHelp)
export const HELP_CARD = {
  open: (label: string) => `افتح ${label}`,
} as const;

// the link checker's path for one of the consultant's buttons
export const consultantGoPath = (action: keyof typeof CONSULTANT_ACTION_LABELS, oid: number, session: number) =>
  `/shwerni-ai-agent/go/${action}/${oid}/${session}`;

// ─── the consultant's changes ─────────────────────────────────────────────────

// the weekdays (prisma Weekday) as the cards name them
export const WEEKDAY_LABELS = {
  SUNDAY: "الأحد",
  MONDAY: "الاثنين",
  TUESDAY: "الثلاثاء",
  WEDNESDAY: "الأربعاء",
  THURSDAY: "الخميس",
  FRIDAY: "الجمعة",
  SATURDAY: "السبت",
} as const;

// the change card (the write tools): what changes, before and after, its warnings, its own
// instruction, "تأكيد التعديل" and "إلغاء". only the card's buttons (or the consultant's typed
// تأكيد / إلغاء, chat/route.ts) apply or cancel it, through confirmAgentChange / cancelAgentChange
export const CHANGE_CARD = {
  titles: {
    WEEKDAY_TIMINGS: (day: string) => `مواقيت يوم ${day}`,
    DATE_TIMINGS: (day: string) => `مواقيت ${day}`,
    COUPON_CREATE: "كوبون جديد",
    COUPON_DELETE: "حذف كوبون",
    PRICES: "الأسعار والباقات",
    DISCOUNT_MEMBERSHIP: "خصومات المنصة",
  },
  weekly: (day: string) => `يتغيّر كل ${day}`,
  oneDay: "لهذا اليوم فقط، ومواقيتك الأسبوعية تبقى كما هي",
  backToWeekly: "يرجع اليوم لمواقيتك الأسبوعية",
  before: "الحالي",
  after: "بعد التأكيد",
  none: "لا يوجد",
  hint: "راجع التعديل واضغط تأكيد",
  confirm: "تأكيد التعديل",
  confirming: "جارٍ التطبيق…",
  cancel: "إلغاء",
  cancelling: "جارٍ الإلغاء…",
  done: "تم تطبيق التعديل",
  cancelled: "تم الإلغاء",
  expiry: (minutes: number) => `صالح للتأكيد خلال ${minutes} دقائق`,
  // a card from a reopened chat: no confirm (its pending change isn't kept)
  reopened: "هذه البطاقة من محادثة سابقة، اطلب التعديل من جديد إذا تحتاجه",
} as const;

// the change card's lines and warnings (built on the server)
export const CHANGE_LINES = {
  times: "المواقيت",
  added: "تُضاف",
  removed: "تُحذف",
  deleted: "يُحذف",
  code: "رمز الكوبون",
  discount: "نسبة الخصم",
  uses: "مرات الاستخدام لكل عميل",
  unlimited: "بدون حدود",
  starts: "يبدأ",
  ends: "ينتهي",
  noEnd: "بدون تاريخ انتهاء",
  visibility: "النوع",
  public: "عام لكل العملاء",
  private: "خاص",
  price: (minutes: number) => `سعر ${minutes} دقيقة`,
  packageOf: (count: number) => `باقة ${count} جلسات`,
  active: "مفعّلة",
  inactive: "غير مفعّلة",
  joined: "منضم",
  notJoined: "غير منضم",
  currency: (amount: number) => `${amount} ر.س`,
} as const;

export const CHANGE_WARNINGS = {
  bookedStays: (when: string) => `جلسة ${when} محجوزة وتبقى قائمة`,
  heldStays: (when: string) => `موعد ${when} محجوز وبانتظار الدفع، ويبقى الحجز إذا اكتمل الدفع`,
  ownDays: (days: string) => `هذه الأيام لها مواقيت خاصة ولن تتغيّر: ${days}`,
  couponDeleted: "يُحذف الكوبون نهائياً، والطلبات السابقة لا تتأثر",
  packageOff: (count: number) => `تتوقف باقة ${count} جلسات تلقائياً (الحد 3 باقات مفعّلة)`,
  discountStops: "يتوقف الخصم على حجوزاتك فوراً، والحجوزات السابقة تبقى بسعرها",
} as const;

// an applied change's new state (the card's result, and the typed confirm's reply)
export const CHANGE_RESULT = {
  times: (subject: string, times: string) => `مواقيتك ${subject} الآن: ${times}`,
  everyWeekday: (day: string) => `أيام ${day}`,
  couponOn: (code: string, discount: number) => `الكوبون ${code} مفعّل الآن بخصم ${discount}٪`,
  couponGone: (code: string) => `تم حذف الكوبون ${code}`,
  // a price, a package or a campaign: its label and its value now
  now: (label: string, value: string) => `${label} الآن: ${value}`,
} as const;

// the reply to the consultant's typed «تأكيد» / «إلغاء» (no model call): the result, then the new state
export const CHANGE_TYPED_REPLY = {
  applied: "تم تطبيق التعديل.",
  cancelled: "تم إلغاء التعديل، وما تغيّر شيء.",
} as const;

// why a confirm didn't apply (the card shows it; never the model)
export const CHANGE_ERRORS = {
  invalid_input: "تعذّر قراءة التعديل. اطلبه من جديد.",
  not_found: "انتهت صلاحية هذا التعديل أو تم استخدامه. اطلبه من جديد.",
  not_approved: "التعديل من هنا متاح للحسابات المعتمدة فقط.",
  changed: "تغيّرت بياناتك بعد إعداد التعديل. اطلبه من جديد.",
  limit: "وصلت للحد اليومي للتعديلات من هنا. بإمكانك التعديل من لوحة التحكم، وتقدر تتواصل مع فريق خدمة العملاء في أي وقت",
  limiter_unavailable: LIMITER_UNAVAILABLE_LINE,
  failed: "ما تم تطبيق التعديل. بإمكانك المحاولة من لوحة التحكم.",
  rate_limited: "محاولات كثيرة، انتظر دقيقة ثم حاول مرة ثانية.",
  server_error: "حدث خطأ ما، حاول مرة ثانية.",
} as const;
