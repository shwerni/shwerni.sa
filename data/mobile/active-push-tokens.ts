import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// a push token the app hasn't registered (opened, signed in) for this long is inactive: the
// receiver counts as without the app (the same 30 days as the chat notice)
export const ACTIVE_PUSH_TOKEN_MS = 30 * 86_400_000;

/**
 * the users among these with an active app push token
 * @param userIds the receivers
 * @param now the current time in ms
 */
export async function usersWithActiveApp(userIds: string[], now: number = Date.now()): Promise<Set<string>> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return new Set();

  const tokens = await prisma.pushToken.findMany({
    where: { userId: { in: unique }, lastSeenAt: { gte: new Date(now - ACTIVE_PUSH_TOKEN_MS) } },
    select: { userId: true },
  });
  return new Set(tokens.map((token) => token.userId));
}
