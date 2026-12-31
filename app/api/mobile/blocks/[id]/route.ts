// utils
import { createDeleteRoute } from "@/lib/api/routes/route-factory";
import { requireMobileUser } from "@/lib/auth/require-mobile-user";

// handlers
import { removeClientBlock } from "@/handlers/chats/blocks";

// the signed-in client removes one of their own blocks (anything else is a 404)
export const DELETE = createDeleteRoute<{ blocked: boolean }, { id: string }>(
  async (request, context) => {
    const user = await requireMobileUser(request);
    return removeClientBlock(user.id, (await context.params).id);
  },
  { errorMessage: "failed to save" },
);
