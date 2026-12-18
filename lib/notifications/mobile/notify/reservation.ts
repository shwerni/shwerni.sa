// utils
import { sendNotification } from "@/lib/notifications/mobile/send-notification";
import { Reservation } from "@/types/admin";
import { meetingDateTime, meetingLabel } from "@/utils/date";
import { OrderType } from "@/lib/generated/prisma/enums";
import { reminderLeads } from "@/lib/notifications/mobile/push-settings";
import {
  FIXED_REMINDER_MINUTES,
  NOTIFICATION_SETTING_DEFAULTS,
  REMINDER_LEAD_LABELS,
} from "@/constants/notification-settings";

/**
 * a receiver's reminders, each with when it goes out and its "تبدأ …" words:
 * - the lead reminder at start − lead (the app's settings; 60 minutes without a settings row).
 *   left out when that time has already passed at booking, or would land less than
 *   FIXED_REMINDER_MINUTES before the start
 * - the fixed "starting now" notice, today's rule: 5 minutes before, or at the start when booked
 *   later than that
 * both are SESSION_REMINDER rows; the cron dispatch pushes them only while reminders are on. a lead
 * changed later doesn't move reminders already created
 * @param sessionStart the session's start
 * @param lead the receiver's lead in minutes
 * @param now the booking time
 */
export const reminderPlan = (sessionStart: Date, lead: number, now: Date) => {
  const start = sessionStart.getTime();
  const plan: { at: Date; label: string }[] = [];

  const leadAt = new Date(start - lead * 60_000);
  const landsEarlyEnough = start - leadAt.getTime() >= FIXED_REMINDER_MINUTES * 60_000;
  if (leadAt > now && landsEarlyEnough) {
    plan.push({ at: leadAt, label: REMINDER_LEAD_LABELS[lead] });
  }

  const fixedAt = new Date(start - FIXED_REMINDER_MINUTES * 60_000);
  plan.push({
    at: fixedAt > now ? fixedAt : sessionStart,
    label: REMINDER_LEAD_LABELS[FIXED_REMINDER_MINUTES],
  });

  return plan;
};

/**
 * the order-confirmation notifications: for the client an instant confirmation and the reminders,
 * for the consultant (a scheduled order) a new-booking notice and the reminders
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
    reminderPlan(sessionStart, leads.get(userId) ?? NOTIFICATION_SETTING_DEFAULTS.reminderLead, now);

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

  // 2. client — the reminders before the session (the lead's and the fixed 5-minute notice). not
  // for an INSTANT order: its start has already passed the reminder time, so it would fire at once
  if (order.type !== OrderType.INSTANT) {
    for (const reminder of planFor(order.author)) {
      await sendNotification({
        userId: order.author,
        type: "scheduled",
        title: "🔔 تذكير بجلستك",
        description: `جلستك مع المستشار ${order.consultant.name} تبدأ ${reminder.label}، رقم الطلب #${order.oid}، نتمنى لك حضورًا موفقًا 🌸`,
        category: "SESSION_REMINDER",
        targetId: String(order.oid),
        actionCategory: "reservation-reminder",
        timeToSend: reminder.at,
      });
    }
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

    // 4. consultant — the reminders before the session (their own lead and the fixed notice)
    for (const reminder of planFor(order.consultant.userId)) {
      await sendNotification({
        userId: order.consultant.userId,
        type: "scheduled",
        title: "🔔 تذكير بجلستك القادمة",
        description: `جلستك مع العميل ${order.name} تبدأ ${reminder.label}، رقم الطلب #${order.oid}، نتمنى لك جلسة موفقة 🌿`,
        category: "SESSION_REMINDER",
        targetId: String(order.oid),
        actionCategory: "reservation-reminder",
        timeToSend: reminder.at,
      });
    }
  }
}