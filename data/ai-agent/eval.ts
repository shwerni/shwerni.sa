import "server-only";

// shwerni ai agent: the evaluation runner's database side (npm run eval:agent). its conversations
// prepare real drafts under made-up user ids that start with EVAL_KEY_PREFIX (older runs: guest
// keys), and prepareBooking counts them in rate_limit under the same keys; the cleanup deletes
// those rows and nothing else. the booking scenarios' test consultant comes from a fixed pool
// (getEvalConsultantPool), read only

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { ApprovalState, ConsultantState, GenderPreference } from "@/lib/generated/prisma/enums";

// constants
import { EVAL_KEY_PREFIX } from "@/constants/ai-agent/eval";

/**
 * the booking scenarios' test consultants, in a fixed order (lowest cid first): listable
 * (status on, PUBLISHED, APPROVED, the same clause as the agent's search), a platform consultant
 * (no center) who serves both men and women (or the asked audience, for the audience scenarios).
 * the fixture takes the first one with free times
 * @param limit how many to read
 * @param audience who they serve (Consultant.preference)
 */
export async function getEvalConsultantPool(limit: number, audience: GenderPreference = GenderPreference.BOTH) {
  return prisma.consultant.findMany({
    where: {
      status: true,
      statusA: ConsultantState.PUBLISHED,
      approved: ApprovalState.APPROVED,
      centerId: null,
      preference: audience,
    },
    select: { cid: true, name: true, gender: true, category: true },
    orderBy: { cid: "asc" },
    take: limit,
  });
}

// the rate-limit keys prepareBooking (lib/ai-agent/booking.ts) and the order tools
// (lib/ai-agent/orders.ts) write for an eval client
const EVAL_RATE_KEYS = [
  `ai-agent:draft:user:${EVAL_KEY_PREFIX}`,
  `ai-agent:draft:guest:${EVAL_KEY_PREFIX}`,
  `ai-agent:draft-ip:${EVAL_KEY_PREFIX}`,
  `ai-agent:orders:${EVAL_KEY_PREFIX}`,
  `ai-agent:consultant:${EVAL_KEY_PREFIX}`,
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
