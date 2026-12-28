// shwerni ai agent: the home page's first-visits promo, its rules on the visitor's own device
// (localStorage). client-safe, no server imports. every read and write is in try/catch: when storage
// fails (private mode, blocked, full) the promo isn't shown, so it can't come back on every visit

// the promo's record and the agent page's visit flag
export const PROMO_KEY = "shwerni:ai-agent-promo";
export const AGENT_VISITED_KEY = "shwerni:ai-agent-visited";

// shown on at most this many days (once a day), and gone after this many dismissals in all
export const PROMO_MAX_DAYS = 3;
export const PROMO_MAX_DISMISSALS = 2;

// after hydration (never during the first paint). not after the load event: on the live site it
// waits for the tracking tags (tiktok, clarity, google ads), 3-7s, so the card came at 7-11s
export const PROMO_DELAY_MS = 4000;

// the gtm events
export const PROMO_EVENTS = {
  view: "ai_agent_promo_view",
  click: "ai_agent_promo_click",
  dismiss: "ai_agent_promo_dismiss",
} as const;

type PromoRecord = {
  // the local days it was shown, "yyyy-MM-dd"
  days: string[];
  // "لاحقًا", the close button or Escape
  dismissals: number;
  // "جرّب المساعد" was tapped
  clicked: boolean;
};

// the visitor's local day, "yyyy-MM-dd"
const today = () => new Date().toLocaleDateString("en-CA");

// the record, or a fresh one; throws when storage can't be read
function readRecord(): PromoRecord {
  const raw = window.localStorage.getItem(PROMO_KEY);
  if (!raw) return { days: [], dismissals: 0, clicked: false };
  const value = JSON.parse(raw) as Partial<PromoRecord>;
  return {
    days: Array.isArray(value.days) ? value.days.filter((d) => typeof d === "string") : [],
    dismissals: typeof value.dismissals === "number" ? value.dismissals : 0,
    clicked: value.clicked === true,
  };
}

const writeRecord = (record: PromoRecord) => window.localStorage.setItem(PROMO_KEY, JSON.stringify(record));

// one rule's result, in order, for the debug log: its name, whether it passed, and a short detail
// (counters and flags only, nothing personal)
export type PromoCheck = { rule: string; ok: boolean; detail?: string };

/**
 * the visitor's stored rules, in order: storage available, the agent page never opened, not
 * clicked, dismissed fewer than PROMO_MAX_DISMISSALS times, shown on fewer than PROMO_MAX_DAYS days
 * and not yet today. stops at the first that fails (storage failing fails them all)
 */
export function promoChecks(): PromoCheck[] {
  const out: PromoCheck[] = [];
  let visited: string | null;
  let record: PromoRecord;
  try {
    visited = window.localStorage.getItem(AGENT_VISITED_KEY);
    record = readRecord();
    out.push({ rule: "storage available", ok: true });
  } catch (e) {
    out.push({ rule: "storage available", ok: false, detail: e instanceof Error ? e.name : "error" });
    return out;
  }
  out.push({ rule: "agent page not visited", ok: !visited });
  if (visited) return out;
  out.push({ rule: "not clicked", ok: !record.clicked });
  if (record.clicked) return out;
  const dismissOk = record.dismissals < PROMO_MAX_DISMISSALS;
  out.push({ rule: "dismissals", ok: dismissOk, detail: `${record.dismissals}/${PROMO_MAX_DISMISSALS}` });
  if (!dismissOk) return out;
  const daysOk = record.days.length < PROMO_MAX_DAYS;
  out.push({ rule: "days shown", ok: daysOk, detail: `${record.days.length}/${PROMO_MAX_DAYS}` });
  if (!daysOk) return out;
  const notToday = !record.days.includes(today());
  out.push({ rule: "not shown today", ok: notToday });
  return out;
}

// all the stored rules pass
export const promoAllowed = () => promoChecks().every((c) => c.ok);

// ?promo_debug=1: the loader logs each rule (temporary)
export function promoDebug(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("promo_debug") === "1";
  } catch {
    return false;
  }
}

/**
 * records today as a day it was shown; false when storage fails (then it isn't shown)
 */
export function recordPromoShown(): boolean {
  try {
    const record = readRecord();
    const day = today();
    if (!record.days.includes(day)) record.days.push(day);
    writeRecord(record);
    return true;
  } catch {
    return false;
  }
}

// "جرّب المساعد": never again
export function recordPromoClicked() {
  try {
    writeRecord({ ...readRecord(), clicked: true });
  } catch {
    // nothing to do: storage is gone, and without it the promo isn't shown
  }
}

// "لاحقًا", the close button or Escape: gone after PROMO_MAX_DISMISSALS
export function recordPromoDismissed() {
  try {
    const record = readRecord();
    writeRecord({ ...record, dismissals: record.dismissals + 1 });
  } catch {
    // nothing to do: storage is gone, and without it the promo isn't shown
  }
}

// the agent page was opened (any way in): the promo never shows again
export function recordAgentVisited() {
  try {
    window.localStorage.setItem(AGENT_VISITED_KEY, "1");
  } catch {
    // nothing to do: without storage the promo isn't shown
  }
}

// a gtm event (the dataLayer exists only where gtm runs)
export function pushPromoEvent(event: (typeof PROMO_EVENTS)[keyof typeof PROMO_EVENTS], detail?: Record<string, string>) {
  try {
    const layer = (window as unknown as { dataLayer?: unknown[] }).dataLayer;
    layer?.push({ event, ...detail });
  } catch {
    // tracking never breaks the page
  }
}

// the website chat's window is open (its button's label while open, components/clients/bot/button.tsx)
const CHAT_OPEN_SELECTOR = 'button[aria-label="إغلاق المحادثة"]';

// the promo card's own root (never counted as something open)
export const PROMO_ATTR = "data-agent-promo";

// the website chat's window alone (the promo hides when it opens)
export const chatOpen = () => !!document.querySelector(CHAT_OPEN_SELECTOR);

// on screen: rendered, not hidden or transparent, with a size
function visible(el: Element): boolean {
  const cs = getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

// a short, non-personal label of an element for the debug log
const labelOf = (el: Element) =>
  `${el.tagName.toLowerCase()}[role=${el.getAttribute("role") ?? "-"}][state=${el.getAttribute("data-state") ?? "-"}]${el.id ? `#${el.id}` : ""}`;

/**
 * the dialogs or popups open on screen right now (radix dialogs and sheets, a campaign popup):
 * open (data-state="open", or aria-modal) and visible. a dialog that's mounted but hidden doesn't
 * count, and neither does the promo itself
 * @returns their labels (empty: nothing open)
 */
export function openDialogs(): string[] {
  const candidates = document.querySelectorAll(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [aria-modal="true"]',
  );
  return [...candidates].filter((el) => !el.closest(`[${PROMO_ATTR}]`) && visible(el)).map(labelOf);
}
