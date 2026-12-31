// utils
import { HttpError } from "@/lib/api/http-error";
import { createPostRoute } from "@/lib/api/routes/route-factory";
import { requireApprovedOwner } from "@/lib/auth/require-approved-owner";

// handlers
import { reportChat } from "@/handlers/chats/report";

// data
import { getOwnerChatMeeting, ownerVisibleMessages } from "@/data/mobile/owner-chats";

// prisma types
import { UserRole } from "@/lib/generated/prisma/enums";

// the approved owner reports the client or one of their messages to the admins (telegram). their
// own paid order's meeting only; a closed or blocked chat too
export const POST = createPostRoute<{ ok: true }, { mid: string }>(
  async (request, context) => {
    const { user, consultant } = await requireApprovedOwner(request);
    const { mid } = await context.params;

    const meeting = await getOwnerChatMeeting(consultant.cid, mid);
    if (!meeting) throw new HttpError("not found", 404);

    return reportChat({
      side: UserRole.OWNER,
      userId: user.id,
      mid,
      messages: ownerVisibleMessages(meeting.orderMessages, meeting.blocked),
      body: await request.json().catch(() => null),
    });
  },
  { errorMessage: "حدث خطأ ما برجاء المحاولة مرة اخري" },
);
