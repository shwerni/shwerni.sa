import "server-only";

// packages
import { z } from "zod";

// utils
import { HttpError } from "@/lib/api/http-error";
import { rateLimit } from "@/lib/rate-limit";
import { telegramAdmin } from "@/lib/api/telegram/telegram";

// prisma data
import { getChatSides } from "@/data/user-blocks";
import type { ChatMessageRow } from "@/data/mobile/owner-chats";

// prisma types
import { UserRole } from "@/lib/generated/prisma/enums";

// a chat report from the app (the chat, or one message of the other side), sent to the admins on
// telegram. nothing is stored; everything but the reason and the note is read on the server

const REASONS = {
  abuse: "إساءة أو ألفاظ غير لائقة",
  harassment: "تحرش أو مضايقة",
  spam: "رسائل مزعجة أو احتيال",
  contact: "طلب التواصل أو الدفع خارج شاورني",
  other: "سبب آخر",
} as const;

export const ChatReportSchema = z.object({
  reason: z.enum(["abuse", "harassment", "spam", "contact", "other"]),
  note: z.string().trim().min(1).max(500).optional(),
  messageId: z.string().min(1).max(64).optional(),
});

const TEXT_MAX = 500;

// telegram's html mode: an unescaped "<" in a message makes telegram refuse the whole report
const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const riyadhTime = (date: Date) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Riyadh",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);

interface ReportInput {
  // the reporter's side and account, from the session
  side: typeof UserRole.USER | typeof UserRole.OWNER;
  userId: string;
  mid: string;
  // the messages this side can see in their own chat (checked by the route)
  messages: ChatMessageRow[];
  // the request body, unchecked
  body: unknown;
}

/**
 * check a report and send it to the admins. a telegram failure is logged and still answers ok (the
 * reporter has nothing to retry)
 * @throws HttpError 400 for a bad body or a message that isn't the other side's in this chat, 429
 * past 10 reports an hour
 */
export async function reportChat({ side, userId, mid, messages, body }: ReportInput) {
  const parsed = ChatReportSchema.safeParse(body);
  if (!parsed.success) throw new HttpError("بيانات خاطئة", 400);
  const { reason, note, messageId } = parsed.data;

  const otherSide = side === UserRole.USER ? UserRole.OWNER : UserRole.USER;
  const message = messageId
    ? messages.find((row) => row.id === messageId && row.sender === otherSide && !row.blocked)
    : null;
  if (messageId && !message) throw new HttpError("بيانات خاطئة", 400);

  if (!(await rateLimit(`chat-report:${userId}`, { limit: 10, window: "1 h" }))) {
    throw new HttpError("تم إرسال بلاغات كثيرة، حاول لاحقًا", 429);
  }

  const sides = await getChatSides(mid);
  if (!sides) throw new HttpError("not found", 404);

  const fromClient = side === UserRole.USER;
  const client = { name: sides.client.name, id: sides.clientId ?? "زائر", phone: sides.client.phone };
  const consultant = {
    name: sides.consultant.name,
    id: sides.consultant.userId ?? "بدون حساب",
    phone: sides.consultant.phone,
  };
  const reporter = fromClient ? client : consultant;
  const reported = fromClient ? consultant : client;

  const lines = [
    "🚩 بلاغ محادثة",
    `السبب: ${REASONS[reason]}`,
    "",
    `المبلِّغ (${fromClient ? "عميل" : "مستشار"}): ${reporter.name}`,
    `user: ${reporter.id}`,
    `phone: ${reporter.phone}`,
    "",
    `المبلَّغ عنه (${fromClient ? "مستشار" : "عميل"}): ${reported.name}`,
    `user: ${reported.id}`,
    `cid: ${sides.consultant.cid}`,
    "",
    `mid: ${mid}`,
    `order: #${sides.oid}`,
    ...(message
      ? [
          "",
          `الرسالة: ${message.id}`,
          ...(message.content ? [message.content.slice(0, TEXT_MAX)] : []),
          ...(message.fileUrl ? [`ملف: ${message.fileUrl}`] : []),
          `أُرسلت: ${riyadhTime(message.createdAt)}`,
        ]
      : []),
    ...(note ? ["", `ملاحظة: ${note}`] : []),
    "",
    `وقت البلاغ: ${riyadhTime(new Date())}`,
  ];

  const sent = await telegramAdmin(escapeHtml(lines.join("\n")));
  if (!sent) console.error(`[chat-report] not delivered mid=${mid} message=${messageId ?? "-"}`);

  return { ok: true as const };
}
