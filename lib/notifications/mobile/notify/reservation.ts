// utils
import { sendNotification } from "@/lib/notifications/mobile/send-notification";
import { Reservation } from "@/types/admin";
import { meetingDateTime, meetingLabel } from "@/utils/date";
import { OrderType } from "@/lib/generated/prisma/enums";
import { reminderLeads } from "@/lib/notifications/mobile/push-settings";
import {
  LEGACY_REMINDER_MINUTES,
  REMINDER_LEAD_LABELS,
} from "@/constants/notification-settings";

/**
 * when a reminder goes out and its "تبدأ …" words: the receiver's lead (the app's settings; 5
 * minutes without a settings row) while that time is still ahead, else 5 minutes before while
 * that is still ahead, else at the start with the 5-minute words (today's rule). a lead changed
 * later doesn't move a reminder already created
 * @param sessionStart the session's start
 * @param lead the receiver's lead in minutes
 * @param now the booking time
 */
export const reminderPlan = (sessionStart: Date, lead: number, now: Date) => {
  for (const minutes of [lead, LEGACY_REMINDER_MINUTES]) {
    const at = new Date(sessionStart.getTime() - minutes * 60_000);
    if (at > now) return { at, label: REMINDER_LEAD_LABELS[minutes] };
  }
  return { at: sessionStart, label: REMINDER_LEAD_LABELS[LEGACY_REMINDER_MINUTES] };
};

/**
 * all four order-confirmation notifications: an instant + reminder pair
 * for the client, and an instant + reminder pair for the consultant
 */
export async function mobileNotifyOrderConfirmed(order: Reservation) {
  const meeting = order.meeting?.[0];
  if (!meeting) return;

  const sessionStart = meetingDateTime(meeting.date, meeting.time);
  const now = new Date();
  const meetingLine = meetingLabel(meeting.date, meeting.time);

  // each receiver's own lead (client and consultant separately); an INSTANT order has no reminders
  const leads =
    order.type !== OrderType.INSTANT
      ? await reminderLeads(
          [order.author, order.consultant.userId].filter((id): id is string => !!id),
        )
      : new Map<string, number>();
  const planFor = (userId: string) =>
    reminderPlan(sessionStart, leads.get(userId) ?? LEGACY_REMINDER_MINUTES, now);

  // 1. client — instant confirmation
  await sendNotification({
    userId: order.author,
    type: "instant",
    title: "🔔 تم تأكيد حجزك",
    description: `حياك الله ${order.name} 🌿، تم تأكيد جلستك مع المستشار ${order.consultant.name} بنجاح. رقم الطلب #${order.oid}، الجلسة ${meetingLine}، ونتمنى لك جلسة مفيدة ✨`,
    category: "ORDER_CONFIRMED",
    targetId: String(order.oid),
    actionCategory: "order-confirmed",
  });

  // 2. client — reminder before session. not for an INSTANT order: its start has already passed
  // the reminder time, so it would fire at once
  if (order.type !== OrderType.INSTANT) {
    const plan = planFor(order.author);
    await sendNotification({
      userId: order.author,
      type: "scheduled",
      title: "🔔 تذكير بجلستك",
      description: `جلستك مع المستشار ${order.consultant.name} تبدأ ${plan.label}، رقم الطلب #${order.oid}، نتمنى لك حضورًا موفقًا 🌸`,
      category: "SESSION_REMINDER",
      targetId: String(order.oid),
      actionCategory: "reservation-reminder",
      timeToSend: plan.at,
    });
  }

  // 3. consultant — instant confirmation. not for an INSTANT order: the consultant gets its own
  // ring + INSTANT_BOOKED push (notify/instant.ts), and a reminder at an already-passed start
  // would fire at once
  if (order.consultant.userId && order.type !== OrderType.INSTANT) {
    await sendNotification({
      userId: order.consultant.userId,
      type: "instant",
      title: "🔔 حجز جديد",
      description: `أهلاً بك مستشارنا الفاضل ${order.consultant.name} ✨، تم تأكيد حجز جلسة جديدة مع العميل ${order.name}. رقم الطلب #${order.oid}، الجلسة ${meetingLine}، نسأل الله لك التوفيق`,
      category: "NEW_BOOKING",
      targetId: String(order.oid),
    });

    // 4. consultant — reminder before session
    const plan = planFor(order.consultant.userId);
    await sendNotification({
      userId: order.consultant.userId,
      type: "scheduled",
      title: "🔔 تذكير بجلستك القادمة",
      description: `جلستك مع العميل ${order.name} تبدأ ${plan.label}، رقم الطلب #${order.oid}، نتمنى لك جلسة موفقة 🌿`,
      category: "SESSION_REMINDER",
      targetId: String(order.oid),
      actionCategory: "reservation-reminder",
      timeToSend: plan.at,
    });
  }
}