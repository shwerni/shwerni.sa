import "server-only";

// shwerni ai agent: the platform services getServices can show (ServiceCard). only live services
// are listed; a service that opens only at times has a server-side check, and getServices returns
// a service only while it is available. not listed (closed today): /preconsultation (always
// UnavailableService), /centers (CENTERS_ENABLED = false), /marriage-awareness (redirects)

// packages
import { getDate, getDay } from "date-fns";

// prisma data
import { getActiveCampaignFor } from "@/data/event";

// utils
import { timeZone } from "@/utils/date";

// lib
import { SERVICE_KEY_VALUES } from "@/lib/ai-agent/schemas";

// the keys live with the tool schemas (client-safe); this map gives each one its page
const SERVICE_KEYS = SERVICE_KEY_VALUES;

export type ServiceKey = (typeof SERVICE_KEYS)[number];

type ServiceEntry = {
  label: string;
  description: string;
  // the website path
  webPath: string;
  // the app screen, once the app's routes are known
  appPath: string | null;
  // open right now? omitted: always open
  available?: () => Promise<boolean>;
};

// /freesessions is open on the first friday of the month only: the same check as its page
// (app/(pages)/(site)/(sub-pages)/freesessions/(layout)/page.tsx), which has no shared helper
const isFirstFriday = async () => {
  const { iso } = timeZone();
  return getDay(iso) === 5 && getDate(iso) <= 7;
};

// /event shows an offer only while a campaign runs (its page is noindex otherwise)
const hasActiveCampaign = async () => {
  try {
    return (await getActiveCampaignFor("EVENT_PAGE")) !== null;
  } catch {
    return false;
  }
};

export const SERVICES: Record<ServiceKey, ServiceEntry> = {
  consultants: {
    label: "حجز جلسة مع مستشار",
    description: "اختر مستشارك (أسري، نفسي، قانوني، شخصي) واحجز بالوقت اللي يناسبك.",
    webPath: "/consultants",
    appPath: null,
  },
  instant: {
    label: "الحجز الفوري",
    description: "مستشار متاح الحين، وتبدأ جلستك خلال دقايق.",
    webPath: "/instant",
    appPath: null,
  },
  reconciliation: {
    label: "جلسة صلح",
    description: "جلسة تجمع الطرفين بإشراف مختص للوصول لحل هادي وعادل.",
    webPath: "/reconciliation",
    appPath: null,
  },
  programs: {
    label: "البرامج العلاجية",
    description: "برامج من عدة جلسات لمن يحتاج دعم مستمر.",
    webPath: "/programs",
    appPath: null,
  },
  packages: {
    label: "الباقات التوفيرية",
    description: "باقة جلسات مع نفس المستشار بسعر أوفر.",
    webPath: "/packages",
    appPath: null,
  },
  discover: {
    label: "اكتشف حسب وقتك",
    description: "اختر اليوم والوقت، وشوف المستشارين المتاحين فيه.",
    webPath: "/discover",
    appPath: null,
  },
  coupons: {
    label: "الكوبونات",
    description: "كوبونات الخصم المتاحة حاليًا على الجلسات.",
    webPath: "/coupons",
    appPath: null,
  },
  articles: {
    label: "المدونة",
    description: "مقالات توعوية في الأسرة والنفس والقانون والتطوير الشخصي.",
    webPath: "/articles",
    appPath: null,
  },
  questions: {
    label: "سؤال وجواب",
    description: "أسئلة المستخدمين وإجابات المختصين.",
    webPath: "/questions",
    appPath: null,
  },
  scales: {
    label: "المقاييس",
    description: "مقاييس تساعدك تفهم نفسك أكثر.",
    webPath: "/scales",
    appPath: null,
  },
  pleading: {
    label: "الترافع",
    description: "اطلب محامي يتابع قضيتك ويترافع عنك.",
    webPath: "/pleading",
    appPath: null,
  },
  freesessions: {
    label: "الجلسة التعريفية المجانية",
    description: "جلسة تعريفية مجانية مع أحد المستشارين، متاحة اليوم فقط.",
    webPath: "/freesessions",
    appPath: null,
    available: isFirstFriday,
  },
  event: {
    label: "العرض الحالي",
    description: "عرض لفترة محدودة على جلسات شاورني.",
    webPath: "/event",
    appPath: null,
    available: hasActiveCampaign,
  },
  contact: {
    label: "تواصل معنا",
    description: "طرق التواصل مع فريق شاورني.",
    webPath: "/contact-us",
    appPath: null,
  },
};

// the services open right now, in the given order (default: all of them)
export async function getAvailableServices(keys?: readonly ServiceKey[]) {
  const wanted = keys && keys.length > 0 ? [...new Set(keys)] : [...SERVICE_KEYS];
  const open = await Promise.all(
    wanted.map(async (key) => {
      const entry = SERVICES[key];
      return entry.available ? await entry.available() : true;
    }),
  );
  return wanted
    .filter((_, i) => open[i])
    .map((key) => ({
      key,
      label: SERVICES[key].label,
      description: SERVICES[key].description,
      url: SERVICES[key].webPath,
      appPath: SERVICES[key].appPath,
    }));
}
