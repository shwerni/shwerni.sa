// shwerni ai agent: the home page's first-visits promo, its rules on the visitor's own device
// (localStorage). client-safe, no server imports. every read and write is in try/catch: when storage
// fails (private mode, blocked, full) the promo isn't shown, so it can't come back on every visit

// the promo's record and the agent page's visit flag
export const PROMO_KEY = "shwerni:ai-agent-promo";
export const AGENT_VISITED_KEY = "shwerni:ai-agent-visited";

// shown on at most this many days (once a day), and gone after this many dismissals in all
export const PROMO_MAX_DAYS = 3;
export const PROMO_MAX_DISMISSALS = 2;

// after the page loads (never during the first paint)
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

/**
 * whether the promo may show now: not clicked, dismissed fewer than PROMO_MAX_DISMISSALS times,
 * the agent page never opened, shown on fewer than PROMO_MAX_DAYS days and not yet today. false
 * when storage fails
 */
export function promoAllowed(): boolean {
  try {
    if (window.localStorage.getItem(AGENT_VISITED_KEY)) return false;
    const record = readRecord();
    if (record.clicked || record.dismissals >= PROMO_MAX_DISMISSALS) return false;
    return record.days.length < PROMO_MAX_DAYS && !record.days.includes(today());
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

// any open dialog or popup (radix dialogs and sheets, a campaign popup, the website chat)
export function somethingOpen(): boolean {
  return !!document.querySelector(
    `[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [aria-modal="true"], ${CHAT_OPEN_SELECTOR}`,
  );
}

// the website chat's window alone (the promo hides when it opens)
export const chatOpen = () => !!document.querySelector(CHAT_OPEN_SELECTOR);
