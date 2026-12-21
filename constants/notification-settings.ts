// the app's notification settings (الإعدادات): GET / PATCH /api/mobile/settings/notifications.
// contract: the app's docs/api/notification-settings.md

// the reminder leads the app offers, in minutes before the session
export const REMINDER_LEADS = [15, 60, 1440] as const;
export type ReminderLead = (typeof REMINDER_LEADS)[number];

// today's "starting now" notice: a second, fixed reminder this many minutes before the start, for
// everyone with reminders on, whatever their lead. a lead reminder never lands closer than this
export const FIXED_REMINDER_MINUTES = 5;

// a late dispatch still sends the fixed notice up to this long after the start; a lead reminder
// never goes out once the session started
export const FIXED_REMINDER_GRACE_MS = 60_000;

// the reminder text's "تبدأ …" part per lead (and the fixed notice's)
export const REMINDER_LEAD_LABELS: Record<number, string> = {
  [FIXED_REMINDER_MINUTES]: `خلال ${FIXED_REMINDER_MINUTES} دقائق`,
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

// the android channels the app creates (the app's utils/notifications/channels.ts). a push with no
// channelId lands on the app's "default" channel. chat sends "chat" itself (notify/chat.ts); the
// call ring uses its own native channel
export const NOTIFICATION_CHANNELS = {
  chat: "chat",
  reminders: "reminders",
  bookings: "bookings",
  promotions: "promotions",
} as const;

// the channel of a push, by the setting that decides its type. messages isn't listed: chat keeps
// its own sender
export const NOTIFICATION_SETTING_CHANNEL: Partial<Record<NotificationSettingKey, string>> = {
  reminders: NOTIFICATION_CHANNELS.reminders,
  newBookings: NOTIFICATION_CHANNELS.bookings,
  promotions: NOTIFICATION_CHANNELS.promotions,
};

// types with no setting (always pushed) that still have a channel: an instant booking is a new
// booking for the consultant
export const NOTIFICATION_TYPE_CHANNEL: Record<string, string> = {
  INSTANT_BOOKED: NOTIFICATION_CHANNELS.bookings,
};
