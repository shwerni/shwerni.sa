// React & Next
import { Metadata } from "next";

// components
import Instant from "@/components/clients/instant";
import { ConsultantOfMonthProvider } from "@/components/clients/shared/consultant-of-month-provider";

// seo
import { pageMetadata } from "@/components/seo/page-metadata";

// constants
import { mainRoute } from "@/constants/links";

// meta data seo (pageMetadata: canonical, open graph and twitter on the site defaults)
export const metadata: Metadata = {
  ...pageMetadata({
    title: "استشارة فورية مع المستشارين المتاحين الآن",
    description:
      "اختر من المستشارين المتاحين الآن في شاورني واحجز جلستك فورًا دون موعد مسبق، لتحصل على الدعم والاستشارة في اللحظة التي تحتاجها.",
    path: "instant",
    image: {
      url: `${mainRoute}other/instant.jpeg`,
      alt: "الاستشارة الفورية في شاورني",
      width: 1200,
      height: 630,
    },
  }),
  keywords: [
    "المستشارون",
    "المستشارين",
    "حجز فوري",
    "مستشارين",
    "مشتشار",
    "شاورني",
    "shwerni",
    "مستشار نفسي",
    "مستشار أسري",
    "علاج نفسي",
    "therapy",
  ],
};

const Page = async () => {
  // return
  return (
    <ConsultantOfMonthProvider>
      <Instant />
    </ConsultantOfMonthProvider>
  );
};

export default Page;
