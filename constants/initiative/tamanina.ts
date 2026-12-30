// the one-day initiative «طمأنينة» (2026-12-30): every fixed value and the pure time rules, shared
// by the home section, the page, the booking action and the tests. temporary: the whole initiative
// is listed in docs/progress.md (2026-12-30 entry) to delete after the day

// ─── facts ────────────────────────────────────────────────────────────────────

export const TAMANINA = {
  name: "طمأنينة",
  slogan: "نطمئن لننجح ونتهيأ لنتميز",
  line: "دعم نفسي واجتماعي للطلاب والطالبات وأسرهم قبل الاختبارات",
  route: "/tamanina",
  // the day, as meetings store it (riyadh calendar day)
  date: "2026-12-30",
  // the home section shows from visibleFrom (the page shows at any time, in one of its states)
  visibleFrom: new Date("2026-12-30T12:00:00+03:00"),
  // booking opens at 16:00 and closes at 22:00 (absolute instants, +03:00)
  opensAt: new Date("2026-12-30T16:00:00+03:00"),
  // the sessions: from 16:00 to the end of the last one at the close. a slot that can't be booked
  // at any moment of the window (it starts before opensAt + leadMinutes: 16:00) isn't listed
  sessionsStartAt: new Date("2026-12-30T16:00:00+03:00"),
  closesAt: new Date("2026-12-30T22:00:00+03:00"),
  // the session: free, this long, a slot every step
  durationMinutes: 30,
  slotStepMinutes: 30,
  // a slot can be booked until this many minutes before it starts
  leadMinutes: 5,
  // only these two consultants (cid 383: سلطان المرشدي, cid 270: أ. نوال حميد الحربي)
  consultants: [
    {
      cid: 383,
      name: "سلطان المرشدي",
      image:
        "https://huqzhdqiy3.ufs.sh/f/8ARlb1WnaI71fDwBzatjcIR3dHPGl6pm9gMn7NyFsSDJOY0B",
    },
    { cid: 270, name: "نوال الحربي", image: null },
  ],
} as const;

export type TamaninaCid = (typeof TAMANINA.consultants)[number]["cid"];

// the order's marker: an entry of Order.info (one per free order), and the name on the daftra
// skip (Order.daftraSkipByName), so the dashboard shows which orders are the initiative's
export const TAMANINA_ORDER_MARK = "initiative:tamanina";
export const TAMANINA_ORDER_LABEL = "مبادرة طمأنينة (جلسة مجانية)";

/**
 * true for a free order of the initiative (its info has the marker)
 * @param info the order's info log
 */
export const isTamaninaOrder = (info: readonly string[] | null | undefined) =>
  !!info?.includes(TAMANINA_ORDER_MARK);

// a client can't move a free session from the reschedule link (it would leave the initiative's
// slots): customer service does it
export const TAMANINA_RESCHEDULE_MESSAGE =
  "جلسات مبادرة طمأنينة لا يمكن إعادة جدولتها من الرابط، تواصل مع خدمة العملاء وسنساعدك";

// ─── time rules ───────────────────────────────────────────────────────────────

const MINUTE = 60_000;

/**
 * true from the opening (16:00 riyadh) until the close (22:00 riyadh, excluded). compares absolute
 * instants, never the device's zone
 * @param now the current instant
 */
export function isInitiativeOpen(now: Date): boolean {
  const t = now.getTime();
  return t >= TAMANINA.opensAt.getTime() && t < TAMANINA.closesAt.getTime();
}

/**
 * true while the home section shows: from visibleFrom until the close (excluded)
 * @param now the current instant
 */
export function isInitiativeVisible(now: Date): boolean {
  const t = now.getTime();
  return t >= TAMANINA.visibleFrom.getTime() && t < TAMANINA.closesAt.getTime();
}

// the page's state: before the opening, booking, every time taken (both consultants), after the
// close
export type TamaninaPageState = "soon" | "open" | "full" | "ended";

/**
 * the page's state at this instant. "full" when neither consultant has a slot that is free and
 * still ahead by the lead time
 * @param now the current instant
 * @param availability each consultant's slots, as the server read them
 */
export function tamaninaPageState(
  now: Date,
  availability: readonly { slots: readonly { time: string; available: boolean }[] }[],
): TamaninaPageState {
  const t = now.getTime();
  if (t < TAMANINA.opensAt.getTime()) return "soon";
  if (t >= TAMANINA.closesAt.getTime()) return "ended";
  const anyOpen = availability.some((c) =>
    c.slots.some((s) => {
      const slot = findInitiativeSlot(s.time);
      return !!slot && s.available && isSlotAhead(slot, now);
    }),
  );
  return anyOpen ? "open" : "full";
}

