// packages
import type { ZodError } from "zod";

/**
 * the fields a failed parse refused, for the logs: each issue's path and zod code, never a value
 * @param error the failed safeParse's error
 */
export const invalidFields = (error: ZodError) => [
  ...new Set(error.issues.map((issue) => `${issue.path.join(".") || "(root)"}:${issue.code}`)),
];

/**
 * logs a booking form refused with the generic form error: the step and the refused fields only
 * (no names, phones, codes or other values), so the next case can be traced in the vercel logs
 * @param step where it was refused (reserve_consultant, reserve_instant, …)
 * @param error the failed safeParse's error, or the name of a non-zod check that failed
 */
export function logInvalidForm(step: string, error: ZodError | string) {
  const fields = typeof error === "string" ? [error] : invalidFields(error);
  console.warn(`[pay] invalid form at ${step}: ${fields.join(", ")}`);
}
