import { mainRoute } from "@/constants/links";
import type { Metadata } from "next";

const siteName = "شاورني";
const siteHandle = "@shwernisa";
const siteUrl = mainRoute;
const ogImage = `${siteUrl}meta/shwerni.jpeg`;

// ── Listing page metadata ────────────────────────────────────────────────────

// one description for the page, open graph and twitter
const listDescription =
  "مقاييس نفسية وأسرية من شاورني لقياس القلق والاكتئاب والضغط النفسي وتقدير الذات والتوافق الزواجي والعلاقات الأسرية. أجب عن الأسئلة واكتشف نتيجتك فورًا.";

export const scalesListMetadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "المقاييس النفسية والأسرية",
  description: listDescription,
  keywords: [
    "مقاييس نفسية",
    "مقياس القلق",
    "مقياس الاكتئاب",
    "مقياس التوافق الزواجي",
    "اختبارات نفسية",
    "اختبار الشخصية",
    "تقييم نفسي",
    "GAD-7",
    "PHQ-9",
    "شاورني",
  ],
  alternates: {
    canonical: `${siteUrl}scales`,
    languages: { "ar-SA": `${siteUrl}scales` },
  },
  openGraph: {
    type: "website",
    url: `${siteUrl}scales`,
    siteName,
    locale: "ar_SA",
    title: `المقاييس النفسية والأسرية | ${siteName}`,
    description: listDescription,
    images: [{ url: ogImage, alt: siteName, width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    site: siteHandle,
    creator: siteHandle,
    title: `المقاييس النفسية والأسرية | ${siteName}`,
    description: listDescription,
    images: [{ url: ogImage, alt: siteName, width: 1200, height: 630 }],
  },
  robots: { index: true, follow: true },
};

// ── Dynamic scale page metadata factory ─────────────────────────────────────

interface ScaleMetaParams {
  title: string;
  subtitle?: string | null;
  description?: string | null;
  slug: string;
}

export function buildScaleMetadata({
  title,
  subtitle,
  description,
  slug,
}: ScaleMetaParams): Metadata {
  const fullTitle = subtitle ? `${title} (${subtitle})` : title;
  const desc =
    description?.slice(0, 155) ??
    `${title} — اجب على الأسئلة واكتشف نتيجتك مجاناً على منصة شاورني.`;

  // the real route (the old /مقاييس paths don't exist and answered 404)
  const pageUrl = `${siteUrl}scales/${slug}`;

  return {
    metadataBase: new URL(siteUrl),
    title: fullTitle,
    description: desc,
    keywords: [title, subtitle ?? "", "مقياس نفسي", "اختبار نفسي", "شاورني"].filter(Boolean),
    alternates: {
      canonical: pageUrl,
      languages: { "ar-SA": pageUrl },
    },
    openGraph: {
      type: "website",
      url: pageUrl,
      siteName,
      locale: "ar_SA",
      title: `${fullTitle} | ${siteName}`,
      description: desc,
      images: [{ url: ogImage, alt: fullTitle, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      site: siteHandle,
      creator: siteHandle,
      title: `${fullTitle} | ${siteName}`,
      description: desc,
      images: [{ url: ogImage, alt: fullTitle, width: 1200, height: 630 }],
    },
    robots: { index: true, follow: true },
  };
}