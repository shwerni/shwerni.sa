import "server-only";

// prisma types
import {
  FreeSession,
  Meeting,
  Order,
  OrderType,
  SessionType,
} from "@/lib/generated/prisma/client";

// lib
import { sendWhatsappTemplate, type TemplateParams } from "@/lib/api/whatsapp";

// utils
import { phoneNumber } from "@/utils";
import { meetingSentence, timeLabel } from "@/utils/date";
import { encryptionDigitsToUrl, zencryption } from "@/utils/admin/encryption";

// types
import { Reservation } from "@/types/admin";

// helper — wraps every notification in try/catch
const notify = async (fn: () => Promise<void>) => {
  try {
    await fn();
    return true;
  } catch {
    return null;
  }
};

// otp sending
export const notificationSecurityOtp = async (
  phone: string,
  name: string,
  otp: string | number,
) => {
  const sotp = String(otp);
  await sendWhatsappTemplate(phone, "new_confirm", {
    text: [name, sotp],
  });
  await sendWhatsappTemplate(phone, "security_otp", {
    text: [sotp],
    url: [sotp],
  });
};

// new order notification. to: which sides get it (both by default, the website's orders); an app
// order sends it only to a side without the app
export const notificationNewOrder = async (
  order: Reservation,
  to: { client: boolean; owner: boolean } = { client: true, owner: true },
) => {
  // meeting
  const meeting = order.meeting;
  // payment
  const payment = order.payment;
  // program
  const program = order.program;
  // consultant name
  const coname = order.consultant.name;
  // consultant phone
  const cophone = order.consultant.phone;
  // session type
  const isProgram = order.session === SessionType.MULTIPLE;

  // validate
  if (!meeting || !payment) return;

  // meeting label
  const label = meetingSentence(meeting[0].date, meeting[0].time);

  return notify(async () => {
    // if program or single
    if (isProgram) {
      // owner
      if (to.owner) await sendWhatsappTemplate(
        cophone,
        "program_owner_new",
        {
          text: [
            coname,
            program ? program.title : "باقة",
            order.name,
            order.oid,
            program ? program.sessions : order.sessionCount,
            label,
          ],
          quick_reply: [`meeting-url:${meeting[0].mid}`],
        },
        "en_us",
      );
      // client
      if (to.client) await sendWhatsappTemplate(
        order.phone,
        "program_session_confirm",
        {
          text: [
            order.name,
            program
              ? `برنامج ${program.title}`
              : `باقة ${order.sessionCount} جلسات`,
            coname,
            order.oid,
            1,
            program ? program.sessions : order.sessionCount,
            label,
          ],
          quick_reply: [`meeting-url:${meeting[0].mid}`],
        },
        "en_us",
      );
      return;
    }

    // scale
    if (order.scaleId && to.client) {
      // scale url
      const scale = encryptionDigitsToUrl(order.oid);

      // the name and the consultant; the scale's link is the button only
      await sendWhatsappTemplate(order.phone, "scale_reminder_v2", {
        text: [order.name, coname],
        url: [scale],
      });
    }

    // if order instant
    if (order.type === OrderType.INSTANT) {
      // owner
      if (to.owner) await sendWhatsappTemplate(cophone, "order_new_instant_owner", {
        text: [coname, order.name, order.oid, meeting[0].duration, label],
        quick_reply: [`meeting-url:${meeting[0].mid}`],
      });
      // client
      if (to.client) await sendWhatsappTemplate(order.phone, "order_new_instant_client", {
        text: [
          order.name,
          order.oid,
          coname,
          payment.total.toFixed(2),
          meeting[0].duration,
          label,
        ],
        quick_reply: [`meeting-url:${meeting[0].mid}`],
      });
      return;
    }

    // if gifted
    if (order.guest && order.gift) {
      // owner
      if (to.owner) await sendWhatsappTemplate(cophone, "order_new_owner", {
        text: [coname, order.name, order.oid, meeting[0].duration, label],
        quick_reply: [`meeting-url:${meeting[0].mid}`],
      });
      // the client side: the gifted client and the payer
      if (!to.client) return;
      // send to the client gifted to (the one will take the session). order.name is that client,
      // order.guest the one who paid: {{1}} gifted it to {{2}}; {{6}} is the number of sessions
      await sendWhatsappTemplate(
        order.phone,
        "order_new_gift",
        {
          text: [
            order.guest.name,
            order.name,
            order.oid,
            coname,
            meeting[0].duration,
            order.sessionCount,
            label,
          ],
          quick_reply: [`meeting-url:${meeting[0].mid}`],
        },
        "en_us",
      );
      // confirm payment to the client who paid: {{1}} the payer, {{2}} and {{6}} the client gifted
      // to, {{4}} the consultant
      await sendWhatsappTemplate(order.guest.phone, "order_new_gift_confirm_v2", {
        text: [
          order.guest.name,
          order.name,
          order.oid,
          coname,
          payment.total,
          order.name,
        ],
      });
      return;
    }

    // ordinary order
    // owner
    if (to.owner) await sendWhatsappTemplate(cophone, "order_new_owner", {
      text: [coname, order.name, order.oid, meeting[0].duration, label],
      quick_reply: [`meeting-url:${meeting[0].mid}`],
    });
    // client
    if (to.client) await sendWhatsappTemplate(order.phone, "order_new_client", {
      text: [
        order.name,
        order.oid,
        coname,
        payment.total,
        meeting[0].duration,
        label,
      ],
      quick_reply: [`meeting-url:${meeting[0].mid}`],
    });
  });
};

