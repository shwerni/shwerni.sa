// the app's notification settings (الإعدادات): GET / PATCH /api/mobile/settings/notifications.
// contract: the app's docs/api/notification-settings.md

// the reminder leads the app offers, in minutes before the session
export const REMINDER_LEADS = [15, 60, 1440] as const;
export type ReminderLead = (typeof REMINDER_LEADS)[number];

// an account without a settings row keeps today's reminder: 5 minutes before the start
export const LEGACY_REMINDER_MINUTES = 5;

// the reminder text's "تبدأ …" part per lead
export const REMINDER_LEAD_LABELS: Record<number, string> = {
  [LEGACY_REMINDER_MINUTES]: `خلال ${LEGACY_REMINDER_MINUTES} دقائق`,
  15: "خلال ١٥ دقيقة",
  60: "خلال ساعة",
  1440: "غدًا في نفس الموعد",
};

// the switchable kinds (the row's boolean columns)
export type NotificationSettingKey = "messages" | "reminders" | "promotions" | "newBookings";

// the full settings, as GET and PATCH answer them
export interface NotificationSettings {
  messages: boolean;
  reminders: boolean;
  reminderLead: ReminderLead;
  promotions: boolean;
  newBookings: boolean;
}

// a new row's values (the schema's defaults): offers are opt-in
export const NOTIFICATION_SETTING_DEFAULTS: NotificationSettings = {
  messages: true,
  reminders: true,
  reminderLead: 60,
  promotions: false,
  newBookings: true,
};

// which setting decides a push, by the notification's type (its category). a type not listed
// is always pushed: ORDER_CONFIRMED, INSTANT_BOOKED, GATEWAY_PAYOUT, calls, account and payment
// notices. campaigns use "promotions" (campaign-fanout.ts)
export const NOTIFICATION_TYPE_SETTING: Record<string, NotificationSettingKey> = {
  CHAT_MESSAGE: "messages",
  SESSION_REMINDER: "reminders",
  NEW_BOOKING: "newBookings",
  MARKETING_CONSULTANTS: "promotions",
  COUPON: "promotions",
  SEASONAL_OFFER: "promotions",
  REVIEW_REMINDER: "promotions",
  LINK: "promotions",
};
