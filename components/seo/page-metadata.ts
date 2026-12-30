// types
import type { Metadata } from "next";

// constants
import { defaultMetaApi } from "@/constants";
import { mainRoute } from "@/constants/links";

type OgImage = { url: string; alt?: string; type?: string; width?: number; height?: number };

interface PageMeta {
  // the page's own title, without the brand: the root template adds "| شاورني" once
  title: string;
  description: string;
  // the path after the domain, without a leading slash or query ("questions", "questions/16")
  path: string;
  // the share image; the site default (defaultMetaApi) when left out
  image?: OgImage;
  type?: "website" | "article" | "profile";
}

// a public page's metadata on top of defaultMetaApi (root layout). canonical and og:url are the
// page's own clean url. next replaces a nested openGraph or twitter object instead of merging
// it, so both start from the defaults: site_name, locale, the default image and the x handles
export function pageMetadata({ title, description, path, image, type }: PageMeta): Metadata {
  const url = `${mainRoute}${path}`;
  const fullTitle = `${title} | شاورني`;
  const images = image ? { images: [image] } : {};

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      ...defaultMetaApi.openGraph,
      ...(type ? { type } : {}),
      title: fullTitle,
      description,
      url,
      ...images,
    } as Metadata["openGraph"],
    twitter: { ...defaultMetaApi.twitter, title: fullTitle, description, ...images },
  };
}

// noindex, follow for every crawler. a robots object without googleBot would leave the root's
// "googlebot: index" in place, so both are set here
export const noindexRobots: Metadata["robots"] = {
  index: false,
  follow: true,
  googleBot: { index: false, follow: true },
};

// a missing or hidden record (its page calls notFound(), which adds its own noindex)
export const missingPageMetadata: Metadata = {
  title: "الصفحة غير موجودة",
  robots: noindexRobots,
};

// the first max characters of a text, cut at a word boundary. invisible direction marks
// (pasted hashtags carry them) are dropped: they count as characters but show nothing
export function describe(text: string, max = 155) {
  const clean = text
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
