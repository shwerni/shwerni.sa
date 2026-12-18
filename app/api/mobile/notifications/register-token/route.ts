// utils
import { createGetRoute } from "@/lib/api/routes/route-factory";
import { requireMobileUser } from "@/lib/auth/require-mobile-user";
import { HttpError } from "@/lib/api/http-error";

// lib
import prisma from "@/lib/database/db";
import { voipPair } from "@/lib/api/room/voip-pair";

// mobile platforms allowed to register a push token
const PLATFORMS = ["ios", "android"] as const;

export const POST = createGetRoute(async (request) => {
  const user = await requireMobileUser(request);
  const { expoPushToken, platform, voipToken, voipType } = await request.json();

  if (typeof expoPushToken !== "string" || !expoPushToken.startsWith("ExponentPushToken")) {
    throw new HttpError("invalid push token", 400);
  }

  if (!PLATFORMS.includes(platform)) {
    throw new HttpError("invalid platform", 400);
  }

  // lastSeenAt: the app registers on every open / sign-in; 30 days unseen = inactive for the chat
  // channel rule (the token is kept)
  const now = new Date();
  // this device's voip token (optional): stored on its own row, so each device rings and gets
  // callEnded on its own. an invalid pair is ignored, never a 400; a missing one keeps the stored
  const voip = voipPair(platform, voipToken, voipType);
  await prisma.pushToken.upsert({
    where: { token: expoPushToken },
    update: { userId: user.id, platform, lastSeenAt: now, ...voip },
    create: { token: expoPushToken, userId: user.id, platform, lastSeenAt: now, ...voip },
  });

  // the voip token belongs to this device only: off any other row (an older install's) and off
  // another user's room/token row, so a device signed in by someone else never rings for them
  if (voip.voipToken) {
    await Promise.all([
      prisma.pushToken.updateMany({
        where: { voipToken: voip.voipToken, token: { not: expoPushToken } },
        data: { voipToken: null, voipType: null },
      }),
      prisma.voipPushToken.deleteMany({
        where: { token: voip.voipToken, userId: { not: user.id } },
      }),
    ]);
  }

  return { success: true };
}, { errorMessage: "failed to fetch" });
