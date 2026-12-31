// sitemap helpers
import { pageUrl, urlsetResponse } from "@/app/sitemaps/_lib/sitemap";

// indexable pages with their own canonical (no lastmod: their content isn't a dated row).
// the center directory is in centers.xml. the pleading request and case pages are noindex.
// not here: /event (noindex outside a campaign), /tamanina and /shwerni-ai-agent (noindex),
// /preconsultation (noindex while it is only an "unavailable" notice)
const pages = [
  "",
  "consultants",
  "articles",
  "programs",
  "questions",
  "instant",
  "discover",
  "freesessions",
  "reconciliation",
  "coupons",
  "packages",
  "pleading",
  "contact-us",
  "terms",
  "privacy",
];

// /sitemaps/static.xml
export function GET() {
  return urlsetResponse(pages.map((p) => ({ url: pageUrl(p) })));
}
