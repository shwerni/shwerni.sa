// utils
import { sendNotification } from "@/lib/notifications/mobile/send-notification";
import { Reservation } from "@/types/admin";
import { meetingDateTime, meetingLabel } from "@/utils/date";
import { OrderOrigin, OrderType } from "@/lib/generated/prisma/enums";
import { reminderLeads } from "@/lib/notifications/mobile/push-settings";
import {
  FIXED_REMINDER_MINUTES,
  NOTIFICATION_SETTING_DEFAULTS,
  REMINDER_LEAD_LABELS,
} from "@/constants/notification-settings";

// data
import { deletePendingReminders } from "@/data/mobile/session-reminders";

// the order fields a session notice uses (a Reservation, or a package order's next session)
export interface SessionNoticeOrder {
  oid: number;
  author: string;
  name: string;
  type: OrderType;
  consultant: { name: string; userId: string | null };
}

// the meeting a session notice is about
export interface SessionNoticeMeeting {
  mid: string;
  date: string;
  time: string;
}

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
 * each side's reminder lead (client and consultant separately; the default without a settings row)
 * @param order the order
 * @returns the lead of a receiver
 */
async function leadsOf(order: SessionNoticeOrder) {
  const leads = await reminderLeads(
    [order.author, order.consultant.userId].filter((id): id is string => !!id),
  );
  return (userId: string) => leads.get(userId) ?? NOTIFICATION_SETTING_DEFAULTS.reminderLead;
}

/**
 * one receiver's reminders of a session (reminderPlan), as SESSION_REMINDER rows the cron
 * dispatch pushes, each holding its meeting
 * @param userId the receiver
 * @param plan the reminders
 * @param title the reminder's title
 * @param text its text, by the "تبدأ …" words
 * @param oid the order (the reminder's target)
 * @param mid the meeting
 */
async function sendReminders(
  userId: string,
  plan: ReturnType<typeof reminderPlan>,
  title: string,
  text: (label: string) => string,
  oid: number,
  mid: string,
) {
  for (const reminder of plan) {
    await sendNotification({
      userId,
      type: "scheduled",
      title,
      description: text(reminder.label),
      category: "SESSION_REMINDER",
      targetId: String(oid),
      actionCategory: "reservation-reminder",
      timeToSend: reminder.at,
      meetingId: mid,
    });
  }
}

// the client's reminders of a session
const clientReminders = (
  order: SessionNoticeOrder,
  meeting: SessionNoticeMeeting,
  plan: ReturnType<typeof reminderPlan>,
) =>
  sendReminders(
    order.author,
    plan,
    "🔔 تذكير بجلستك",
    (label) =>
      `جلستك مع المستشار ${order.consultant.name} تبدأ ${label}، رقم الطلب #${order.oid}، نتمنى لك حضورًا موفقًا 🌸`,
    order.oid,
    meeting.mid,
  );

// the consultant's reminders of a session
const consultantReminders = (
  order: SessionNoticeOrder,
  userId: string,
  meeting: SessionNoticeMeeting,
  plan: ReturnType<typeof reminderPlan>,
) =>
  sendReminders(
    userId,
    plan,
    "🔔 تذكير بجلستك القادمة",
    (label) =>
      `جلستك مع العميل ${order.name} تبدأ ${label}، رقم الطلب #${order.oid}، نتمنى لك جلسة موفقة 🌿`,
    order.oid,
    meeting.mid,
  );

/**
 * the order-confirmation notifications: for the client an instant confirmation and the reminders,
 * for the consultant (a scheduled order) a new-booking notice and the reminders
 */
export async function mobileNotifyOrderConfirmed(order: Reservation) {
  const meeting = order.meeting?.[0];
  if (!meeting) return;

  await mobileNotifySessionConfirmed(order, meeting);
}

/**
 * one session's confirmation notifications (an order's first session, or a package's next one):
 * the client's confirmation and reminders; for a scheduled order the consultant's new-booking
 * notice and reminders
 * @param order the order
 * @param meeting the confirmed session
 */
