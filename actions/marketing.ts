"use server";

// packages
import { z } from "zod";

// lib
import { checkHuman } from "@/lib/bot-protection";
import { createAction, fail, ok } from "@/lib/safe-action";

// prisma data
import { claimPurchaseEvent, type PurchaseClaim } from "@/data/purchase-event";

// the gtm purchase event (public, guests too: neither page needs a login). the client sends only
// what its own url holds: the gateway payment id (the success page), or the meeting and the
// client's participant token (an instant booking's meeting page: the link is the access, and a
// consultant token matches nothing). the order, its PAID state and every value of the event are
// read on the server, and the event goes out once per order
const token = z.string().trim().min(1).max(200);

export const claimPurchase = createAction(
  {
    name: "marketing.purchase",
    schema: z.union([
      z.object({ pid: token }),
      z.object({ mid: token, participant: token }),
    ]),
    auth: "public",
    // the success page asks every 2s for ~20s while the payment isn't PAID yet
    rateLimit: [{ by: "ip", limit: 60, window: "10 m" }],
  },
  async (by) => {
    if (!(await checkHuman("claimPurchase"))) return fail("bot_detected");
    return ok<PurchaseClaim>(await claimPurchaseEvent(by));
  },
);
