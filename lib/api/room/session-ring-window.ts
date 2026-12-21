// packages
import { addMinutes, format, parse, subDays } from "date-fns";

// utils
import { timeZone } from "@/utils/date";

// constants
import { MIDNIGHT_WINDOW_MINUTES } from "@/constants/calls";

// when the session-start ring (the room call cron) looks at a meeting. times are riyadh
// wall-clock, compared as dates in one zone (the runtime's), so a day boundary compares right

const DATE_FORMAT = "yyyy-MM-dd HH:mm";

// riyadh's date and time now (utils/date timeZone)
export type RiyadhClock = { date: string; time: string };

/**
 * a riyadh wall-clock date and time as a comparable Date (the same zone for every meeting and now)
 * @param date yyyy-MM-dd
 * @param time HH:mm
 */
export const wallTime = (date: string, time: string) =>
  parse(`${date} ${time}`, DATE_FORMAT, new Date());

// a meeting's length when its duration is missing or not a number
const DEFAULT_DURATION_MINUTES = 60;

/**
 * when a session ends: its start plus its duration ("30" | "45" | "60" minutes)
 * @param meeting the meeting's riyadh date, time and duration
 */
export const sessionEnd = (meeting: { date: string; time: string; duration: string }) =>
  addMinutes(
    wallTime(meeting.date, meeting.time),
    Number(meeting.duration) || DEFAULT_DURATION_MINUTES,
  );

/**
 * the riyadh days whose meetings the ring looks at: today, and yesterday in the first 10 minutes
 * after midnight, so a 23:55–23:59 session still rings and recalls
 * @param clock riyadh now
 */
export const ringDates = (clock: RiyadhClock = timeZone()): string[] => {
  const window = `00:${String(MIDNIGHT_WINDOW_MINUTES).padStart(2, "0")}`;
  if (clock.time >= window) return [clock.date];

  const yesterday = format(subDays(parse(clock.date, "yyyy-MM-dd", new Date()), 1), "yyyy-MM-dd");
  return [clock.date, yesterday];
};
