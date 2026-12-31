// utils
import { createGetRoute } from "@/lib/api/routes/route-factory";
import { requireApprovedOwner } from "@/lib/auth/require-approved-owner";

// data
import { getOwnerBlocks, type OwnerBlock } from "@/data/user-blocks";

// the clients the approved owner blocked from the app, newest first
export const GET = createGetRoute<{ blocks: OwnerBlock[] }>(
  async (request) => {
    const { user } = await requireApprovedOwner(request);
    return { blocks: await getOwnerBlocks(user.id) };
  },
  { errorMessage: "failed to fetch" },
);
