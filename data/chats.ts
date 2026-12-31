import "server-only";
import { checkMessageWithAI } from "@/lib/api/ai/chat-guard";
// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { PaymentState, UserRole } from "@/lib/generated/prisma/enums";

// prisma data
import { type MeetingLogActor, writeMeetingLog } from "./meeting-log";
import { getMessageBlock } from "./user-blocks";

// lib
import { scheduleChatMessageNotice } from "@/lib/notifications/mobile/notify/chat";
import { scheduleChatMessageLive, scheduleChatRefresh } from "@/lib/api/realtime/chat-events";
import { timeZone } from "@/utils/date";
import { differenceInHours } from "date-fns";

// create a new message
interface NewMessage {
  mid: string;
  content?: string;
  sender?: UserRole;
  participantId: string;
  fileUrl?: string;
  fileType?: string;
  fileName?: string;
  // the app's send: its own id for the message, echoed on the sender's live copy
  nonce?: string;
}

export async function createMeetingMessage(payload: NewMessage) {
  // payload validate
  const { mid, content, sender, participantId, fileUrl, fileType, fileName, nonce } =
    payload;

  // valdiate
  if (!participantId) return { error: "participantId is required" };

  // valdiate
  if (!content?.trim() && !fileUrl)
    return { error: "Message must have content or a file" };

  try {
    // get meeting
    const meeting = await prisma.meeting.findUnique({
      where: { mid },
      select: {
        mid: true,
        session: true,
        orderId: true,
        blocked: true,
        clientReadAt: true,
        ownerReadAt: true,
        participants: true,
        orders: {
          select: {
            author: true,
            name: true,
            phone: true,
            consultant: {
              select: {
                userId: true,
                name: true,
                phone: true,
              },
            },
          },
        },
      },
    });

    // validate
    if (!meeting) return { error: "Meeting not found" };

    // get participant
    const participant = meeting.participants.find(
      (p) => p.participant === participantId,
    );

    // validate
    if (!participant) return { error: "Participant not found in this meeting" };

    // current sender role
    const currentSender = sender ?? participant.role;

    // either side blocked the other (UserBlock): nothing is saved or sent, from the app or the website
    const block = await getMessageBlock(
      currentSender,
      meeting.orders.author,
      meeting.orders.consultant.userId,
    );
    if (block) return block;

    // check message for phones or urls
    if (content) {
      const hasContactInfo = await checkMessageWithAI(content);

      // validate
      if (hasContactInfo)
        return {
          error: "عفواً، لا يُسمح بتبادل وسائل التواصل الخارجي أو الروابط.",
        };
    }

    // create message
    const message = await prisma.orderMessage.create({
      data: {
        orderId: meeting.orderId,
        meetingId: mid,
        content: content?.trim() ?? "",
        sender: currentSender,
        fileUrl: fileUrl ?? null,
        fileType: fileType ?? null,
        fileName: fileName ?? null,
      },
    });

    // tell the receiver after the response: an app push for every message when they have the
    // app, else the whatsapp for the sender's first message of the riyadh day; nothing for a
    // blocked client (lib/notifications/mobile/notify/chat.ts). never delays or fails the send
    scheduleChatMessageNotice({ sender: currentSender, message, meeting });

    // live to whoever has this chat open in the app (the realtime server), after the response;
    // never delays or fails the send (polling and the push cover a miss)
    scheduleChatMessageLive(mid, message, meeting.blocked, nonce);

    return { success: true, data: message };
  } catch {
    return null;
  }
}

// is this file already in this meeting's chat? the app's attachment token is good for 30 minutes,
// and this makes it single use: a second send of the same upload is refused
export async function chatFileAlreadySent(mid: string, fileUrl: string): Promise<boolean> {
  const message = await prisma.orderMessage.findFirst({
    where: { meetingId: mid, fileUrl },
    select: { id: true },
  });
  return !!message;
}

export async function getChatMeeting(mid: string) {
  try {
    const meeting = await prisma.meeting.findUnique({
      where: { mid },
      include: {
        participants: true,
        orders: {
          include: {
            payment: {
              select: { payment: true },
            },
            consultant: {
              select: {
                cid: true,
                // the consultant's account (null for a center consultant): server-side only
                userId: true,
                name: true,
                title: true,
                image: true,
                gender: true,
                // a center consultant's page lives under its center
                center: { select: { slug: true } },
              },
            },
          },
        },
      },
    });

    return meeting;
  } catch {
    return null;
  }
}

export async function getMeetingData(mid: string) {
  try {
    if (!mid) return;

    const meeting = await prisma.meeting.findUnique({
      where: { mid },
      include: {
        participants: true,
        orders: {
          include: {
            consultant: {
              select: {
                name: true,
                title: true,
                image: true,
              },
            },
          },
        },
        // messages scoped to this meeting
        orderMessages: {
          where: { meetingId: mid },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            content: true,
            sender: true,
            fileUrl: true,
            fileType: true,
            fileName: true,
            createdAt: true,
            blocked: true,
          },
        },
      },
    });

    if (!meeting) return { error: "Meeting not found" };

    return {
      success: true,
      data: {
        mid: meeting.mid,
        date: meeting.date,
        time: meeting.time,
        duration: meeting.duration,
        session: meeting.session,
        order: {
          oid: meeting.orders.oid,
          due_at: meeting.orders.due_at,
          consultant: meeting.orders.consultant,
        },
        participants: meeting.participants,
        messages: meeting.orderMessages,
        blocked: meeting.blocked,
      },
    };
  } catch {
    return null;
  }
}

