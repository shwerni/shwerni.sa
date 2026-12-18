// prisma types
import { VoipTokenType } from "@/lib/generated/prisma/enums";

// the transport each platform's voip token goes through
const PLATFORM_VOIP_TYPE: Record<string, VoipTokenType> = {
  ios: VoipTokenType.APNS_VOIP,
  android: VoipTokenType.FCM,
};

/**
 * the voip fields register-token stores on the device's row: APNS_VOIP with ios or FCM with
 * android, the token 1-512 characters. anything else (missing, the wrong platform, too long) is
 * ignored: an empty object, so the stored pair stays and the notification token still registers
 * @param platform the body's platform ("ios" | "android")
 * @param voipToken the body's voipToken
 * @param voipType the body's voipType
 */
export function voipPair(
  platform: unknown,
  voipToken: unknown,
  voipType: unknown,
): { voipToken?: string; voipType?: VoipTokenType } {
  if (typeof voipToken !== "string" || voipToken.length < 1 || voipToken.length > 512) return {};
  if (typeof platform !== "string" || PLATFORM_VOIP_TYPE[platform] !== voipType) return {};
  return { voipToken, voipType: voipType as VoipTokenType };
}
