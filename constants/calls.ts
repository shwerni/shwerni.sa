// a ring is active for 45 seconds: the app ends it on the device after that
export const RING_ACTIVE_MS = 45_000;

// the ring sweep (cron) sends the missed call for rings up to an hour old; older open rings (the
// sweep was down) close without one
export const RING_SWEEP_LIMIT_MS = 60 * 60_000;

// the session-start recall waits this long after the start ring, so a late cron run never rings
// and recalls in one go
export const RECALL_AFTER_RING_MS = 4 * 60_000;

// the first minutes after riyadh midnight still ring and recall yesterday's late sessions
// (23:55–23:59)
export const MIDNIGHT_WINDOW_MINUTES = 10;

// an instant meeting rung this recently (the booking's ring) gets no start ring
export const INSTANT_START_RING_SKIP_MS = 5 * 60_000;

// what started a ring (call_rings.kind): someone rang ("caller", cancelled when they leave the room
// before the answer), or the session-start cron rang both sides ("session_start", never cancelled
// by a leave: the session is on)
export const CALL_RING_KINDS = ["caller", "session_start"] as const;
export type CallRingKind = (typeof CALL_RING_KINDS)[number];

// the missed call notification (the app's contract: endpoints.md, "call ended before answer")
export const MISSED_CALL_TITLE = "مكالمة فائتة";
export const missedCallText = (callerName: string) => `${callerName} حاول الاتصال بك`;
// joining a meeting whose order was refunded (the app's room token, 403 with code "refunded")
export const REFUNDED_JOIN_ERROR = "تم استرداد مبلغ هذه الجلسة، فلا يمكن الانضمام إليها";

// a session_start ring (the start ring cron) nobody answered: the session is still on
export const missedSessionText = (otherName: string) => `فاتتك جلستك مع ${otherName} — انضم الآن`;