// new pre-consultation session
export const notificationNewPreConsultation = async (
  phone: string,
  name: string,
  advisor: string,
  pid: number,
) =>
  notify(async () => {
    await sendWhatsappTemplate(phone, "preconsultation_new", {
      text: [advisor, name, pid],
    });
  });

// new free session notification
export const notificationNewFreeSession = async (
  coname: string,
  cophone: string,
  session: FreeSession,
) => {
  // zid
  const zid = zencryption(session.fid);
  // meeting label
  const label = meetingSentence(session.date, session.time);

  return notify(async () => {
    // owner
    await sendWhatsappTemplate(cophone, "freesession_new_owner", {
      text: [coname, session.name, session.fid, session.duration, label],
      // later edit template to match quick reply
      // quick_reply: [`meeting-url:${meeting[0].mid}`],
      url: [zid],
    });
    // client (ar; its first button opens /freesessions/{zid})
    await sendWhatsappTemplate(session.phone, "freesession_new_client_v2", {
      text: [session.name, session.fid, coname, session.duration, label],
      // later edit template to match quick reply
      // quick_reply: [`meeting-url:${meeting[0].mid}`],
      url: [zid],
    });
  });
};

// program next session selection notification
export const notificationPickNewSession = async (
  phone: string,
  oid: number,
  consultant: string,
  program: string,
  session: number,
) => {
  // zid
  const czid = encryptionDigitsToUrl(oid);

  return notify(async () =>
    // send to client
    {
      await sendWhatsappTemplate(phone, "program_session_select", {
        text: [session, program, consultant, oid],
        url: [`${czid}?session=${session}`],
      });
    },
  );
};

// package next session: after a completed session, the link to pick the next one (prepaid in the
// package). the link is the /sessions page's own (the encrypted oid and the session number). the
// result goes back to the cron, which logs a refusal and may retry
export const notificationPackageNextSession = (
  phone: string,
  name: string,
  completed: number,
  consultant: string,
  oid: number,
  remaining: number,
  next: number,
) =>
  sendWhatsappTemplate(phone, "package_next_session_v2", {
    text: [name, completed, consultant, oid, remaining],
    url: [`${encryptionDigitsToUrl(oid)}?session=${next}`],
  });

// new program session confirm notification
export const notificationSessionConfirm = async (
  oid: number,
  mid: string,
  program: string,
  name: string,
  coname: string,
  phone: string,
  cophone: string,
  session: number,
  sessions: number,
  time: string,
  date: string,
) => {
  // meeting label
  const label = meetingSentence(date, time);

  // program
  return notify(async () => {
    // client
    await sendWhatsappTemplate(
      phone,
      "program_session_confirm",
      {
        text: [
          name,
          program,
          `المستشار ${coname}`,
          oid,
          session,
          sessions,
          label,
        ],
        quick_reply: [`meeting-url:${mid}`],
      },
      "en_us",
    );
    // owner
    await sendWhatsappTemplate(
      cophone,
      "program_session_confirm",
      {
        text: [
          coname,
          program,
          `العميل ${name}`,
          oid,
          session,
          sessions,
          label,
        ],
        quick_reply: [`meeting-url:${mid}`],
      },
      "en_us",
    );
  });
};

// review reminder
export const notificationReviewReminder = async (
  oid: number,
  phone: string,
  consultant: string,
  date: string,
  time: string,
) => {
  // meeting label
  const label = meetingSentence(date, time);

  // send client
  return sendWhatsappTemplate(phone, "review_reminder", {
    text: [consultant, "#" + oid, label],
    flow: { flow_token: String(oid) },
  });
};

