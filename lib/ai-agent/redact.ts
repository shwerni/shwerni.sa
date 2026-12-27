// shwerni ai agent: what a saved chat never keeps in its text (client and assistant text alike,
// before saving): phone numbers, national ids (10 digits starting with 1 or 2), card numbers (13 to
// 19 digits), emails, and 4 to 8 digit codes next to a word like كود / رمز / تحقق / OTP. each becomes
// REDACTED. an order number after "طلب" stays (the client asks about their order by it). arabic and
// persian digits count as digits; a number may be written in groups ("055 123 4567", "4111-1111-…")

// what replaces a removed value
export const REDACTED = "[مخفي]";

// a digit in any of the three scripts
const D = "[0-9\u0660-\u0669\u06F0-\u06F9]";

// an email
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

// a number: an optional + or 00, then digits in groups split by one space or dash
const NUMBER = new RegExp(`\\+?${D}(?:[ -]?${D})*`, "g");

// a word that makes a short number a code, just before it or just after it
const CODE_WORD = /(?:كود|رمز|تحقق|التحقق|otp|code|كلمة\s*(?:السر|المرور)|الرقم\s*السري)/i;

// "طلب" (الطلب، طلبي، طلب رقم، طلب #) right before the number: an order number, kept
const ORDER_BEFORE = /(?:^|[^\u0621-\u064A])(?:ال)?طلب(?:ي)?\s*(?:رقم\s*)?[#:]?\s*$/;

// the latin digits of a number
const latinDigits = (value: string) =>
  value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, "");

// a phone, a national id or a card, by its digits alone
function sensitiveByDigits(raw: string, digits: string): boolean {
  const international = raw.startsWith("+") || digits.startsWith("00");
  if (digits.length >= 13 && digits.length <= 19 && !international) return true; // a card
  if (international && digits.length >= 8 && digits.length <= 15) return true; // +966…, 00966…
  if (/^9665\d{8}$/.test(digits)) return true; // 9665xxxxxxxx
  if (/^05\d{8}$/.test(digits) || /^5\d{8}$/.test(digits)) return true; // 05xxxxxxxx, 5xxxxxxxx
  if (/^[12]\d{9}$/.test(digits)) return true; // a national id or iqama
  return false;
}

/**
 * a message's text with its sensitive values replaced by REDACTED
 * @param text a client or assistant text part
 */
export function redactSensitive(text: string): string {
  return text.replace(EMAIL, REDACTED).replace(NUMBER, (raw, offset: number, whole: string) => {
    const digits = latinDigits(raw);
    const before = whole.slice(Math.max(0, offset - 25), offset);
    if (ORDER_BEFORE.test(before)) return raw;
    if (sensitiveByDigits(raw, digits)) return REDACTED;
    if (digits.length >= 4 && digits.length <= 8) {
      const after = whole.slice(offset + raw.length, offset + raw.length + 15);
      if (CODE_WORD.test(before) || CODE_WORD.test(after)) return REDACTED;
    }
    return raw;
  });
}
