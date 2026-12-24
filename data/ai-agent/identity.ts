import "server-only";

// shwerni ai agent: the database side of who the agent talks to (lib/ai-agent/client.ts)

// prisma db
import prisma from "@/lib/database/db";

/**
 * the account's platform consultant id, or null: no consultant linked to it, or a center's
 * consultant (centerId set), which never gets the consultant mode
 * @param userId the session's user id
 */
export async function getAgentConsultantCid(userId: string): Promise<number | null> {
  const consultant = await prisma.consultant.findFirst({
    where: { userId, centerId: null },
    select: { cid: true },
  });
  return consultant?.cid ?? null;
}
