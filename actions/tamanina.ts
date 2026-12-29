"use server";

// packages
import { z } from "zod";

// lib
import { checkHuman } from "@/lib/bot-protection";
import { createAction, fail, ok } from "@/lib/safe-action";
import { tamaninaNow } from "@/lib/initiative/tamanina-clock";

// prisma data
import {
  createTamaninaOrder,
  getTamaninaAvailability,
  type TamaninaAvailability,
} from "@/data/initiative/tamanina";

// constants
import {
  TAMANINA,
  findInitiativeSlot,
  isInitiativeOpen,
  isSlotAhead,
  type TamaninaCid,
} from "@/constants/initiative/tamanina";

// schemas
import { schemas } from "@/schemas/schemas";

// utils
import { toAccountPhone } from "@/utils/phone";

// the initiative «طمأنينة»'s free booking (public, guests too: the normal booking's rule). the real
// gate: the window, the consultant, the slot, the phone and the one-per-phone rule are all checked
// here. the client sends only cid, time, name and phone; price and length are the server's. temporary

const CIDS: readonly number[] = TAMANINA.consultants.map((c) => c.cid);

// the slots of both consultants, for the page's refresh (after a slot was just taken, and while open)
export const getTamaninaSlots = createAction(
  {
    name: "tamanina.slots",
    schema: z.object({}),
    auth: "public",
    rateLimit: [{ by: "ip", limit: 120, window: "10 m" }],
  },
  async () => {
    if (!(await checkHuman("getTamaninaSlots"))) return fail("bot_detected");
    const now = await tamaninaNow();
    if (!isInitiativeOpen(now)) return fail("closed");
    return ok<TamaninaAvailability>(await getTamaninaAvailability(now));
  },
);

// the booking: the free order, confirmed through the shared PAID path (meeting, whatsapp, telegram)
export const bookTamanina = createAction(
  {
    name: "tamanina.book",
    schema: z.object({
      cid: z.number().int(),
      time: z.string().regex(/^\d{2}:\d{2}$/),
      name: schemas.name,
      phone: z.string().trim().min(6).max(20),
    }),
    auth: "public",
    rateLimit: [{ by: "ip", limit: 10, window: "10 m" }],
  },
  async (input, { user }) => {
    if (!(await checkHuman("bookTamanina"))) return fail("bot_detected");

    // the window, on the server's clock
    const now = await tamaninaNow();
    if (!isInitiativeOpen(now)) return fail("closed");

    // one of the two consultants
    if (!CIDS.includes(input.cid)) return fail("invalid_consultant");

    // a slot of the day, still ahead by the lead time
    const slot = findInitiativeSlot(input.time);
    if (!slot) return fail("invalid_slot");
    if (!isSlotAhead(slot, now)) return fail("past_slot");

    // a valid phone, stored as the normal booking stores it (digits with the country code)
    const phone = toAccountPhone(input.phone);
    if (!phone) return fail("invalid_phone");

    const result = await createTamaninaOrder({
      cid: input.cid as TamaninaCid,
      time: slot.time,
      name: input.name,
      phone,
      author: user?.id ?? "temp",
    });

    if (result.state === "booked") return ok({ oid: result.oid, cid: input.cid, time: slot.time });
    if (result.state === "phone_used") return fail("phone_used");
    if (result.state === "slot_taken") return fail("slot_taken");
    if (result.state === "unavailable") return fail("invalid_consultant");
    return fail("server_error");
  },
);
