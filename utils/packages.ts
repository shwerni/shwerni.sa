// a package's saving against the same number of single 45-minute sessions at the price the client
// would pay for one now (sar before tax, the campaign applied: resolveConsultantPricing(cid, [45])
// .cost["45"], or singleSessionPrices for a list). the one rule behind the booking page's package
// cards, the /packages cards and their savings sort, and the agent's package cards, so they all
// show the same saving. percent and amount are 0 when there is no single price or nothing is saved
// (the cards then show no saving line)
// @param single one 45-minute session's price, the campaign applied (null or 0: none)
// @param count the package's sessions
// @param cost the package's price (sar before tax)
export function packageSavings(single: number | null | undefined, count: number, cost: number) {
  const base = (single ?? 0) * count;
  if (!(base > 0)) return { percent: 0, amount: 0 };
  return {
    percent: Math.max(0, Math.round((1 - cost / base) * 100)),
    amount: Math.max(0, Math.round(base - cost)),
  };
}

// the /packages savings sort's key: the package's price over the same sessions at the single price
// (lower = more saved); null without a single price, so those sort last
export const savingsRatio = (single: number | null | undefined, count: number, cost: number): number | null => {
  const base = (single ?? 0) * count;
  return base > 0 ? cost / base : null;
};
