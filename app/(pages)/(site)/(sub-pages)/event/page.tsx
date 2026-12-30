// React & Next
import { Metadata } from "next";
import React, { Suspense } from "react";

// components
import RequestTime from "@/components/shared/request-time";
import Filter, {
  FilterContent,
} from "@/components/clients//sub-pages/event/discounts/filter";
import EventHeader from "@/components/clients/sub-pages/event/header";
import Consultants from "@/components/clients/sub-pages/event/discounts/list";
import CardSkeleton from "@/components/clients/shared/card-skeleton";
import Navigation from "@/components/clients/sub-pages/event/discounts/navigation";
import { ConsultantOfMonthProvider } from "@/components/clients/shared/consultant-of-month-provider";

// prisma data
import { getDiscountConsultants } from "@/data/discounts";

// constants
import { mainRoute } from "@/constants/links";
import { getCampaignFor } from "@/data/event";
import { NoActiveEvents } from "@/components/clients/sub-pages/event/no-event";

// meta data seo
export async function generateMetadata(): Promise<Metadata> {
  const campaign = await getCampaignFor("EVENT_PAGE");

  // the root title template adds "| شاورني" once, so the page's own title has no brand
  const fallbackTitle = "العروض والخصومات";
  const fallbackDesc =
    "صفحة العروض الحصرية من منصة شاورني. ترقب أحدث العروض والخصومات على جلسات الاستشارة النفسية والأسرية والمهنية بأسعار مميزة.";

  const title = campaign?.title || campaign?.emptyTitle || fallbackTitle;
  const fullTitle = `${title} | شاورني`;

  const description =
    campaign?.description ??
    campaign?.subtitle ??
    campaign?.emptyBody ??
    fallbackDesc;

  const image = campaign?.image ?? `${mainRoute}other/owners.jpeg`;
  const url = `${mainRoute}event`;

  const og = {
    url: image,
    alt: campaign?.title ?? "shwerni",
    type: "image/jpg",
    width: 1200,
    height: 630,
  };

  return {
    title,
    description,
    keywords: [
      ...(campaign?.title ? [campaign.title] : []),
      "عروض شاورني",
      "خصومات استشارة",
      "تخفيضات استشارة نفسية",
      "عروض استشارة أسرية",
      "منصة استشارات سعودية",
      "مستشار نفسي",
      "مستشار أسري",
      "استشارات بسعر مخفض",
    ],
    alternates: { canonical: url },
    robots: campaign ? undefined : { index: false, follow: true },
    openGraph: {
      title: fullTitle,
      description,
      type: "website",
      url,
      siteName: "شاورني",
      locale: "ar_SA",
      images: [og],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      creator: "@shwernisa",
      images: [og],
    },
    icons: `${mainRoute}favicon.ico`,
  };
}

// type
// filter data
type FilterParams = {
  did: number;
  search?: string;
  page?: string;
  categories?: string;
  gender?: string;
};

// interface
interface Props {
  searchParams: Promise<FilterParams>;
}

export default async function Page({ searchParams }: Props) {
  const campaign = await getCampaignFor("EVENT_PAGE");

  // nothing active → styled empty state from the campaign, or defaults
  if (!campaign) return <NoActiveEvents />;
  if (!campaign.discountId) return <NoActiveEvents campaign={campaign} />;

  return (
    <div>
      <EventHeader campaign={campaign} />

      <div className="md:grid grid-cols-5 space-y-5 pb-5">
        <Filter>
          {/* the filters read the url (request data): rendered at request time, the frame stays
              in the shell */}
          <Suspense fallback={null}>
            <RequestTime searchParams={searchParams}>
              <FilterContent />
            </RequestTime>
          </Suspense>
        </Filter>

        <div className="col-span-4">
          {/* the search params are request data: read inside suspense, so the header and
              filters stay in the prerendered shell */}
          <Suspense fallback={listSkeleton}>
            <ConsultantsResults did={campaign.discountId} searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

// list skeleton, shown on the first load and on every search, filter or page change
const listSkeleton = (
  <CardSkeleton count={9} CardClassName="h-64 w-44" className="..." />
);

const ConsultantsResults = async ({
  did,
  searchParams,
}: {
  did: number;
  searchParams: Props["searchParams"];
}) => {
  const { search = "", page = "1", categories, gender } = await searchParams;

  return (
    <Suspense
      key={`${search}-${page}-${gender}-${categories}`}
      fallback={listSkeleton}
    >
      <ConsultantsList
        did={did}
        search={search}
        page={page}
        categories={categories}
        gender={gender}
      />
    </Suspense>
  );
};

const ConsultantsList = async ({
  did,
  search,
  page,
  categories,
  gender,
  // specialties,
}: FilterParams): Promise<React.JSX.Element> => {
  // safe page
  const n = Number(page);
  const safe = n > 0 && Number.isInteger(n) ? n : 1;

  // get articles
  const data = await getDiscountConsultants(
    did,
    safe,
    search,
    categories?.split(","),
    gender?.split(","),
  );

  return (
    <>
      <ConsultantOfMonthProvider>
        <Consultants consultants={data.items} />
      </ConsultantOfMonthProvider>
      <Navigation pages={data.pages} current={data.page} total={data.total} />
    </>
  );
};