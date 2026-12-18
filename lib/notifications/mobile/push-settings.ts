import "server-only";

// data
import {
  getNotificationSettingRows,
  toNotificationSettings,
  type NotificationSettingRow,
} from "@/data/mobile/notification-settings";

// constants
import {
  LEGACY_REMINDER_MINUTES,
  NOTIFICATION_TYPE_SETTING,
  type NotificationSettingKey,
} from "@/constants/notification-settings";

// which pushes a receiver's settings allow (the app's docs/api/notification-settings.md). a user
// without a row keeps today's behaviour: every push, the 5-minute reminder. reading never throws:
// a failed read (the table not pushed yet, a database error) counts as no row, so a notice is
// never lost because of the settings

/**
 * the setting that decides a push of this type, null when it's always sent
 * @param type the notification's type (its category)
 */
export const settingForType = (type: string | null | undefined): NotificationSettingKey | null =>
  (type && NOTIFICATION_TYPE_SETTING[type]) || null;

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
      `[notification-settings] read failed (${code ?? (error as Error)?.name ?? "error"}), using today's behaviour`,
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
    const row = key ? rows.get(item.userId) : undefined;
    return !key || !row || row[key];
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
 * the users among these whose row turns this setting off (no row: not muted)
 * @param userIds receiver ids
 * @param key the setting
 */
export async function mutedUsers(userIds: string[], key: NotificationSettingKey) {
  const rows = await readRows(userIds);
  return new Set([...rows.values()].filter((row) => !row[key]).map((row) => row.userId));
}

/**
 * each user's reminder lead in minutes: the row's lead, or today's 5 minutes without a row
 * @param userIds receiver ids
 */
export async function reminderLeads(userIds: string[]) {
  const rows = await readRows(userIds);
  return new Map(
    userIds.map((userId) => {
      const row = rows.get(userId);
      return [userId, row ? toNotificationSettings(row).reminderLead : LEGACY_REMINDER_MINUTES];
    }),
  );
}
