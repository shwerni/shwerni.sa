import "server-only";

// prisma db
import prisma from "@/lib/database/db";
import { Prisma } from "@/lib/generated/prisma/client";

// constants
import {
  NOTIFICATION_SETTING_DEFAULTS,
  REMINDER_LEADS,
  type NotificationSettings,
  type ReminderLead,
} from "@/constants/notification-settings";

// the columns the senders and the routes read
const settingSelect = {
  userId: true,
  messages: true,
  reminders: true,
  reminderLead: true,
  promotions: true,
  newBookings: true,
} as const;

export type NotificationSettingRow = Prisma.NotificationSettingGetPayload<{
  select: typeof settingSelect;
}>;

// a unique-constraint race (two first requests at once): the other request created the row
const isUniqueRace = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/**
 * true when the settings table isn't in the database yet (deployed before the schema push)
 * @param error a prisma error
 */
export const isMissingSettingsTable = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021";

/**
 * a row as the app reads it; a lead outside the offered ones (never written by the route)
 * answers the default
 * @param row the stored row
 */
export const toNotificationSettings = (row: NotificationSettingRow): NotificationSettings => ({
  messages: row.messages,
  reminders: row.reminders,
  reminderLead: REMINDER_LEADS.includes(row.reminderLead as ReminderLead)
    ? (row.reminderLead as ReminderLead)
    : NOTIFICATION_SETTING_DEFAULTS.reminderLead,
  promotions: row.promotions,
  newBookings: row.newBookings,
});

/**
 * the settings rows of these users (users without a row are left out)
 * @param userIds receiver ids
 */
export const getNotificationSettingRows = async (
  userIds: string[],
): Promise<NotificationSettingRow[]> => {
  if (userIds.length === 0) return [];
  return prisma.notificationSetting.findMany({
    where: { userId: { in: userIds } },
    select: settingSelect,
  });
};

/**
 * the user's row, created with the defaults when there is none (the first GET)
 * @param userId the session's user id
 */
export const getOrCreateNotificationSettingRow = async (
  userId: string,
): Promise<NotificationSettingRow> => {
  const row = await prisma.notificationSetting.findUnique({
    where: { userId },
    select: settingSelect,
  });
  if (row) return row;

  try {
    return await prisma.notificationSetting.create({
      data: { userId },
      select: settingSelect,
    });
  } catch (error) {
    if (!isUniqueRace(error)) throw error;
    return prisma.notificationSetting.findUniqueOrThrow({
      where: { userId },
      select: settingSelect,
    });
  }
};

/**
 * save a subset of the settings (upsert by user); a new row takes the defaults for the rest
 * @param userId the session's user id
 * @param patch the fields to change, already validated
 */
export const saveNotificationSettingRow = async (
  userId: string,
  patch: Partial<NotificationSettings>,
): Promise<NotificationSettingRow> => {
  try {
    return await prisma.notificationSetting.upsert({
      where: { userId },
      create: { userId, ...patch },
      update: patch,
      select: settingSelect,
    });
  } catch (error) {
    if (!isUniqueRace(error)) throw error;
    return prisma.notificationSetting.update({
      where: { userId },
      data: patch,
      select: settingSelect,
    });
  }
};