// actor: the signed-in consultant from the action's session (null when the consultant came
// in with the participant token instead), only for the meeting log
export async function toggleUserBlock(
  mid: string,
  shouldBlock: boolean,
  actor: MeetingLogActor = null,
) {
  try {
    const meeting = await prisma.meeting.findUnique({
      where: { mid },
      select: {
        orderId: true,
        session: true,
        blocked: true,
        orders: { select: { author: true, consultant: { select: { userId: true } } } },
      },
    });

    if (!meeting) return { error: "Meeting not found" };

    await prisma.$transaction(async (tx) => {
      // 1. Update the meeting block status
      await tx.meeting.update({
        where: { mid },
        data: { blocked: shouldBlock },
      });

      // 2. If blocking, insert a marker message
      if (shouldBlock) {
        await tx.orderMessage.create({
          data: {
            orderId: meeting.orderId,
            meetingId: mid,
            content: "تم الحظر",
            sender: "OWNER",
            blocked: true,
          },
        });
      }

      // 3. Unblocking also ends the consultant's block made in the app, or the client would stay
      // refused with nothing on the website to undo it
      const consultantUserId = meeting.orders.consultant.userId;
      if (!shouldBlock && consultantUserId) {
        await tx.userBlock.deleteMany({
          where: { blockerId: consultantUserId, blockedId: meeting.orders.author },
        });
      }
    });

    // meeting log, only when blocked flipped. after the transaction, and it never throws
    if (meeting.blocked !== shouldBlock)
      await writeMeetingLog({
        meetingId: mid,
        orderId: meeting.orderId,
        session: meeting.session,
        action: "BLOCKED",
        source: "SITE",
        actor,
        before: { blocked: meeting.blocked },
        after: { blocked: shouldBlock },
      });

    // the consultant's open chat in the app reloads (the marker, the hidden client messages)
    scheduleChatRefresh(mid);

    return { success: true };
  } catch (err) {
    console.error("[TOGGLE_BLOCK]", err);
    return { error: "Internal error" };
  }
}

export async function getChatList(author: string, role: UserRole) {
  try {
    const isOwner = role === UserRole.OWNER;

    const meetings = await prisma.meeting.findMany({
      where: {
        // scope to this user's meetings based on their role
        orders: isOwner
          ? {
              // OWNER → match via consultant's userId
              consultant: { userId: author },
              payment: { payment: PaymentState.PAID },
            }
          : {
              // CLIENT → match via order.author
              author,
              payment: { payment: PaymentState.PAID },
            },
      },
      include: {
        participants: true,
        orderMessages: {
          where: { blocked: false },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        orders: {
          include: {
            payment: { select: { payment: true } },
            consultant: {
              select: {
                cid: true,
                name: true,
                image: true,
                gender: true,
              },
            },
          },
        },
      },
      orderBy: { date: "desc" },
    });

    const { iso: nowInRiyadh } = timeZone();

    // Keep only meetings within 72h of their scheduled date+time
    const openMeetings = meetings.filter((m) => {
      try {
        const meetingDateTime = new Date(`${m.date}T${m.time}`);
        if (isNaN(meetingDateTime.getTime())) return false;
        const diffHours = differenceInHours(nowInRiyadh, meetingDateTime);
        return diffHours < 100;
      } catch {
        return false;
      }
    });

    const chats = await Promise.all(
      openMeetings.map(async (m) => {
        // the other side's messages after this side's read time (the website chat page and the
        // app both set it); no read time yet = all of them, as before
        const readAt = isOwner ? m.ownerReadAt : m.clientReadAt;
        const unreadCount = await prisma.orderMessage.count({
          where: {
            meetingId: m.mid,
            sender: { not: role },
            blocked: false,
            ...(readAt ? { createdAt: { gt: readAt } } : {}),
          },
        });

        const lastMessage = m.orderMessages[0] ?? null;

        // find the participant record that belongs to the current user's role
        const myParticipant = m.participants.find((p) => p.role === role);
        const otherParticipant = m.participants.find((p) => p.role !== role);

        return {
          mid: m.mid,
          session: m.session,
          date: m.date,
          time: m.time,
          orderOid: m.orders.oid,
          clientName: m.orders.name,
          consultant: m.orders.consultant,
          unreadCount,
          lastMessage: lastMessage
            ? {
                content: lastMessage.content,
                fileType: lastMessage.fileType,
                createdAt: lastMessage.createdAt,
                sender: lastMessage.sender,
              }
            : null,
          myParticipantId: myParticipant?.participant ?? null,
          otherParticipantId: otherParticipant?.participant ?? null,
        };
      }),
    );

    return chats;
  } catch {
    return null;
  }
}

// who may act in a meeting chat: its participants (by their random token) and its consultant
export async function getMeetingAccess(mid: string) {
  if (!mid) return null;

  try {
    return await prisma.meeting.findUnique({
      where: { mid },
      select: {
        participants: { select: { participant: true, role: true } },
        orders: { select: { consultant: { select: { userId: true } } } },
      },
    });
  } catch {
    return null;
  }
}
