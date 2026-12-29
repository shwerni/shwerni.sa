import "server-only";

// shwerni ai agent: the reviews already written for one order. a review has no order column: the
// whatsapp review flow and the agent write the order into its info line ("order: #oid | …", the
// agent's with "session n" after it, data/review.ts acceptWhatsappReview), so that line is the link

// prisma db
import prisma from "@/lib/database/db";

// an order's reviews: the sessions the agent's reviews name, and how many reviews name the order
// (the whatsapp flow's, without a session, included)
export type OrderReviewMarks = { sessions: number[]; total: number };

// "session 3" in an info line, after the order part
const SESSION_MARK = /^order: #\d+ \| session (\d+) \|/;

/**
 * the reviews of one order, from their info lines (any state: a review on hold still counts)
 * @param oid the order
 * @param cid the order's consultant (every review of the order is his)
 */
export async function getOrderReviewMarks(oid: number, cid: number): Promise<OrderReviewMarks> {
  // "order: #12 |" never matches order 123: the space and the bar come right after the number
  const prefix = `order: #${oid} |%`;
  const rows = await prisma.$queryRaw<{ id: string; line: string }[]>`
    SELECT r."id" AS "id", i AS "line"
    FROM "reviews" r, unnest(r."info") AS i
    WHERE r."consultantId" = ${cid}
      AND i LIKE ${prefix}
  `;
  const sessions = rows.flatMap((r) => {
    const mark = SESSION_MARK.exec(r.line);
    return mark ? [Number(mark[1])] : [];
  });
  // a review counts once, whatever lines the dashboard added to it later
  return { sessions: [...new Set(sessions)], total: new Set(rows.map((r) => r.id)).size };
}
