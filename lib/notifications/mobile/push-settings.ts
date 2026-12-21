import "server-only";

// data
import {
  getNotificationSettingRows,
  toNotificationSettings,
  type NotificationSettingRow,
} from "@/data/mobile/notification-settings";

// constants
import {
  NOTIFICATION_SETTING_CHANNEL,
  NOTIFICATION_SETTING_DEFAULTS,
  NOTIFICATION_TYPE_CHANNEL,
  NOTIFICATION_TYPE_SETTING,
  type NotificationSettingKey,
} from "@/constants/notification-settings";

// which pushes a receiver's settings allow (the app's docs/api/notification-settings.md). a user
// without a row gets the model's defaults: messages, reminders and new bookings on, offers off,
// a 60-minute reminder lead.
// a type with no setting (ORDER_CONFIRMED, INSTANT_BOOKED, …) is always pushed and reads nothing.
// reading never throws: a failed read (the table not pushed yet, a database error) counts as no
// row, so only offers stop, never a booking, message or reminder notice

/**
 * whether a row (or the defaults, without one) allows a setting
 * @param row the user's row, undefined without one
 * @param key the setting
 */
const allows = (row: NotificationSettingRow | undefined, key: NotificationSettingKey) =>
  row ? row[key] : NOTIFICATION_SETTING_DEFAULTS[key];

/**
 * the setting that decides a push of this type, null when it's always sent
 * @param type the notification's type (its category)
 */
export const settingForType = (type: string | null | undefined): NotificationSettingKey | null =>
  (type && NOTIFICATION_TYPE_SETTING[type]) || null;

/**
 * the android channel of a push of this type: reminders, bookings or promotions; undefined keeps
 * the app's default channel (no channelId sent)
 * @param type the notification's type (its category)
 */
export const channelForType = (type: string | null | undefined): string | undefined => {
  if (!type) return undefined;
  const setting = settingForType(type);
  return NOTIFICATION_TYPE_CHANNEL[type] ?? (setting ? NOTIFICATION_SETTING_CHANNEL[setting] : undefined);
};

/**
 * the rows of these users, keyed by user id; empty when the read fails (logged without ids)
 * @param userIds receiver ids
 */
const readRows = async (userIds: string[]) => {
  const unique = [...new Set(userIds)];
  try {
    const rows = await getNotificationSettingRows(unique);
    return new Map<string, NotificationSettingRow>(rows.map((row) => [row.userId, row]));
  } catch (error) {
    const code = (error as { code?: string })?.code;
    console.error(
      `[notification-settings] read failed (${code ?? (error as Error)?.name ?? "error"}), using the defaults`,
    );
    return new Map<string, NotificationSettingRow>();
  }
};

/**
 * for each notice, whether its push may go out (one read for all)
 * @param items receiver and type of each notice
 */
export async function pushAllowedMany(
  items: { userId: string; type: string | null | undefined }[],
): Promise<boolean[]> {
  const ruled = items.filter((item) => settingForType(item.type));
  const rows = ruled.length ? await readRows(ruled.map((item) => item.userId)) : new Map();

  return items.map((item) => {
    const key = settingForType(item.type);
    return !key || allows(rows.get(item.userId), key);
  });
}

/**
 * whether one notice's push may go out
 * @param userId the receiver
 * @param type the notification's type (its category)
 */
export async function pushAllowed(userId: string, type: string | null | undefined) {
  return (await pushAllowedMany([{ userId, type }]))[0];
}

/**
 * the users among these whose settings allow this setting (the defaults without a row), in order
 * @param userIds receiver ids
 * @param key the setting
 */
export async function usersAllowing(userIds: string[], key: NotificationSettingKey) {
  const rows = await readRows(userIds);
  return userIds.filter((userId) => allows(rows.get(userId), key));
}

/**
 * each user's reminder lead in minutes: the row's lead, or the default (60) without a row
 * @param userIds receiver ids
 */
export async function reminderLeads(userIds: string[]) {
  const rows = await readRows(userIds);
  return new Map<string, number>(
    userIds.map((userId) => {
      const row = rows.get(userId);
      return [
        userId,
        row ? toNotificationSettings(row).reminderLead : NOTIFICATION_SETTING_DEFAULTS.reminderLead,
      ];
    }),
  );
}
