// prisma
import { Prisma } from "@/lib/generated/prisma/client";
import { TimingType } from "@/lib/generated/prisma/enums";

/**
 * the single rule for "a consultant's times on a date", as a table ("consultantId", "day", "time",
 * "type") for FROM or JOIN LATERAL. the readers alias it ct, so freeSlotWhere and ct."day" /
 * ct."time" / ct."type" work as they did on "consultant_timings":
 * - a date with its own times (consultant_day_overrides) has those times, as ONLINE, in place of
 *   its weekday's ONLINE weekly times
 * - ONSITE weekly times always stay (never replaced or hidden), and an own time already held by an
 *   ONSITE weekly time isn't listed twice (one row per time, as the weekly unique key keeps it)
 * - every other date has its weekday's weekly times, as before
 * @param date yyyy-MM-dd (riyadh): a value, or a sql expression per row
 * @param cid one consultant (a value, or a sql expression per row); every consultant when left out
 */
export const dayTimes = (date: string | Prisma.Sql, cid?: number | Prisma.Sql) => {
  const weekday = Prisma.sql`to_char((${date})::date, 'FMDAY')::"Weekday"`;
  const of = (column: Prisma.Sql) => (cid === undefined ? Prisma.empty : Prisma.sql` AND ${column} = ${cid}`);
  return Prisma.sql`(
      SELECT w."consultantId", w."day", w."time", w."type"
      FROM "consultant_timings" w
      WHERE w."day" = ${weekday}${of(Prisma.sql`w."consultantId"`)}
        AND (
          w."type" <> ${TimingType.ONLINE}::"TimingType"
          OR NOT EXISTS (
            SELECT 1
            FROM "consultant_day_overrides" d
            WHERE d."consultantId" = w."consultantId"
              AND d."date" = (${date})::text
          )
        )
      UNION ALL
      SELECT d."consultantId", ${weekday}, t."time", ${TimingType.ONLINE}::"TimingType"
      FROM "consultant_day_overrides" d
      CROSS JOIN LATERAL unnest(d."times") AS t("time")
      WHERE d."date" = (${date})::text${of(Prisma.sql`d."consultantId"`)}
        AND NOT EXISTS (
          SELECT 1
          FROM "consultant_timings" o
          WHERE o."consultantId" = d."consultantId"
            AND o."day" = ${weekday}
            AND o."time" = t."time"
            AND o."type" <> ${TimingType.ONLINE}::"TimingType"
        )
    )`;
};
