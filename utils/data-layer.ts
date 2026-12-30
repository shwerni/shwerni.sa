// a gtm data layer push from the browser. the gtm container connects every ad platform to these
// events; the site itself sends nothing to google, meta, snap or tiktok. never throws: tracking
// never breaks the page
export function pushDataLayer(data: Record<string, unknown>) {
  try {
    const w = window as unknown as { dataLayer?: unknown[] };
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push(data);
  } catch {
    // nothing to do
  }
}
