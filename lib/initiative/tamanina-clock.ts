import "server-only";

// React & Next
import { cookies } from "next/headers";

// constants
import {
  TAMANINA_DEV_COOKIE,
  devOffsetFromCookie,
  devOffsetFromNow,
} from "@/constants/initiative/tamanina";

/**
 * now for the page, and the preview offset it hands to the browser. in development only, the
 * ?tamanina_now param wins over the cookie; a production build gives the real clock and 0
 * @param fake the page's tamanina_now search param
 */
export async function tamaninaPageNow(
  fake: string | null,
): Promise<{ now: Date; devOffset: number }> {
  const real = Date.now();
  if (process.env.NODE_ENV !== "development") return { now: new Date(real), devOffset: 0 };
  const devOffset =
    devOffsetFromNow(fake, real) ||
    devOffsetFromCookie((await cookies()).get(TAMANINA_DEV_COOKIE)?.value);
  return { now: new Date(real + devOffset), devOffset };
}

/**
 * now, for the initiative «طمأنينة»'s server checks: the real clock. in development only, plus the
 * preview offset of the tamanina_now_offset cookie (constants/initiative/tamanina.ts); a production
 * build never reads the cookie
 */
export async function tamaninaNow(): Promise<Date> {
  const real = Date.now();
  if (process.env.NODE_ENV !== "development") return new Date(real);
  const store = await cookies();
  return new Date(real + devOffsetFromCookie(store.get(TAMANINA_DEV_COOKIE)?.value));
}
