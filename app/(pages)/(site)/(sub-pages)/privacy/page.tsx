// React & Next
import { Metadata } from "next";

// components
import Privacy from "@/components/clients/privacy";
import { PageJsonLd } from "@/components/seo/page-json-ld";

// seo
import { pageMetadata } from "@/components/seo/page-metadata";

// meta data seo: extends defaultMetaApi (root layout); the title template adds "| شاورني"
const title = "سياسة الخصوصية";
const fullTitle = `${title} | شاورني`;
const description =
  "سياسة خصوصية منصة شاورني: البيانات التي نجمعها ولماذا، ومع من نشاركها، ومدة الاحتفاظ بها، وكيف تحذف حسابك، وطرق التواصل معنا.";

export const metadata: Metadata = pageMetadata({ title, description, path: "privacy" });

// page
export default function Page() {
  return (
    <>
      <PageJsonLd
        type="WebPage"
        path="privacy"
        name={fullTitle}
        description={description}
      />
      <Privacy />
    </>
  );
}
