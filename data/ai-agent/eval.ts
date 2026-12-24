import "server-only";

// shwerni ai agent: the evaluation runner's cleanup (npm run eval:agent). its conversations
// prepare real drafts under made-up user ids that start with EVAL_KEY_PREFIX (older runs: guest
// keys), and prepareBooking counts them in rate_limit under the same keys; this deletes those rows
// and nothing else

// prisma db
import prisma from "@/lib/database/db";

// constants
import { EVAL_KEY_PREFIX } from "@/constants/ai-agent/eval";

// the rate-limit keys prepareBooking writes for an eval client (lib/ai-agent/booking.ts)
const EVAL_RATE_KEYS = [
  `ai-agent:draft:user:${EVAL_KEY_PREFIX}`,
  `ai-agent:draft:guest:${EVAL_KEY_PREFIX}`,
  `ai-agent:draft-ip:${EVAL_KEY_PREFIX}`,
];

/**
 * delete every draft and draft counter the eval created (any run, so a crashed run's rows go too)
 * @returns how many rows were deleted
 */
export async function deleteEvalRows(): Promise<{ drafts: number; counters: number }> {
  // a guard against an empty prefix ever matching real rows
  if (EVAL_KEY_PREFIX.length < 8) throw new Error("eval key prefix too short");

  const drafts = await prisma.aiAgentBookingDraft.deleteMany({
    where: {
      OR: [
        { userId: { startsWith: EVAL_KEY_PREFIX } },
        { guestKey: { startsWith: EVAL_KEY_PREFIX }, userId: null },
      ],
    },
  });
  const counters = await prisma.rateLimit.deleteMany({
    where: { OR: EVAL_RATE_KEYS.map((key) => ({ key: { startsWith: key } })) },
  });
  return { drafts: drafts.count, counters: counters.count };
}
