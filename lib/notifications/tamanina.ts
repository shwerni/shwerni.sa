import "server-only";

// lib
import { sendWhatsappTemplate, type TemplateParams } from "@/lib/api/whatsapp";
import { newOrdertelegram, telegramAdmin } from "@/lib/api/telegram/telegram";

// constants
import { TAMANINA } from "@/constants/initiative/tamanina";

// utils
import { meetingSentence } from "@/utils/date";

// types
import { Reservation } from "@/types/admin";

type MessageMeeting = { mid: string; date: string; time: string };
type MessageOrder = Pick<Reservation, "oid" | "name"> & { consultant: { name: string } };

// the template both sides get (no amount in it), and its language
export const TAMANINA_TEMPLATE = "program_session_confirm";
export const TAMANINA_TEMPLATE_LANGUAGE = "en_us";

/**
 * the consultant's message of a free order: program_session_confirm with his name, «جلسة مجانية -
 * مبادرة طمأنينة (30 دقيقة)», the client's name, the order, session 1 of 1 and the date line.
 * the meeting-url button gives the sender his own link: data/meetings.ts getMeetingUrl answers the
 * order's consultant (his account's phone) with the consultant link, never the client's token
 * @param order the free order
 * @param meeting its meeting
 */
export function tamaninaConsultantMessage(
  order: MessageOrder,
  meeting: MessageMeeting,
): TemplateParams {
  return {
    text: [
      order.consultant.name,
      `جلسة مجانية - مبادرة ${TAMANINA.name} (${TAMANINA.durationMinutes} دقيقة)`,
      order.name,
      order.oid,
      1,
      1,
      meetingSentence(meeting.date, meeting.time),
    ],
    quick_reply: [`meeting-url:${meeting.mid}`],
  };
}

/**
 * the client's message of a free order: program_session_confirm with the client's name, «جلسة
 * مبادرة طمأنينة», the consultant, the order, session 1 of 1 and the date line; the meeting-url
 * button gives the order's own number the client link
 * @param order the free order
 * @param meeting its meeting
 */
export function tamaninaClientMessage(
  order: MessageOrder,
  meeting: MessageMeeting,
): TemplateParams {
  return {
    text: [
      order.name,
      `جلسة مبادرة ${TAMANINA.name}`,
      order.consultant.name,
      order.oid,
      1,
      1,
      meetingSentence(meeting.date, meeting.time),
    ],
    quick_reply: [`meeting-url:${meeting.mid}`],
  };
}

/**
 * the new-order messages of a free «طمأنينة» order, in place of notificationNewOrder (whose
 * templates carry the amount or the usual wording): program_session_confirm to the consultant and
 * to the client, and the admins' new-order telegram. never throws
 * @param order the paid free order
 */
export async function notifyTamaninaBooked(order: Reservation): Promise<void> {
  const meeting = order.meeting?.[0];
  if (!meeting) return;

  try {
    // consultant
    const owner = await sendWhatsappTemplate(
      order.consultant.phone,
      TAMANINA_TEMPLATE,
      tamaninaConsultantMessage(order, meeting),
      TAMANINA_TEMPLATE_LANGUAGE,
    );
    // client
    const client = await sendWhatsappTemplate(
      order.phone,
      TAMANINA_TEMPLATE,
      tamaninaClientMessage(order, meeting),
      TAMANINA_TEMPLATE_LANGUAGE,
    );
    console.log(
      `[tamanina] oid=${order.oid} whatsapp owner=${owner?.ok ? "accepted" : "failed"} client=${client?.ok ? "accepted" : "failed"}`,
    );
    // a refused message: customer service follows up
    if (!owner?.ok || !client?.ok)
      await telegramAdmin(
        `tamanina: order #${order.oid} whatsapp ${!owner?.ok ? "consultant " : ""}${!client?.ok ? "client " : ""}not sent`,
      ).catch(() => null);
  } catch (err) {
    console.error(`[tamanina] oid=${order.oid} whatsapp failed`, err);
  }

  // admins
  await newOrdertelegram(order).catch(() => null);
}
