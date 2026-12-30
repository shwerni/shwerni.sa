// React & Next
import { Metadata } from "next";

// components
import Terms from "@/components/clients/terms";
import { PageJsonLd } from "@/components/seo/page-json-ld";

// seo
import { pageMetadata } from "@/components/seo/page-metadata";

// meta data seo: extends defaultMetaApi (root layout); the title template adds "| شاورني".
// /privacy redirects here (next.config.ts), so this page is also the privacy policy
const title = "الشروط والأحكام";
const fullTitle = `${title} | شاورني`;
const description =
  "شروط وأحكام استخدام منصة شاورني للمستفيدين، وسياسة الاسترجاع عند إلغاء الجلسة أو تعذّرها، وشروط استخدام مساعد شاورني، وتسري عند تصفح المنصة والتسجيل فيها.";

export const metadata: Metadata = pageMetadata({ title, description, path: "terms" });

// page
export default async function Page() {
  return (
    <>
      <PageJsonLd
        type="WebPage"
        path="terms"
        name={fullTitle}
        description={description}
      />
      <Terms />
    </>
  );
}
