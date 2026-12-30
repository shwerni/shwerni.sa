"use client";
// React & Next
import { useEffect } from "react";

// actions
import { claimPurchase } from "@/actions/marketing";

// constants
import { purchaseEventKey } from "@/constants/data-layer";

// utils
import { pushDataLayer } from "@/utils/data-layer";

// the gtm purchase event. renders nothing. on the payment success page (by the gateway payment
// id) and on an instant booking's meeting page (by the client's own meeting link). the server
// decides everything (data/purchase-event.ts): the order, PAID in the db, not free, and not
// handed out before, on any page. while the payment isn't PAID yet (the webhook can arrive a few
// seconds after the redirect) it asks again every 2s for ~20s; never PAID → no event

const POLL_MS = 2_000;
const POLL_FOR_MS = 20_000;

// orders being asked about in this tab: one loop each, whatever the effect does. the loop
// outlives the component on purpose: an order with a scale leaves for it after 2.5s
// (router.replace, the same document and data layer), maybe before the webhook has arrived
const asking = new Set<number>();

type Props = { oid: number } & (
  | { pid: string }
  | { mid: string; participant: string }
);

export function PurchaseEvent(props: Props) {
  const { oid } = props;
  const pid = "pid" in props ? props.pid : undefined;
  const mid = "mid" in props ? props.mid : undefined;
  const participant = "participant" in props ? props.participant : undefined;

  useEffect(() => {
    const by = pid ? { pid } : mid && participant ? { mid, participant } : null;
    if (!by) return;

    const key = purchaseEventKey(oid);

    // the quick first guard: this browser already sent it
    try {
      if (window.localStorage.getItem(key)) return;
    } catch {
      // no storage: the server claim still sends it once
    }

    if (asking.has(oid)) return;
    asking.add(oid);

    const deadline = Date.now() + POLL_FOR_MS;

    async function ask() {
      try {
        const result = await claimPurchase(by);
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
      asking.delete(oid);
    }

    ask();
  }, [oid, pid, mid, participant]);

  return null;
}
