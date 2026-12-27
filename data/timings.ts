import "server-only";
// prisma db
import prisma from "@/lib/database/db";

// prisma types
import { TimingType, Weekday } from "@/lib/generated/prisma/enums";

// constants
import { itimes } from "@/constants";

// save times
export const updateTimings = async (
  userId: string,
  consultantId: number,
  day: Weekday,
  times: string[],
  type: TimingType = "ONLINE"
) => {
  try {
    // replace the day's timings in one transaction, so a failure never leaves the day empty
    await prisma.$transaction([
      // delete old day timings
      prisma.consultantTiming.deleteMany({
        where: {
          consultantId,
          day,
          type,
        },
      }),

      // update
      prisma.consultantTiming.createMany({
        data: times.map((time) => ({
          userId,
          consultantId,
          day,
          time,
          type,
        })),
      }),
    ]);

    // return
    return true;
  } catch {
    // return
    return null;
  }
};

// one date's own times (consultant_day_overrides): they replace his ONLINE weekly times of that
// weekday on that date only (lib/booking/day-times.ts); an empty list = no online times that day.
// the half-hour keys the timings page saves, unique and sorted; another key saves nothing. no cache
// holds a consultant's times (updateTimings purges nothing either)
export const setDayOverride = async (consultantId: number, date: string, times: string[]) => {
  const keys = [...new Set(times)].sort();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !keys.every((t) => t in itimes)) return null;
  try {
    await prisma.consultantDayOverride.upsert({
      where: { consultantId_date: { consultantId, date } },
      create: { consultantId, date, times: keys },
      update: { times: keys },
    });
    return true;
  } catch {
    return null;
  }
};

// back to the weekday's weekly times on that date (deletes his own times of the date, if any)
export const clearDayOverride = async (consultantId: number, date: string) => {
  try {
    await prisma.consultantDayOverride.deleteMany({ where: { consultantId, date } });
    return true;
  } catch {
    return null;
  }
};

// get times
export const getTimings = async (
  userId: string,
  consultantId: number,
  day: Weekday
) => {
  try {
    // get current times
    const times = await prisma.consultantTiming.findMany({
      where: { userId, consultantId, day },
    });

    // validate
    if (!times) return null;

    // return
    return times.map((t) => t.time);
  } catch {
    // return
    return null;
  }
};
