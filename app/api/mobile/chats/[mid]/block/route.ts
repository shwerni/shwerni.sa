// utils
import { HttpError } from "@/lib/api/http-error";
import { createPatchRoute } from "@/lib/api/routes/route-factory";
import { requireMobileUser } from "@/lib/auth/require-mobile-user";

// handlers
import { ChatBlockSchema, setClientBlock } from "@/handlers/chats/blocks";

// data
import { getClientChatMeeting } from "@/data/mobile/client-chats";

// the client blocks or unblocks this chat's consultant, in every chat between them. their own paid
// order's meeting only; a closed chat too. sessions, calls and refunds aren't affected
export const PATCH = createPatchRoute<{ blocked: boolean }, { mid: string }>(
  async (request, context) => {
    const user = await requireMobileUser(request);
    const { mid } = await context.params;

    if (!(await getClientChatMeeting(user.id, mid))) throw new HttpError("not found", 404);

    const parsed = ChatBlockSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError("بيانات خاطئة", 400);

    return setClientBlock(user.id, mid, parsed.data.blocked);
  },
  { errorMessage: "failed to save" },
);
