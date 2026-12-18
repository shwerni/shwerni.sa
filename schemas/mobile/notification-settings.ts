// packages
import { z } from "zod";

// constants
import { REMINDER_LEADS } from "@/constants/notification-settings";

// PATCH /api/mobile/settings/notifications: any subset of the five fields; unknown fields are
// dropped (zod's default strip)
export const notificationSettingsPatchSchema = z.object({
  messages: z.boolean().optional(),
  reminders: z.boolean().optional(),
  reminderLead: z
    .union([z.literal(REMINDER_LEADS[0]), z.literal(REMINDER_LEADS[1]), z.literal(REMINDER_LEADS[2])])
    .optional(),
  promotions: z.boolean().optional(),
  newBookings: z.boolean().optional(),
});
