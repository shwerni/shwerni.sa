// packages
import { z } from "zod";

// the setting's value: { "cid": <positive int> }
const consultantOfMonthSchema = z.object({ cid: z.number().int().positive() });

/**
 * the chosen consultant's id from the "marketing / consultantOfMonth" setting value. a missing
 * row or null is none (no issue); anything else that isn't { cid: positive int } is none with an issue
 * @param value the setting's json value (undefined when there's no row)
 */
export function parseConsultantOfMonth(value: unknown): { cid: number | null; issue: string | null } {
  if (value === undefined || value === null) return { cid: null, issue: null };
  const parsed = consultantOfMonthSchema.safeParse(value);
  if (parsed.success) return { cid: parsed.data.cid, issue: null };
  return { cid: null, issue: `invalid consultantOfMonth value: ${JSON.stringify(value)}` };
}
