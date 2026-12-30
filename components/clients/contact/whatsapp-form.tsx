"use client";
// React & Next
import { useState, type FormEvent } from "react";

// packages
import { isValidPhoneNumber } from "react-phone-number-input";

// components
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import PhoneInput from "@/components/shared/phone-input";

// constants
import { SUPPORT_WHATSAPP } from "@/constants/ai-agent/copy";

// the contact page's form: nothing is saved or sent by the site. the send button opens our
// whatsapp with the visitor's text already written, and they press send there

// the form's background (the same as before)
const background = `
    linear-gradient(90deg, rgba(126, 197, 255, 0.15) -18.26%, rgba(126, 197, 255, 0.06) 37.32%, rgba(255, 255, 255, 0.055) 89.36%),
    linear-gradient(0deg, rgba(82, 159, 221, 0.14), rgba(82, 159, 221, 0.14)),
    linear-gradient(90deg, rgba(255, 255, 255, 0.6) 8.37%, rgba(246, 186, 255, 0.126) 99.99%, rgba(254, 156, 187, 0.126) 100%),
    #FFFFFF
  `;

// a whatsapp prefilled text gets long fast: the message is capped
const MESSAGE_MAX = 1000;

type Field = "name" | "email" | "phone" | "message";
type Errors = Partial<Record<Field, string>>;

// a loose email check: only when one is written (the email is optional)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// the whatsapp text, one labelled line per filled field
function whatsappText(v: Record<Field, string>) {
  return [
    `الاسم: ${v.name}`,
    v.phone && `الجوال: ${v.phone}`,
    v.email && `البريد الإلكتروني: ${v.email}`,
    `الرسالة: ${v.message}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function WhatsappContactForm() {
  // the fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");

  // the errors, shown after the first send
  const [errors, setErrors] = useState<Errors>({});

  // the checks: name and message are required, email and phone only when written
  function validate(v: Record<Field, string>): Errors {
    const next: Errors = {};
    if (!v.name) next.name = "يرجى كتابة الاسم";
    if (v.email && !EMAIL_RE.test(v.email)) next.email = "البريد الإلكتروني غير صحيح";
    if (v.phone && !isValidPhoneNumber(v.phone)) next.phone = "رقم الجوال غير صحيح";
    if (!v.message) next.message = "يرجى كتابة رسالتك";
    return next;
  }

  // the submit: everything runs synchronously inside the click, so mobile browsers count it as
  // the visitor's own action and never block it as a popup
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = {
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      message: message.trim(),
    };
    const next = validate(v);
    setErrors(next);
    if (Object.keys(next).length) {
      // the first field with an error gets the focus
      const first = (["name", "email", "phone", "message"] as Field[]).find((f) => next[f]);
      if (first) document.getElementById(`contact-${first}`)?.focus();
      return;
    }

    const url = `${SUPPORT_WHATSAPP}?text=${encodeURIComponent(whatsappText(v))}`;

    // a new tab where the browser allows it (desktop), else this tab (whatsapp opens its app)
    const tab = window.open(url, "_blank");
    if (tab) tab.opener = null;
    // an external url (wa.me), not a page of the site
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    else window.location.href = url;
  }

  // an error line under its field
  const error = (f: Field) =>
    errors[f] ? (
      <p id={`contact-${f}-error`} role="alert" className="text-destructive text-sm">
        {errors[f]}
      </p>
    ) : null;

  // the field's aria attributes
  const aria = (f: Field) => ({
    "aria-invalid": errors[f] ? true : undefined,
    "aria-describedby": errors[f] ? `contact-${f}-error` : undefined,
  });

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-label="نموذج التواصل عبر واتساب"
      className="py-8 px-3 border-[#E5E7EB] border rounded-md space-y-6"
      style={{ background }}
    >
      <div className="space-y-2">
        <Label htmlFor="contact-name">الاسم</Label>
        <Input
          id="contact-name"
          name="name"
          autoComplete="name"
          required
          className="bg-white"
          value={name}
          onChange={(e) => setName(e.target.value)}
          {...aria("name")}
        />
        {error("name")}
      </div>
      <div className="space-y-2">
        <Label htmlFor="contact-email">البريد الالكتروني</Label>
        <Input
          id="contact-email"
          name="email"
          type="email"
          autoComplete="email"
          className="bg-white"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          {...aria("email")}
        />
        {error("email")}
      </div>
      <div className="space-y-2">
        <Label htmlFor="contact-phone">رقم الهاتف</Label>
        <div dir="ltr">
          <PhoneInput
            id="contact-phone"
            name="phone"
            autoComplete="tel"
            className="bg-white rounded-lg"
            value={phone}
            onChange={(value) => setPhone(value)}
            {...aria("phone")}
          />
        </div>
        {error("phone")}
      </div>
      <div className="space-y-2">
        <Label htmlFor="contact-message">الرسالة</Label>
        <Textarea
          id="contact-message"
          name="message"
          required
          maxLength={MESSAGE_MAX}
          className="resize-none bg-white"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          {...aria("message")}
        />
        {error("message")}
      </div>
      <div className="flex justify-end w-full">
        <Button type="submit" variant="primary" className="px-10">
          إرسال عبر واتساب
        </Button>
      </div>
    </form>
  );
}
