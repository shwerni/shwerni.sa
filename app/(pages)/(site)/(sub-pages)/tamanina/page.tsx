// React & Next
import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";

// lib
import { tamaninaPageNow } from "@/lib/initiative/tamanina-clock";

// components
import Section from "@/components/clients/shared/section";
import { Skeleton } from "@/components/ui/skeleton";
import {
  TamaninaMeta,
  TamaninaPill,
} from "@/components/clients/initiative/tamanina/parts";
import {
  TamaninaBooking,
  TamaninaCountdown,
} from "@/components/clients/initiative/tamanina/booking";

// prisma data
import {
  getTamaninaAvailability,
  getTamaninaConsultants,
} from "@/data/initiative/tamanina";

// constants
import { defaultMetaApi } from "@/constants";
import { mainRoute } from "@/constants/links";
import { categories } from "@/constants/admin";
import {
  TAMANINA,
  TAMANINA_DEV_PARAM,
  isInitiativeOpen,
} from "@/constants/initiative/tamanina";

// icons
import { Brain, ListChecks, TrendingUp, Users } from "lucide-react";

// the one-day initiative «طمأنينة» (constants/initiative/tamanina.ts): out of search, the sitemap
// and the menu. temporary
// meta data seo: extends defaultMetaApi (root layout); the title template adds "| شاورني", and
// open graph and twitter keep the site's share image
const title = `${TAMANINA.name} | جلسات مجانية للطلاب والطالبات وأسرهم`;
const fullTitle = `${title} | شاورني`;
const description =
  "مبادرة مجانية من شاورني لدعم الطلاب والطالبات وأسرهم نفسيًا واجتماعيًا قبل الاختبارات. جلسة 30 دقيقة مع مختص، الأربعاء من 4 إلى 10 مساءً.";
const url = `${mainRoute}tamanina`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: {
    ...defaultMetaApi.openGraph,
    title: fullTitle,
    description,
    url,
    locale: "ar_SA",
  },
  twitter: {
    ...defaultMetaApi.twitter,
    title: fullTitle,
    description,
  },
  robots: { index: false, follow: false },
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const ITEMS = [
  { label: "دعم نفسي وتعزيز الثقة", Icon: Brain },
  { label: "دعم اجتماعي وتوجيه أسري", Icon: Users },
  { label: "التهيئة قبل الاختبارات", Icon: ListChecks },
  { label: "نصائح وإرشادات لتحقيق التفوق", Icon: TrendingUp },
];

// the page, per request: outside the window it goes home. in development, ?tamanina_now=<iso> (or
// the preview cookie) moves the clock; a production build ignores both
async function TamaninaContent({ searchParams }: Props) {
  await connection();

  const fake =
    process.env.NODE_ENV === "development" ? (await searchParams)[TAMANINA_DEV_PARAM] : null;
  const { now, devOffset } = await tamaninaPageNow(typeof fake === "string" ? fake : null);

  if (!isInitiativeOpen(now)) redirect("/");

  const [consultants, availability] = await Promise.all([
    getTamaninaConsultants(),
    getTamaninaAvailability(now),
  ]);

  const booking = consultants.map((c) => ({
    cid: c.cid,
    name: c.name,
    image: c.image,
    subtitle:
      c.title || categories.find((cat) => cat.id === c.category)?.label || "",
  }));

  return (
    <div className="mx-auto max-w-4xl space-y-10 px-5">
      {/* 1. hero */}
      <header className="space-y-4 pt-6 text-center motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500">
        <TamaninaPill />
        <div className="space-y-2">
          <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">{TAMANINA.name}</h1>
          <p className="text-base font-medium text-theme-700">{TAMANINA.slogan}</p>
        </div>
        <p className="text-sm leading-7 text-gray-600">{TAMANINA.line}</p>
        <TamaninaMeta className="justify-center" />
        <TamaninaCountdown serverNow={now.getTime()} />
      </header>

      {/* 2. what the session covers */}
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {ITEMS.map(({ label, Icon }) => (
          <li
            key={label}
            className="flex flex-col items-center gap-2 rounded-2xl bg-theme-25 px-3 py-4 text-center text-sm text-gray-700"
          >
            <Icon className="size-6 text-theme" strokeWidth={1.5} aria-hidden />
            {label}
          </li>
        ))}
      </ul>

      {/* 3. booking */}
      <section id="booking" className="space-y-4">
        <h2 className="text-lg font-bold text-gray-900">احجز جلستك المجانية</h2>
        <TamaninaBooking
          consultants={booking}
          availability={availability}
          serverNow={now.getTime()}
          devOffset={devOffset}
        />
      </section>
    </div>
  );
}

function TamaninaSkeleton() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-5 pt-6">
      <Skeleton className="mx-auto h-6 w-40 rounded-full" />
      <Skeleton className="mx-auto h-10 w-48" />
      <Skeleton className="mx-auto h-4 w-64" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-40 rounded-2xl" />
    </div>
  );
}

export default function Page(props: Props) {
  return (
    <Section className="pb-16">
      <Suspense fallback={<TamaninaSkeleton />}>
        <TamaninaContent {...props} />
      </Suspense>
    </Section>
  );
}
