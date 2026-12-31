// utils
import { createGetRoute } from "@/lib/api/routes/route-factory";
import { requireMobileUser } from "@/lib/auth/require-mobile-user";

// data
import { getClientBlocks, type ClientBlock } from "@/data/user-blocks";

// the consultants the signed-in client blocked, newest first
export const GET = createGetRoute<{ blocks: ClientBlock[] }>(
  async (request) => {
    const user = await requireMobileUser(request);
    return { blocks: await getClientBlocks(user.id) };
  },
  { errorMessage: "failed to fetch" },
);