export async function mobileNotifySessionConfirmed(
  order: SessionNoticeOrder,
  meeting: SessionNoticeMeeting,
) {
  const sessionStart = meetingDateTime(meeting.date, meeting.time);
  const now = new Date();
  const meetingLine = meetingLabel(meeting.date, meeting.time);

  // each receiver's own lead (client and consultant separately); an INSTANT order has no reminders
  const leadOf = order.type !== OrderType.INSTANT ? await leadsOf(order) : null;
  const planFor = (userId: string) =>
    reminderPlan(sessionStart, leadOf ? leadOf(userId) : NOTIFICATION_SETTING_DEFAULTS.reminderLead, now);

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
    await clientReminders(order, meeting, planFor(order.author));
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
    await consultantReminders(
      order,
      order.consultant.userId,
      meeting,
      planFor(order.consultant.userId),
    );
  }
}

/**
 * a paid order was refunded: the client is told the amount came back; for a scheduled order the
 * consultant is told the session is off (an instant one's ring is cancelled instead). both are
 * transactional (no setting decides them) and land on the default channel
 * @param order the refunded order, with its meetings
 */
export async function mobileNotifyRefunded(
  order: SessionNoticeOrder & { meeting?: SessionNoticeMeeting[] },
) {
  await sendNotification({
    userId: order.author,
    type: "instant",
    title: "تم استرداد مبلغ جلستك",
    description: `تم استرداد مبلغ جلستك مع المستشار ${order.consultant.name}، رقم الطلب #${order.oid}`,
    category: "ORDER_REFUNDED",
    targetId: String(order.oid),
  });

  if (order.type === OrderType.INSTANT || !order.consultant.userId) return;

  // a single session's time; a package's sessions are the order's
  const meeting = order.meeting?.length === 1 ? order.meeting[0] : null;
  await sendNotification({
    userId: order.consultant.userId,
    type: "instant",
    title: "أُلغيت جلسة",
    description: `أُلغيت جلسة العميل ${order.name}${meeting ? ` (${meetingLabel(meeting.date, meeting.time)})` : ""}، رقم الطلب #${order.oid}`,
    category: "SESSION_CANCELLED",
    targetId: String(order.oid),
  });
}

/**
 * a session moved (the reschedule link): its reminders not sent yet are deleted and, for a
 * scheduled app order, made again for the new time (each side's own lead). both sides get the new
 * time: transactional (no setting decides it), opening the session (SESSION_RESCHEDULED, the
 * meeting id)
 * @param order the order, with its origin
 * @param meeting the moved meeting, at its new date and time
 */
export async function mobileNotifyRescheduled(
  order: SessionNoticeOrder & { origin: OrderOrigin },
  meeting: SessionNoticeMeeting & { orderId: number; session: number },
) {
  await deletePendingReminders(meeting);

  if (order.origin === OrderOrigin.APP && order.type !== OrderType.INSTANT) {
    const leadOf = await leadsOf(order);
    const sessionStart = meetingDateTime(meeting.date, meeting.time);
    const now = new Date();
    await clientReminders(order, meeting, reminderPlan(sessionStart, leadOf(order.author), now));
    if (order.consultant.userId) {
      const userId = order.consultant.userId;
      await consultantReminders(order, userId, meeting, reminderPlan(sessionStart, leadOf(userId), now));
    }
  }

  const description = `تم تغيير موعد جلستك إلى ${meetingLabel(meeting.date, meeting.time)}، رقم الطلب #${order.oid}`;
  for (const userId of [order.author, order.consultant.userId]) {
    if (!userId) continue;
    await sendNotification({
      userId,
      type: "instant",
      title: "🔔 تغيير موعد الجلسة",
      description,
      category: "SESSION_RESCHEDULED",
      targetId: meeting.mid,
      meetingId: meeting.mid,
    });
  }
}