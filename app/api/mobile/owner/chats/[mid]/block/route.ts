// utils
import { HttpError } from "@/lib/api/http-error";
import { createPatchRoute } from "@/lib/api/routes/route-factory";
import { requireApprovedOwner } from "@/lib/auth/require-approved-owner";

// handlers
import { ChatBlockSchema, setOwnerBlock } from "@/handlers/chats/blocks";

// data
import { getOwnerChatMeeting } from "@/data/mobile/owner-chats";

// the approved owner blocks or unblocks this chat's client: the website's block of the chat, and
// every chat between them. their own paid order's meeting only; a closed chat too
export const PATCH = createPatchRoute<{ blocked: boolean }, { mid: string }>(
  async (request, context) => {
    const { user, consultant } = await requireApprovedOwner(request);
    const { mid } = await context.params;

    if (!(await getOwnerChatMeeting(consultant.cid, mid))) throw new HttpError("not found", 404);

    const parsed = ChatBlockSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError("بيانات خاطئة", 400);

    const actor = { id: user.id, name: user.name, role: user.role };
    return setOwnerBlock(actor, mid, parsed.data.blocked);
  },
  { errorMessage: "failed to save" },
);
