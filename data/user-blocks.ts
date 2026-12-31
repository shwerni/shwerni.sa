import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// prisma data
import { clientLabel } from "@/data/mobile/owner-chats";

// prisma types
import { UserRole, type Gender } from "@/lib/generated/prisma/enums";

// the blocks between a client and a consultant (UserBlock): one row per direction, over every chat
// they have. the website's own block (Meeting.blocked) is per meeting and stays as it is

// who blocked whom between a chat's two sides
export interface PairBlocks {
  byClient: boolean;
  byConsultant: boolean;
}

// a refused message: the app's code and the message shown to the sender
export interface MessageBlock {
  error: string;
  code: "blocked" | "blocked_by_client" | "blocked_by_consultant";
}

const UNBLOCK_FIRST = "ألغِ الحظر لإرسال رسالة";

/**
 * the blocks between a client and a consultant, read in one query
 * @param clientId the order's author ("temp" for a guest: never in a row)
 * @param consultantUserId the consultant's account, null for a center consultant without one
 */
export const getPairBlocks = async (
  clientId: string,
  consultantUserId: string | null,
): Promise<PairBlocks> => {
  if (!clientId || !consultantUserId) return { byClient: false, byConsultant: false };

  const rows = await prisma.userBlock.findMany({
    where: {
      OR: [
        { blockerId: clientId, blockedId: consultantUserId },
        { blockerId: consultantUserId, blockedId: clientId },
      ],
    },
    select: { blockerId: true },
  });

  return {
    byClient: rows.some((row) => row.blockerId === clientId),
    byConsultant: rows.some((row) => row.blockerId === consultantUserId),
  };
};

/**
 * why a message can't be sent while either side blocked the other, or null when it can
 * @param sender the sender's side
 * @param clientId the order's author
 * @param consultantUserId the consultant's account
 */
export const getMessageBlock = async (
  sender: UserRole,
  clientId: string,
  consultantUserId: string | null,
): Promise<MessageBlock | null> => {
  const { byClient, byConsultant } = await getPairBlocks(clientId, consultantUserId);

  if (sender === UserRole.OWNER) {
    if (byConsultant) return { error: UNBLOCK_FIRST, code: "blocked" };
    if (byClient) return { error: "لا يمكنك مراسلة هذا العميل", code: "blocked_by_client" };
    return null;
  }

  if (byClient) return { error: UNBLOCK_FIRST, code: "blocked" };
  if (byConsultant) return { error: "لا يمكنك مراسلة هذا المستشار", code: "blocked_by_consultant" };
  return null;
};

/**
 * the two sides of a meeting's chat, for a block or a report. clientId is null for a guest booking
 * (its author isn't an account: every guest shares "temp", so a row on it would block them all)
 * @param mid the meeting id, after the route's access check
 */
export const getChatSides = async (mid: string) => {
  const meeting = await prisma.meeting.findUnique({
    where: { mid },
    select: {
      blocked: true,
      orders: {
        select: {
          oid: true,
          author: true,
          name: true,
          phone: true,
          consultant: { select: { cid: true, name: true, phone: true, userId: true } },
        },
      },
    },
  });
  if (!meeting) return null;

  const { author, consultant, oid, name, phone } = meeting.orders;
  const account = author
    ? await prisma.user.findUnique({ where: { id: author }, select: { id: true } })
    : null;

  return {
    oid,
    meetingBlocked: meeting.blocked,
    clientId: account?.id ?? null,
    client: { name, phone },
    consultant,
  };
};

/**
 * block or unblock (one row per pair, so repeating either changes nothing)
 * @param blockerId the session's user
 * @param blockedId the other side's account, from the database
 * @param blocked the new state
 */
export const setUserBlock = async (blockerId: string, blockedId: string, blocked: boolean) => {
  if (!blocked) {
    await prisma.userBlock.deleteMany({ where: { blockerId, blockedId } });
    return;
  }

  await prisma.userBlock.upsert({
    where: { blockerId_blockedId: { blockerId, blockedId } },
    create: { blockerId, blockedId },
    update: {},
  });
};

/**
 * the account a user's own block row is about, or null when the row isn't theirs
 * @param blockerId the session's user
 * @param id the row's id from the url
 */
export const getBlockedId = async (blockerId: string, id: string) => {
  const row = await prisma.userBlock.findFirst({
    where: { id, blockerId },
    select: { blockedId: true },
  });
  return row?.blockedId ?? null;
};

/**
 * the meetings between a consultant and a client that carry the per-meeting block
 * @param consultantUserId the consultant's account
 * @param clientId the client's account
 */
export const getBlockedMeetings = async (consultantUserId: string, clientId: string) => {
  const meetings = await prisma.meeting.findMany({
    where: { blocked: true, orders: { author: clientId, consultant: { userId: consultantUserId } } },
    select: { mid: true },
  });
  return meetings.map((meeting) => meeting.mid);
};

const blockRows = (blockerId: string) =>
  prisma.userBlock.findMany({
    where: { blockerId },
    orderBy: { createdAt: "desc" },
    select: { id: true, blockedId: true, createdAt: true },
  });

// GET /api/mobile/blocks -> blocks[]
export interface ClientBlock {
  id: string;
  consultant: { cid: number; name: string; image: string | null; gender: Gender };
  at: string;
}

/**
 * the consultants a client blocked, newest first (public fields only)
 * @param userId the session's user
 */
export const getClientBlocks = async (userId: string): Promise<ClientBlock[]> => {
  const rows = await blockRows(userId);
  if (rows.length === 0) return [];

  const consultants = await prisma.consultant.findMany({
    where: { userId: { in: rows.map((row) => row.blockedId) } },
    select: { userId: true, cid: true, name: true, image: true, gender: true },
  });

  return rows.flatMap((row) => {
    const found = consultants.find((consultant) => consultant.userId === row.blockedId);
    if (!found) return [];
    const { cid, name, image, gender } = found;
    return [{ id: row.id, consultant: { cid, name, image, gender }, at: row.createdAt.toISOString() }];
  });
};

// GET /api/mobile/owner/blocks -> blocks[]
export interface OwnerBlock {
  id: string;
  client: string;
  at: string;
}

/**
 * the clients a consultant blocked, newest first (the short name only, as in the chats)
 * @param userId the session's user
 */
export const getOwnerBlocks = async (userId: string): Promise<OwnerBlock[]> => {
  const rows = await blockRows(userId);
  if (rows.length === 0) return [];

  const users = await prisma.user.findMany({
    where: { id: { in: rows.map((row) => row.blockedId) } },
    select: { id: true, name: true },
  });

  return rows.map((row) => ({
    id: row.id,
    client: clientLabel(users.find((user) => user.id === row.blockedId)?.name ?? "") || "عميل",
    at: row.createdAt.toISOString(),
  }));
};
