// prisma
import { Prisma } from "@/lib/generated/prisma/client";
import { ApprovalState, ConsultantState } from "@/lib/generated/prisma/enums";

// a platform consultant a client can book: active, published (not hidden or on hold), approved
// (not flagged or rejected) and not a center's. one rule for the coupons a client is shown: the
// agent's getActiveOffers (data/ai-agent/offers.ts) and the /coupons page (data/coupon.ts
// getCoupons), as a relation filter: `consultant: { is: bookableConsultantWhere }`
export const bookableConsultantWhere = {
  status: true,
  statusA: ConsultantState.PUBLISHED,
  approved: ApprovalState.APPROVED,
  centerId: null,
} satisfies Prisma.ConsultantWhereInput;
