/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
// what the code sends against each template's definition in meta (tests/whatsapp/meta-templates.json,
// a snapshot of meta's templates): the language, the header, the body variables in number and the
// url buttons with a variable. the real notifiers; the whatsapp sender, daftra and telegram are fakes
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const meta: Record<string, any> = require("./meta-templates.json");

// ---------- fakes ----------
const sent: { to: string; template: string; params: any; language: string }[] = [];

stubModule("@/lib/api/whatsapp", {
  sendWhatsappTemplate: async (to: string, template: string, params: any, language = "ar") => {
    sent.push({ to, template, params, language });
    return { ok: true, data: {} };
  },
  uploadWhatsappMedia: async () => ({ ok: true, id: "media-1" }),
});
stubModule("@/lib/api/telegram/telegram", { telegramAdmin: async () => undefined });
stubModule("@/lib/daftra/config", { getDaftraConfig: () => ({ enabled: true, ok: true }) });
stubModule("@/lib/daftra/client", { daftraGet: async () => ({}) });
stubModule("@/lib/daftra/pdf", { fetchInvoicePdf: async () => ({ ok: true, buffer: Buffer.from("%PDF-1.4") }) });
stubModule("@/lib/daftra/format", { invoicePayer: () => ({ phone: "966500000009" }) });
stubModule("@/data/daftra", {
  getInvoiceDelivery: async () => ({
    id: "row-1",
    state: "SENT",
    daftraId: 7,
    daftraNo: "INV-7",
    htmlUrl: "https://daftra.example/preview",
    whatsappSentAt: null,
    order: {},
  }),
  claimInvoiceWhatsapp: async () => true,
  releaseInvoiceWhatsapp: async () => undefined,
  saveInvoiceLinks: async () => undefined,
});

const site = require("@/lib/notifications/site");
const { deliverInvoicePdf } = require("@/lib/daftra/invoice-pdf");

// ---------- fixtures ----------
const meeting = { mid: "mid-1", session: 1, date: "2027-01-03", time: "21:00", duration: "45" };
const baseOrder = {
  oid: 24798,
  name: "سارة",
  phone: "966500000001",
  session: "ONCE",
  type: "SCHEDULED",
  sessionCount: 1,
  program: null,
  scaleId: null,
  gift: false,
  guest: null,
  meeting: [meeting],
  payment: { total: 200 },
  consultant: { name: "أحمد", phone: "966500000002" },
};

// every send of the templates in the snapshot, checked against it
function checkAgainstMeta(send: (typeof sent)[number]) {
  const def = meta[send.template];
  assert.ok(def, `${send.template} isn't in the meta snapshot`);
  const { params, language } = send;

  assert.equal(language.toLowerCase(), def.language.toLowerCase(), `${send.template}: language`);

  // header: a text header without variables gets no parameter, a document gets the document
  if (def.header?.format === "DOCUMENT") assert.equal(params.header?.type, "document", `${send.template}: header`);
  else assert.equal(params.header, undefined, `${send.template}: header`);

  // body: the same number of values, none empty
  const text = params.text ?? [];
  assert.equal(text.length, def.body, `${send.template}: body variables`);
  for (const value of text) assert.notEqual(String(value).trim(), "", `${send.template}: an empty value`);

  // url buttons: a value for each button with a variable, at its position
  const urls = params.url ?? [];
  const dynamic = def.buttons.filter((b: any) => b.type === "URL" && b.variables > 0).length;
  assert.equal(urls.length, dynamic, `${send.template}: url button values`);
  urls.forEach((_: string, index: number) =>
    assert.equal(def.buttons[index]?.variables, 1, `${send.template}: url value ${index} has no button variable`),
  );

  // quick replies: one payload per quick-reply button
  const replies = def.buttons.filter((b: any) => b.type === "QUICK_REPLY").length;
  assert.equal((params.quick_reply ?? []).length, replies, `${send.template}: quick replies`);
}

const sendsOf = (template: string) => sent.filter((s) => s.template === template);

