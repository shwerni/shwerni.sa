import "server-only";

// prisma db
import prisma from "@/lib/database/db";

// prisma types
import type { VoipTokenType } from "@/lib/generated/prisma/enums";

// one device a voip push can reach
export interface VoipDevice {
  token: string;
  type: VoipTokenType;
  // "device": register-token's voipToken (the device's push-tokens row), sent only by app builds
  // that end a ring from callEnded. "legacy": the room/token row (older builds included)
  source: "device" | "legacy";
}

/**
 * every voip token of a user: each device row's (register-token) and the room/token row, one per
 * token (a token on both counts as "device", the newer path)
 */
export async function voipDevices(userId: string): Promise<VoipDevice[]> {
  const [rows, legacy] = await Promise.all([
    prisma.pushToken.findMany({
      where: { userId, voipToken: { not: null } },
      select: { voipToken: true, voipType: true },
    }),
    prisma.voipPushToken.findUnique({
      where: { userId },
      select: { token: true, type: true },
    }),
  ]);

  const devices = new Map<string, VoipDevice>();
  for (const row of rows) {
    if (row.voipToken && row.voipType) {
      devices.set(row.voipToken, { token: row.voipToken, type: row.voipType, source: "device" });
    }
  }
  if (legacy && !devices.has(legacy.token)) {
    devices.set(legacy.token, { token: legacy.token, type: legacy.type, source: "legacy" });
  }
  return [...devices.values()];
}

// a token apple no longer accepts (410, BadDeviceToken): off the device row and the room/token row
export async function dropVoipToken(userId: string, token: string): Promise<void> {
  await Promise.all([
    prisma.pushToken.updateMany({
      where: { userId, voipToken: token },
      data: { voipToken: null, voipType: null },
    }),
    prisma.voipPushToken.deleteMany({ where: { userId, token } }),
  ]);
}
