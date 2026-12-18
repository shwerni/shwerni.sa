// packages
import { z } from "zod";

// GET discover/times, GET discover/consultants (the app's docs/api/endpoints.md, Discover)

// an empty query value is the same as none (the "الكل" filter)
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === "" || value === null ? undefined : value), schema.optional());

export const DISCOVER_PAGE_SIZE = 8;
export const DISCOVER_MAX_PAGE_SIZE = 20;

const filters = {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  gender: optional(z.enum(["MALE", "FEMALE"])),
  category: optional(z.enum(["FAMILY", "PSYCHIC", "LAW", "PERSONAL"])),
};

export const discoverTimesQuerySchema = z.object(filters);

export const discoverConsultantsQuerySchema = z.object({
  ...filters,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  // the page number; none = 1
  cursor: optional(z.coerce.number().int().min(1)),
  pageSize: optional(z.coerce.number().int().min(1).max(DISCOVER_MAX_PAGE_SIZE)),
});

/**
 * the query string as a plain object (a repeated key keeps its first value)
 * @param params the request's search params
 */
export const queryObject = (params: URLSearchParams) => {
  const result: Record<string, string> = {};
  for (const [key, value] of params) if (!(key in result)) result[key] = value;
  return result;
};
