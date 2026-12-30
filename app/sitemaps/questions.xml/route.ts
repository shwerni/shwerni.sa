// React & Next
import { cacheLife } from "next/cache";

// prisma data
import { siteMapQuestions } from "@/data/seo";

// sitemap helpers
import { pageUrl, urlsetResponse } from "@/app/sitemaps/_lib/sitemap";

// published questions, revalidated weekly (the /questions list is in static.xml)
async function entries() {
  "use cache";
  cacheLife("weeks");
  const rows = await siteMapQuestions();
  return rows.map((q) => ({
    url: pageUrl(`questions/${q.qid}`),
    lastModified: q.answered_at,
  }));
}

// /sitemaps/questions.xml
export async function GET() {
  return urlsetResponse(await entries());
}
