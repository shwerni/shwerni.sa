// utils
import { HttpError } from "@/lib/api/http-error";
import { createPostRoute } from "@/lib/api/routes/route-factory";
import { requireMobileUser } from "@/lib/auth/require-mobile-user";

// handlers
import { reportChat } from "@/handlers/chats/report";

// data
import { clientVisibleMessages, getClientChatMeeting } from "@/data/mobile/client-chats";

// prisma types
import { UserRole } from "@/lib/generated/prisma/enums";

// the client reports the consultant or one of their messages to the admins (telegram). their own
// paid order's meeting only; a closed or blocked chat too
export const POST = createPostRoute<{ ok: true }, { mid: string }>(
  async (request, context) => {
    const user = await requireMobileUser(request);
    const { mid } = await context.params;

    const meeting = await getClientChatMeeting(user.id, mid);
    if (!meeting) throw new HttpError("not found", 404);

    return reportChat({
      side: UserRole.USER,
      userId: user.id,
      mid,
      messages: clientVisibleMessages(meeting.orderMessages),
      body: await request.json().catch(() => null),
    });
  },
  { errorMessage: "حدث خطأ ما برجاء المحاولة مرة اخري" },
);
