"use client";
// React & Next
import { useEffect } from "react";

// actions
import { claimPurchase } from "@/actions/marketing";

// constants
import { purchaseEventKey } from "@/constants/data-layer";

// utils
import { pushDataLayer } from "@/utils/data-layer";

// the gtm purchase event of the payment success page. renders nothing. the server decides
// everything (data/purchase-event.ts): the order behind this gateway payment id, PAID in the db,
// not free, and not handed out before. while the payment isn't PAID yet (the webhook can arrive a
// few seconds after the redirect) it asks again every 2s for ~20s; never PAID → no event

const POLL_MS = 2_000;
const POLL_FOR_MS = 20_000;

// payment ids being asked about in this tab: one loop each, whatever the effect does. the loop
// outlives the component on purpose: an order with a scale leaves for it after 2.5s
// (router.replace, the same document and data layer), maybe before the webhook has arrived
const asking = new Set<string>();

export function PurchaseEvent({ oid, pid }: { oid: number; pid: string }) {
  useEffect(() => {
    const key = purchaseEventKey(oid);

    // the quick first guard: this browser already sent it
    try {
      if (window.localStorage.getItem(key)) return;
    } catch {
      // no storage: the server claim still sends it once
    }

    if (asking.has(pid)) return;
    asking.add(pid);

    const deadline = Date.now() + POLL_FOR_MS;

    async function ask() {
      try {
        const result = await claimPurchase({ pid });
        const claim = result?.ok ? result.data : null;

        // the server handed this caller the event (and nobody else)
        if (claim?.status === "claimed") {
          try {
            window.localStorage.setItem(key, "1");
          } catch {
            // nothing to do
          }
          pushDataLayer({ ecommerce: null });
          pushDataLayer({ event: "purchase", ...claim.event });
        }

        // not PAID yet: ask again while the time lasts
        else if (claim?.status === "pending" && Date.now() + POLL_MS <= deadline) {
          setTimeout(ask, POLL_MS);
          return;
        }
      } catch {
        // tracking never breaks the page
      }
      asking.delete(pid);
    }

    ask();
  }, [oid, pid]);

  return null;
}
