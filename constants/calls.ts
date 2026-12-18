// a ring is active for 45 seconds: the app ends it on the device after that
export const RING_ACTIVE_MS = 45_000;

// the ring sweep (cron) sends the missed call for rings up to an hour old; older open rings (the
// sweep was down) close without one
export const RING_SWEEP_LIMIT_MS = 60 * 60_000;

// the missed call notification (the app's contract: endpoints.md, "call ended before answer")
export const MISSED_CALL_TITLE = "مكالمة فائتة";
export const missedCallText = (callerName: string) => `${callerName} حاول الاتصال بك`;
