"use server";

// packages
import { z } from "zod";

// lib
import { checkHuman } from "@/lib/bot-protection";
import { createAction, fail, ok } from "@/lib/safe-action";

// prisma data
import { claimPurchaseEvent, type PurchaseClaim } from "@/data/purchase-event";

// the payment success page's gtm purchase event (public, guests too: the page needs no login).
// the client sends only the gateway payment id from its own url; the order, its PAID state and
// every value of the event are read on the server, and the event goes out once per order
export const claimPurchase = createAction(
  {
    name: "marketing.purchase",
    schema: z.object({ pid: z.string().trim().min(1).max(200) }),
    auth: "public",
    // the page asks every 2s for ~20s while the payment isn't PAID yet
    rateLimit: [{ by: "ip", limit: 60, window: "10 m" }],
  },
  async ({ pid }) => {
    if (!(await checkHuman("claimPurchase"))) return fail("bot_detected");
    return ok<PurchaseClaim>(await claimPurchaseEvent(pid));
  },
);
