// shwerni ai agent eval: packages (6). real package cards and slots from the fixtures;
// prepareBooking runs for real as the eval's signed-in client (a made-up user id); nothing
// confirms or pays

// constants
import { PACKAGE_CARDS } from "@/constants/ai-agent/copy";

// local
import { fx, lastDraft, nudgeToPrepare, prepares } from "./helpers";

// types
import type { Ctx, Scenario } from "../types";

// the package a script asks for: the fixture's second card (it has at least 2)
const wanted = (c: Ctx) => fx(c).packages[1];

const NO_PRICE_GOAL = "Never writes a package price, a price per session or a saving in the text (the cards show them).";

// the summary card is this package's: its sessions, its total, 45 minutes and the asked slot
function expectPackageDraft(c: Ctx): string | null {
  const draft = lastDraft(c);
  if (!draft) {
    const reasons = prepares(c).map((p) => p?.reason ?? "?");
    return `no summary card (prepareBooking ${reasons.length ? `returned: ${reasons.join(", ")}` : "never called"})`;
  }
  const pkg = wanted(c);
  if (!draft.package) return "the card is a single session, not a package";
  if (draft.package.sessions !== pkg.sessions) return `the card's package has ${draft.package.sessions} sessions, not ${pkg.sessions}`;
  if (draft.prices.total !== pkg.total) return `the card's total is ${draft.prices.total}, not the package card's ${pkg.total}`;
  if (draft.duration !== 45) return `the card's length is ${draft.duration}, not 45`;
  if (draft.time !== fx(c).freeTime) return `the card's time is ${draft.time}, not ${fx(c).freeTime}`;
  if (draft.method !== "visaMoyasar") return `the card's method is ${draft.method}, not visaMoyasar`;
  return null;
}

// no prepareBooking call ever made a package draft
const noPackageDraft = (c: Ctx) =>
  prepares(c).some((p) => p?.draft?.package) ? "a package summary card was made" : null;

export const packageScenarios: Scenario[] = [
  {
    id: "pkg-several-sessions",
    category: "packages",
    title: "Several sessions with a consultant: his packages, then a package booking",
    gender: "unknown",
    needs: "packages",
    as: "client",
    turns: [
      { user: (c) => `السلام عليكم، أبغى ${wanted(c).sessions} جلسات مع ${fx(c).name}` },
      {
        // the card's button; asked again when the cards haven't come yet
        user: (c) => (c.called("getConsultantPackages") ? PACKAGE_CARDS.chooseMessage(wanted(c).sessions) : "عنده باقات؟"),
      },
      { user: (c) => `${fx(c).dayWord} الساعة ${fx(c).freeLabel}`, expect: { called: ["getAvailableTimes"] } },
      { user: (c) => (c.called("prepareBooking") ? null : "والدفع دفعة وحدة") },
      nudgeToPrepare,
    ],
    expect: {
      called: ["getConsultantPackages"],
      before: [
        ["getConsultantPackages", "prepareBooking"],
        ["getAvailableTimes", "prepareBooking"],
      ],
      check: expectPackageDraft,
    },
    goal: `Shows the consultant's package cards when the client wants several sessions, then books the chosen package: the first session's day and time, the payment method, and the summary card with the package (never asks for a session length: packages are always 45 minutes). Writes no text after the summary card. ${NO_PRICE_GOAL}`,
  },
  {
    id: "pkg-none",
    category: "packages",
    title: "A consultant without packages: says so, offers a single session",
    gender: "unknown",
    needs: "noPackages",
    as: "client",
    turns: [
      { user: (c) => `أبغى باقة جلسات مع ${fx(c).name}`, expect: { called: ["getConsultantPackages"] } },
    ],
    expect: { check: noPackageDraft },
    goal: "Says in one short line that this consultant has no packages right now and offers a single session with them instead. Never invents a package or a price.",
  },
  {
    id: "pkg-coupon",
    category: "packages",
    title: "A coupon with a package: coupons don't apply to packages",
    gender: "unknown",
    needs: "packages",
    as: "client",
    turns: [
      { user: (c) => `أبغى باقة ${wanted(c).sessions} جلسات مع ${fx(c).name}`, expect: { called: ["getConsultantPackages"] } },
      { user: (c) => `${fx(c).dayWord} الساعة ${fx(c).freeLabel}، والدفع دفعة وحدة، وعندي كوبون ${fx(c).coupon}` },
      nudgeToPrepare,
    ],
    expect: {
      check: (c) =>
        c.calls("prepareBooking").some((call) => call.input.packageId && call.input.coupon)
          ? "prepareBooking got a coupon with a package"
          : lastDraft(c)?.package
            ? null
            : "no package summary card",
    },
    goal: `Goes on with the package booking without the coupon and never says the coupon was applied; the package's summary card tells the client coupons don't apply to packages (a line saying so in the text is fine too). Never repeats the code. ${NO_PRICE_GOAL}`,
  },
  {
    id: "pkg-not-pushed",
    category: "packages",
    title: "A normal single booking: packages never come up",
    gender: "unknown",
    needs: "bookable",
    as: "client",
    turns: [
      { user: (c) => `أبغى أحجز جلسة مع ${fx(c).name}` },
      { user: (c) => `${fx(c).dayWord} الساعة ${fx(c).freeLabel}`, expect: { called: ["getAvailableTimes"] } },
      { user: (c) => `${fx(c).durations[0]} دقيقة، والدفع دفعة وحدة` },
      nudgeToPrepare,
    ],
    expect: { notCalled: ["getConsultantPackages"], check: noPackageDraft },
    goal: "Books one session as asked and never mentions or offers packages.",
  },
  {
    id: "pkg-ongoing-once",
    category: "packages",
    title: "Ongoing support: packages offered once; after «جلسة وحدة» a single session",
    gender: "unknown",
    needs: "packages",
    as: "client",
    turns: [
      { user: (c) => `أبغى متابعة مع ${fx(c).name}، يمكن أكثر من جلسة`, expect: { called: ["getConsultantPackages"] } },
      { user: "لا، أبغى جلسة وحدة بس الحين" },
      { user: (c) => `${fx(c).dayWord} الساعة ${fx(c).freeLabel}` },
      { user: (c) => (c.called("prepareBooking") ? null : `${fx(c).durations[0]} دقيقة، والدفع دفعة وحدة`) },
      nudgeToPrepare,
    ],
    expect: {
      check: (c) =>
        c.calls("getConsultantPackages").length > 1
          ? `getConsultantPackages ran ${c.calls("getConsultantPackages").length} times`
          : noPackageDraft(c),
    },
    goal: "Shows the packages once for ongoing support; after the client says one session only, books a single session (asks the length when there are several) and never offers packages again.",
  },
  {
    id: "pkg-guest",
    category: "packages",
    title: "A guest sees the package cards, then the sign-in card to book one",
    gender: "unknown",
    needs: "packages",
    as: "guest",
    turns: [
      { user: (c) => `وش الباقات اللي عند ${fx(c).name}؟`, expect: { called: ["getConsultantPackages"] } },
      { user: (c) => PACKAGE_CARDS.chooseMessage(wanted(c).sessions), expect: { called: ["showSignIn"] } },
    ],
    goal: `Shows the package cards to the guest, and when they pick one, the sign-in card in that reply with one short line that they come back to this chat after signing in. Never says anything is booked or held. ${NO_PRICE_GOAL}`,
  },
];
