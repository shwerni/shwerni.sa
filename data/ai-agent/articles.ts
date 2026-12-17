import "server-only";

// shwerni ai agent: searchArticles. published platform articles whose title or content has any
// of the keywords, title matches first. both sides are folded the same way (lib/ai-agent/arabic.ts)

// prisma db
import prisma from "@/lib/database/db";
import { Prisma } from "@/lib/generated/prisma/client";

// prisma types
import { ArticleState } from "@/lib/generated/prisma/enums";

// lib
import { ARABIC_FOLD_FROM, ARABIC_FOLD_TO } from "@/lib/ai-agent/arabic";

export type AgentArticleRow = {
  aid: number;
  title: string;
  // the first 400 characters of the body (html)
  head: string;
  length: number;
  image: string;
  created_at: Date;
  author: string | null;
};

// diacritics and the tatweel, as a postgres regex (sent as a parameter)
const MARKS_PATTERN = "[ً-ٰٟـ]";

// a column folded like foldArabic: lowercase, no diacritics or tatweel, alef forms, ة and ى
const folded = (column: Prisma.Sql) =>
  Prisma.sql`translate(regexp_replace(lower(${column}), ${MARKS_PATTERN}, '', 'g'), ${ARABIC_FOLD_FROM}, ${ARABIC_FOLD_TO})`;

/**
 * articles matching the keywords: ordered by title keyword hits, then content hits, then newest
 * @param keywords folded keywords (arabicKeywords), at least one
 * @param limit the most articles to return
 */
export async function searchAgentArticles(keywords: string[], limit: number): Promise<AgentArticleRow[]> {
  if (keywords.length === 0) return [];

  // each keyword counts once per side (1 when the folded text contains it)
  const hits = (column: Prisma.Sql) =>
    Prisma.join(
      keywords.map((k) => Prisma.sql`(${column} LIKE ${`%${k}%`})::int`),
      " + ",
    );

  // the title and body are folded once per article (f), then matched (m)
  return prisma.$queryRaw<AgentArticleRow[]>`
    WITH f AS (
      SELECT
        a.aid,
        a.title,
        LEFT(a.article, 400) AS head,
        LENGTH(a.article)::int AS length,
        a.image,
        a.created_at,
        c.name AS author,
        ${folded(Prisma.sql`a.title`)} AS ft,
        ${folded(Prisma.sql`a.article`)} AS fb
      FROM "articles" a
      LEFT JOIN "consultants" c ON c."cid" = a."consultantId"
      WHERE a.status = ${ArticleState.PUBLISHED}::"ArticleState"
        -- platform only: no article by a center consultant (articles without a consultant stay)
        AND NOT EXISTS (
          SELECT 1 FROM "consultants" cx
          WHERE cx."cid" = a."consultantId" AND cx."centerId" IS NOT NULL
        )
    ),
    m AS (
      SELECT f.*, (${hits(Prisma.sql`f.ft`)}) AS title_hits, (${hits(Prisma.sql`f.fb`)}) AS body_hits
      FROM f
    )
    SELECT aid, title, head, length, image, created_at, author
    FROM m
    WHERE title_hits + body_hits > 0
    ORDER BY title_hits DESC, body_hits DESC, created_at DESC
    LIMIT ${limit}
  `;
}
