// React & Next
import { Metadata } from "next";
import { ConsultantOfMonthProvider } from "@/components/clients/shared/consultant-of-month-provider";

// get data
import Discover from "@/components/clients/discover/discover";
import { getFinanceConfig } from "@/data/admin/settings/finance";

// auth
import { userServer } from "@/lib/auth/server";
import { mainRoute } from "@/constants/links";

// seo
import { pageMetadata } from "@/components/seo/page-metadata";

const ogImage = {
  url: `${mainRoute}meta/discover.jpeg`,
  alt: "اكتشف المستشارين حسب وقتك | شاورني",
  type: "image/jpeg",
  width: 1200,
  height: 630,
};

// the helper keeps open graph and twitter in step with the page (site_name "شاورني", full canonical)
export const metadata: Metadata = {
  ...pageMetadata({
    title: "اكتشف المستشارين حسب وقتك",
    description:
      "استخدم ميزة الاكتشاف الجديدة لحجز جلستك الاستشارية بناءً على وقتك المفضل. اختر التاريخ والوقت وشاهد المستشارين المتاحين فوراً بكل سهولة.",
    path: "discover",
    image: ogImage,
  }),

  keywords: [
    "حجز استشارة حسب الوقت",
    "مستشارين متاحين الآن",
    "تحديد موعد استشارة",
    "اكتشف مستشارك",
    "أقرب موعد استشارة نفسية",
    "Find a consultant by time",
    "Schedule session shwerni",
  ],
};

const Page = async () => {
  // user
  const user = await userServer();

  // get finance
  const finance = await getFinanceConfig();

  return (
    <ConsultantOfMonthProvider>
      <Discover user={user} finance={finance} />
    </ConsultantOfMonthProvider>
  );
};

export default Page;