describe("the template sends match meta", () => {
  beforeEach(() => {
    sent.length = 0;
  });

  test("a gift order: order_new_gift (payer, recipient, the sessions count) and its _v2 confirmation", async () => {
    await site.notificationNewOrder({
      ...baseOrder,
      gift: true,
      sessionCount: 3,
      session: "ONCE",
      guest: { name: "محمد", phone: "966500000003" },
    });

    const [gift] = sendsOf("order_new_gift");
    checkAgainstMeta(gift);
    // {{1}} gifted it to {{2}}; {{6}} the number of sessions
    assert.equal(gift.params.text[0], "محمد");
    assert.equal(gift.params.text[1], "سارة");
    assert.equal(gift.params.text[5], 3);
    assert.equal(gift.to, "966500000001");

    const [confirm] = sendsOf("order_new_gift_confirm_v2");
    checkAgainstMeta(confirm);
    // to the payer: {{1}} the payer, {{2}} and {{6}} the recipient, {{4}} the consultant
    assert.equal(confirm.to, "966500000003");
    assert.deepEqual(
      [confirm.params.text[0], confirm.params.text[1], confirm.params.text[3], confirm.params.text[5]],
      ["محمد", "سارة", "أحمد", "سارة"],
    );
  });

  test("an order with a scale: scale_reminder_v2 with the name and the consultant only", async () => {
    await site.notificationNewOrder({ ...baseOrder, scaleId: "scale-1" });
    const [scale] = sendsOf("scale_reminder_v2");
    checkAgainstMeta(scale);
    assert.deepEqual(scale.params.text, ["سارة", "أحمد"]);
  });

  test("the free session, the scale result, the reschedule and the chat", async () => {
    await site.notificationNewFreeSession("أحمد", "966500000002", {
      fid: 312, name: "سارة", phone: "966500000001", duration: "30", date: "2027-01-03", time: "21:00",
    });
    await site.notificationScaleReminder(24798, "966500000002", "سارة", "أحمد");
    await site.notificationConfirmRescheduling(
      { ...baseOrder, consultant: { name: "أحمد", phone: "966500000002" } },
      meeting,
    );
    await site.notificationNewChatMessage("966500000001", "أحمد", 24798, 1, "mid-1?participant=p-1");
    await site.notificationPackageNextSession("966500000001", "سارة", 1, "أحمد", 24798, 4, 2);

    for (const template of [
      "freesession_new_client_v2",
      "scale_result_v2",
      "rescheduling_confirmed_v2",
      "session_chat_notify_v2",
      "package_next_session_v2",
    ]) {
      assert.ok(sendsOf(template).length > 0, `${template} wasn't sent`);
      sendsOf(template).forEach(checkAgainstMeta);
    }
    assert.equal(sendsOf("rescheduling_confirmed_v2").length, 2);
  });

  test("the pleading messages", async () => {
    await site.notificationPleadingRequestReceived("966500000001", "سارة", 15, "أحمد", "tok");
    await site.notificationPleadingQuoted("966500000001", "سارة", "أحمد", 15, 575, "2027-01-06", "tok");
    await site.notificationPleadingChatMessage("966500000001", "سارة", "أحمد", 15, "pleading/q/tok");

    for (const template of ["pleading_request_received_v2", "pleading_quoted_v2", "pleading_chat_notify_v2"]) {
      assert.equal(sendsOf(template).length, 1, `${template} wasn't sent`);
      checkAgainstMeta(sendsOf(template)[0]);
    }
    // the chat: {{1}} the receiver, {{2}} the sender
    assert.deepEqual(sendsOf("pleading_chat_notify_v2")[0].params.text.slice(0, 2), ["سارة", "أحمد"]);
  });

  test("the invoice pdf: order_invoice_v2 with the document header", async () => {
    const result = await deliverInvoicePdf(24798);
    assert.deepEqual(result, { ok: true });
    const [invoice] = sendsOf("order_invoice_v2");
    checkAgainstMeta(invoice);
    assert.equal(invoice.params.header.id, "media-1");
  });
});