/**
 * what the booking part shows: a booking just made (this page, this visit) stays on screen
 * whatever the state became after it (its own slot was the last one, or 22:00 passed)
 * @param state the page's state now
 * @param booked true once this visitor's booking succeeded
 */
export function tamaninaView(
  state: TamaninaPageState,
  booked: boolean,
): TamaninaPageState | "success" {
  return booked ? "success" : state;
}

export type TamaninaSlot = {
  // "HH:mm" riyadh, as meetings store it
  time: string;
  startsAt: Date;
};

/**
 * the day's bookable slots: one each slot step from the first session to the last one that ends at
 * the close, without those that start before the opening plus the lead time (never bookable). with
 * the 16:00 opening: 16:30 to 21:30, 11 slots
 */
export function getInitiativeSlots(): TamaninaSlot[] {
  const slots: TamaninaSlot[] = [];
  const first = TAMANINA.opensAt.getTime() + TAMANINA.leadMinutes * MINUTE;
  const last = TAMANINA.closesAt.getTime() - TAMANINA.durationMinutes * MINUTE;
  for (
    let t = TAMANINA.sessionsStartAt.getTime();
    t <= last;
    t += TAMANINA.slotStepMinutes * MINUTE
  ) {
    if (t < first) continue;
    // riyadh is +03:00 all year (no dst): the wall clock is the utc clock plus 3 hours
    const riyadh = new Date(t + 3 * 60 * MINUTE);
    const hh = String(riyadh.getUTCHours()).padStart(2, "0");
    const mm = String(riyadh.getUTCMinutes()).padStart(2, "0");
    slots.push({ time: `${hh}:${mm}`, startsAt: new Date(t) });
  }
  return slots;
}

/**
 * the slot with this "HH:mm" time, or null when it isn't one of the day's slots
 * @param time the slot's riyadh time
 */
export function findInitiativeSlot(time: string): TamaninaSlot | null {
  return getInitiativeSlots().find((slot) => slot.time === time) ?? null;
}

/**
 * true while the slot can still be booked: it starts at least the lead time after now
 * @param slot a slot of the day
 * @param now the current instant
 */
export function isSlotAhead(slot: TamaninaSlot, now: Date): boolean {
  return slot.startsAt.getTime() - now.getTime() >= TAMANINA.leadMinutes * MINUTE;
}

/**
 * true when [aStart, aStart + aMinutes) and [bStart, bStart + bMinutes) overlap (touching ends
 * don't)
 */
export function sessionsOverlap(
  aStart: Date,
  aMinutes: number,
  bStart: Date,
  bMinutes: number,
): boolean {
  const a0 = aStart.getTime();
  const b0 = bStart.getTime();
  return a0 < b0 + bMinutes * MINUTE && b0 < a0 + aMinutes * MINUTE;
}

/**
 * a slot's 12-hour label in arabic, e.g. "16:30" → "4:30 م" (every slot is in the evening)
 * @param time "HH:mm"
 */
export function slotLabel(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`;
}

// ─── preview clock (development only) ─────────────────────────────────────────

// in development, a fake "now" previews the initiative: /?tamanina_now=<iso> or
// /tamanina?tamanina_now=<iso>. the page keeps it as an offset from the real clock in this cookie,
// so it keeps ticking, and the action reads the same cookie. next inlines NODE_ENV at build, so in
// a production build both helpers below always give 0 and the fake clock can't be used
export const TAMANINA_DEV_PARAM = "tamanina_now";
export const TAMANINA_DEV_COOKIE = "tamanina_now_offset";

// in development, /tamanina?tamanina_full=1 previews the "full" state: the page shows every slot
// taken and never reads the real ones. no order is created; a production build ignores it
export const TAMANINA_DEV_FULL_PARAM = "tamanina_full";

/**
 * the preview offset (ms) from a fake iso "now", or 0 outside development or when it doesn't parse
 * @param fake the fake now (iso 8601)
 * @param real the real now
 */
export function devOffsetFromNow(fake: string | null | undefined, real: number): number {
  if (process.env.NODE_ENV !== "development" || !fake) return 0;
  const t = Date.parse(fake);
  return Number.isFinite(t) ? t - real : 0;
}

/**
 * the preview offset (ms) a cookie holds, or 0 outside development or when it doesn't parse
 * @param raw the cookie's value
 */
export function devOffsetFromCookie(raw: string | null | undefined): number {
  if (process.env.NODE_ENV !== "development" || !raw) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}
