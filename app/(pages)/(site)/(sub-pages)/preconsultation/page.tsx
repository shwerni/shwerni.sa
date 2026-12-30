// React & Next
import React from "react";
import { Metadata } from "next";

// componenets
import UnavailableService from "@/components/shared/unavailable-service";

// prisma types
import { Weekday } from "@/lib/generated/prisma/enums";

// seo
import { noindexRobots, pageMetadata } from "@/components/seo/page-metadata";

// meta data seo (pageMetadata: canonical, open graph and twitter on the site defaults). the
// page only shows that the session is unavailable until the first monday of the month, so it
// is noindex (and not in the sitemap) while it is only that notice
export const metadata: Metadata = {
  ...pageMetadata({
    title: "الجلسة التوجيهية المجانية",
    description:
      "الجلسة التوجيهية المجانية من شاورني غير متاحة حاليًا، ويمكنك الاستفادة منها يوم الإثنين الأول من كل شهر للحصول على توجيه من أحد مستشارينا.",
    path: "preconsultation",
  }),
  robots: noindexRobots,
};

// default
export default async function PreConsultationSession() {
  // role
  // const user = await userServer();

  // todo
  return (
    <UnavailableService
      title="جلسة مجانية"
      header="جلسة توجيهية – استشارة مكتوبة من خبرائنا"
      description="فرصة لك للحصول على توجيه شخصي من أحد خبراء شاورني مرة واحدة كل شهر. أرسل استفسارك وسيتلقى المستشار إشعارًا للرد عليك برسالة مكتوبة."
      day={Weekday.MONDAY}
      headingAs="h1"
    />
  );
}
