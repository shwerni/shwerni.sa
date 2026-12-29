import "server-only";

// lib
import { sendWhatsappTemplate } from "@/lib/api/whatsapp";
import { newOrdertelegram } from "@/lib/api/telegram/telegram";

// constants
import { TAMANINA } from "@/constants/initiative/tamanina";

// utils
import { meetingSentence } from "@/utils/date";

// types
import { Reservation } from "@/types/admin";

/**
 * the new-order messages of a free «طمأنينة» order, in place of notificationNewOrder (whose client
 * template carries the amount): the consultant's usual order_new_owner, the client's
 * program_session_confirm (no amount: «جلسة مبادرة طمأنينة», session 1 of 1), both with the
 * meeting-url quick reply, and the admins' new-order telegram. never throws
 * @param order the paid free order
 */
export async function notifyTamaninaBooked(order: Reservation): Promise<void> {
  const meeting = order.meeting?.[0];
  if (!meeting) return;

  const label = meetingSentence(meeting.date, meeting.time);
  const coname = order.consultant.name;

  try {
    // consultant
    await sendWhatsappTemplate(order.consultant.phone, "order_new_owner", {
      text: [coname, order.name, order.oid, meeting.duration, label],
      quick_reply: [`meeting-url:${meeting.mid}`],
    });
    // client
    await sendWhatsappTemplate(
      order.phone,
      "program_session_confirm",
      {
        text: [order.name, `جلسة مبادرة ${TAMANINA.name}`, coname, order.oid, 1, 1, label],
        quick_reply: [`meeting-url:${meeting.mid}`],
      },
      "en_us",
    );
  } catch (err) {
    console.error(`[tamanina] oid=${order.oid} whatsapp failed`, err);
  }

  // admins
  await newOrdertelegram(order).catch(() => null);
}
