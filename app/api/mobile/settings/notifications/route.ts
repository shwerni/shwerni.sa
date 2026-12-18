// packages
import type { NextRequest } from "next/server";

// utils
import { HttpError } from "@/lib/api/http-error";
import { requireMobileUser } from "@/lib/auth/require-mobile-user";
import { createGetRoute, createPatchRoute } from "@/lib/api/routes/route-factory";

// data
import {
  getOrCreateNotificationSettingRow,
  isMissingSettingsTable,
  saveNotificationSettingRow,
  toNotificationSettings,
} from "@/data/mobile/notification-settings";

// schemas
import { notificationSettingsPatchSchema } from "@/schemas/mobile/notification-settings";

// constants
import type { NotificationSettings } from "@/constants/notification-settings";

// the app's الإعدادات (docs/api/notification-settings.md). the user comes from the session only.
// the senders treat an account without a row as the defaults (offers off); the first GET
// creates the row with those defaults, so the screen and the senders read the same row

/**
 * run a settings read or write; before the schema push the table doesn't exist: 404, which the
 * app reads as "not deployed" and hides the four kinds
 * @param work the database work
 */
const withSettingsTable = async <T>(work: () => Promise<T>) => {
  try {
    return await work();
  } catch (error) {
    if (isMissingSettingsTable(error)) throw new HttpError("not found", 404);
    throw error;
  }
};

// the user's settings; the row is created with the defaults on the first read
export const GET = createGetRoute<NotificationSettings>(
  async (request: NextRequest) => {
    const user = await requireMobileUser(request);
    const row = await withSettingsTable(() => getOrCreateNotificationSettingRow(user.id));
    return toNotificationSettings(row);
  },
  { errorMessage: "failed to fetch" },
);

// change any subset of the settings (upsert by user); answers the full settings like GET
export const PATCH = createPatchRoute<NotificationSettings>(
  async (request: NextRequest) => {
    const user = await requireMobileUser(request);

    const body = await request.json().catch(() => null);
    const parsed = notificationSettingsPatchSchema.safeParse(body);
    if (!parsed.success) throw new HttpError("invalid settings", 400);

    const row = await withSettingsTable(() => saveNotificationSettingRow(user.id, parsed.data));
    return toNotificationSettings(row);
  },
  { errorMessage: "failed to save" },
);
