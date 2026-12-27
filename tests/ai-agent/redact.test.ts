// shwerni ai agent: a saved chat's text never keeps a phone, a national id, a card number, an email
// or a verification code; an order number after "طلب", dates, times and prices stay
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { REDACTED, redactSensitive } from "@/lib/ai-agent/redact";

const R = REDACTED;

describe("redactSensitive", () => {
  test("phones in every way they are typed", () => {
    for (const phone of ["0551234567", "551234567", "966551234567", "+966551234567", "00966551234567", "055 123 4567", "055-123-4567", "+44 20 7946 0958", "٠٥٥١٢٣٤٥٦٧"])
      assert.equal(redactSensitive(`جوالي ${phone} شكرا`), `جوالي ${R} شكرا`, phone);
  });

  test("national ids and iqamas, cards, emails", () => {
    assert.equal(redactSensitive("هويتي 1012345678"), `هويتي ${R}`);
    assert.equal(redactSensitive("إقامتي 2312345678"), `إقامتي ${R}`);
    assert.equal(redactSensitive("بطاقتي 4111 1111 1111 1111 انتهت"), `بطاقتي ${R} انتهت`);
    assert.equal(redactSensitive("4111-1111-1111-1111"), R);
    assert.equal(redactSensitive("راسلني sara.k+1@mail.co"), `راسلني ${R}`);
  });

  test("a 4 to 8 digit code next to كود / رمز / تحقق / OTP", () => {
    assert.equal(redactSensitive("كود التحقق 482913"), `كود التحقق ${R}`);
    assert.equal(redactSensitive("وصلني رمز 4829"), `وصلني رمز ${R}`);
    assert.equal(redactSensitive("OTP: 12345678"), `OTP: ${R}`);
    assert.equal(redactSensitive("482913 هو الكود"), `${R} هو الكود`);
    assert.equal(redactSensitive("الرمز ٤٨٢٩١٣"), `الرمز ${R}`);
  });

  test("order numbers after طلب, and dates, times, prices and counts stay", () => {
    for (const text of [
      "ساعدني في طلب رقم 910101",
      "الطلب 910101 ما وصلني رابطه",
      "طلبي #48291",
      "أبغى موعد يوم 2027-01-03 الساعة 17:00",
      "السعر 250 ريال لمدة 45 دقيقة",
      "باقة 4 جلسات",
    ])
      assert.equal(redactSensitive(text), text, text);
  });

  test("a short number without a code word stays; text without numbers is unchanged", () => {
    assert.equal(redactSensitive("عندي 3 أسئلة عن 2026"), "عندي 3 أسئلة عن 2026");
    assert.equal(redactSensitive("أبغى مستشار أسري"), "أبغى مستشار أسري");
  });
});