// scale reminder
export const notificationScaleReminder = async (
  oid: number,
  phone: string,
  name: string,
  consultant: string,
) => {
  // scale url
  const scale = encryptionDigitsToUrl(oid);

  // send
  await sendWhatsappTemplate(phone, "scale_result_v2", {
    text: [consultant, name, oid, `/scales/results/${scale}`],
    url: [scale],
  });
};

// scale reminder
export const notificationCheckRescheduling = async (
  order: Order & { consultant: { name: string; phone: string } },
  meeting: Meeting,
) => {
  // send
  await sendWhatsappTemplate(order.phone, "check_session", {
    text: [
      order.name,
      order.oid,
      order.consultant.name,
      meeting.date,
      timeLabel(meeting.time),
    ],
    quick_reply: [`meeting-done:${meeting.mid}`, `rescheduling:${meeting.mid}`],
  });
};

// scale reminder
export const notificationConfirmRescheduling = async (
  order: Order & { consultant: { name: string; phone: string } },
  meeting: Meeting,
) => {
  // meeting label
  const label = meetingSentence(meeting.date, meeting.time);

  // send to client
  await sendWhatsappTemplate(order.phone, "rescheduling_confirmed_v2", {
    text: [order.name, order.oid, label],
  });
  // send to consultant
  await sendWhatsappTemplate(order.consultant.phone, "rescheduling_confirmed_v2", {
    text: [order.consultant.name, order.oid, label],
  });
};

// notify user of chat message: receiver is the phone it goes to, sender the name of who wrote it
export const notificationNewChatMessage = async (
  receiver: string,
  sender: string,
  oid: number,
  session: number,
  url: string,
) => {
  // send to receiver
  await sendWhatsappTemplate(receiver, "session_chat_notify_v2", {
    text: [sender, `${session} - #${oid} `],
    url: [url],
  });
};

// ---------- pleading (مرافعة) ----------

// a phone in a log line: its last 4 digits only
const last4 = (phone: string) => `•••${phone.slice(-4)}`;

// every pleading notification goes through here. the phone is normalized like every booking
// phone (phoneNumber: digits only). a failed send, thrown or whatsapp's own { ok: false }, never
// fails the caller: it's logged with the template name, the case number and the phone's last
// 4 digits. never whatsapp's error message or the params: the client's link token is in the url
const sendPleadingTemplate = async (
  template: string,
  plid: number,
  phone: string,
  params: TemplateParams,
): Promise<boolean> => {
  const to = phoneNumber(phone);

  try {
    const result = await sendWhatsappTemplate(to, template, params);
    if (result.ok) return true;

    const code = result.errorCode ?? result.httpStatus ?? "-";
    console.error(
      `[pleading] whatsapp failed template=${template} plid=${plid} to=${last4(to)} code=${code}`,
    );
  } catch {
    console.error(
      `[pleading] whatsapp failed template=${template} plid=${plid} to=${last4(to)} code=throw`,
    );
  }

  return false;
};

// the consultant: a new case request, linking to the case in the dashboard
export const notificationPleadingNewRequest = (
  phone: string,
  consultantName: string,
  plid: number,
  clientName: string,
) =>
  sendPleadingTemplate("pleading_new_request", plid, phone, {
    text: [consultantName, plid, clientName],
    url: [`dashboard/pleadings/${plid}`],
  });

// the client: the request was received, with their case link (a guest's only way back)
export const notificationPleadingRequestReceived = (
  phone: string,
  clientName: string,
  plid: number,
  consultantName: string,
  token: string,
) =>
  sendPleadingTemplate("pleading_request_received_v2", plid, phone, {
    text: [clientName, plid, consultantName],
    url: [`pleading/q/${token}`],
  });

// the client: the consultant's reply and price (vat included) and when the quote expires
export const notificationPleadingQuoted = (
  phone: string,
  clientName: string,
  consultantName: string,
  plid: number,
  totalWithTax: number,
  expiresOn: string,
  token: string,
) =>
  sendPleadingTemplate("pleading_quoted_v2", plid, phone, {
    text: [clientName, consultantName, plid, totalWithTax, expiresOn],
    url: [`pleading/q/${token}`],
  });

// either side: the first case chat message of the day from the other side ({{1}} the receiver,
// {{2}} the sender). path is "pleading/q/<token>" for the client or "dashboard/pleadings/<plid>"
// for the consultant
export const notificationPleadingChatMessage = (
  phone: string,
  receiverName: string,
  senderName: string,
  plid: number,
  path: string,
) =>
  sendPleadingTemplate("pleading_chat_notify_v2", plid, phone, {
    text: [receiverName, senderName, plid],
    url: [path],
  });
