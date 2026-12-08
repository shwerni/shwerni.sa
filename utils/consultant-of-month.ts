// packages
import { z } from "zod";

// constants
import { CONSULTANT_OF_MONTH_MAX } from "@/constants/marketing";

const cidSchema = z.number().int().positive();
// the setting's value: { "cids": [<positive int>, …] } (up to the max), or the older { "cid": n }
const listSchema = z.object({ cids: z.array(cidSchema).max(CONSULTANT_OF_MONTH_MAX) });
const singleSchema = z.object({ cid: cidSchema });

/**
 * the chosen consultants' ids from the "marketing / consultantOfMonth" setting value, in the stored
 * order without repeats. a missing row, null or an empty list is none (no issue); { cid } is a list
 * of one; anything else is none with an issue
 * @param value the setting's json value (undefined when there's no row)
 */
export function parseConsultantOfMonth(value: unknown): { cids: number[]; issue: string | null } {
  if (value === undefined || value === null) return { cids: [], issue: null };
  const list = listSchema.safeParse(value);
  if (list.success) return { cids: [...new Set(list.data.cids)], issue: null };
  const single = singleSchema.safeParse(value);
  if (single.success) return { cids: [single.data.cid], issue: null };
  return { cids: [], issue: `invalid consultantOfMonth value: ${JSON.stringify(value)}` };
}
