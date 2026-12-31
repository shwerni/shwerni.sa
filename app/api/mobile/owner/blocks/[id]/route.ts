// utils
import { createDeleteRoute } from "@/lib/api/routes/route-factory";
import { requireApprovedOwner } from "@/lib/auth/require-approved-owner";

// handlers
import { removeOwnerBlock } from "@/handlers/chats/blocks";

// the approved owner removes one of their own blocks (anything else is a 404), and the chats'
// blocks with that client
export const DELETE = createDeleteRoute<{ blocked: boolean }, { id: string }>(
  async (request, context) => {
    const { user } = await requireApprovedOwner(request);
    const actor = { id: user.id, name: user.name, role: user.role };
    return removeOwnerBlock(actor, (await context.params).id);
  },
  { errorMessage: "failed to save" },
);
