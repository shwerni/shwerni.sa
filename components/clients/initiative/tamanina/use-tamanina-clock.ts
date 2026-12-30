"use client";

// React & Next
import { useEffect, useState } from "react";

// constants
import {
  TAMANINA,
  TAMANINA_DEV_COOKIE,
  TAMANINA_DEV_PARAM,
  devOffsetFromCookie,
  devOffsetFromNow,
} from "@/constants/initiative/tamanina";

// the initiative «طمأنينة»'s clock in the browser: absolute instants, never the device's zone. temporary

/**
 * the development preview offset (ms): ?tamanina_now=<iso> sets it (and the cookie the server
 * reads), else the cookie. always 0 in a production build
 */
function readDevOffset(): number {
  if (process.env.NODE_ENV !== "development") return 0;
  const fake = new URLSearchParams(window.location.search).get(TAMANINA_DEV_PARAM);
  if (fake) {
    const offset = devOffsetFromNow(fake, Date.now());
    document.cookie = `${TAMANINA_DEV_COOKIE}=${offset}; path=/; max-age=86400`;
    return offset;
  }
  const raw = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${TAMANINA_DEV_COOKIE}=`))
    ?.split("=")[1];
  return devOffsetFromCookie(raw);
}

/**
 * the current instant, null until mounted (so a prerendered page renders nothing time-based). it
 * moves every interval, and also right at the showing, the opening and the close, and when the tab
 * comes back
 * @param intervalMs how often it moves
 * @param serverNow the server's now when the page rendered (ms): corrects a wrong device clock;
 * without it, the device clock and the development preview cookie
 */
export function useTamaninaClock(intervalMs: number, serverNow?: number): Date | null {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const offset = serverNow !== undefined ? serverNow - Date.now() : readDevOffset();
    const current = () => Date.now() + offset;
    const tick = () => setNow(new Date(current()));

    // the next showing, opening or close ahead: a timer right at it (timers cap at ~24 days)
    let edge: ReturnType<typeof setTimeout> | undefined;
    const armEdge = () => {
      clearTimeout(edge);
      const next = [TAMANINA.visibleFrom, TAMANINA.opensAt, TAMANINA.closesAt]
        .map((d) => d.getTime() - current())
        .filter((ms) => ms > 0)
        .sort((a, b) => a - b)[0];
      if (next !== undefined && next < 2 ** 31 - 1)
        edge = setTimeout(() => {
          tick();
          armEdge();
        }, next + 50);
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        tick();
        armEdge();
      }
    };

    tick();
    armEdge();
    const id = setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      clearTimeout(edge);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs, serverNow]);

  return now;
}

/**
 * the development preview offset the page got from the server, written to the cookie the action
 * reads (a ?tamanina_now link). nothing in a production build
 * @param offset the server's preview offset (ms)
 */
export function useDevOffsetCookie(offset: number): void {
  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || !offset) return;
    document.cookie = `${TAMANINA_DEV_COOKIE}=${offset}; path=/; max-age=86400`;
  }, [offset]);
}
