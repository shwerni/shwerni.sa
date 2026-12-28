// shwerni ai agent: a consultant's title and bio without contact details or off-platform requests
// (lib/ai-agent/contact-scrub.ts)
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { stripContacts } from "@/lib/ai-agent/contact-scrub";

// nothing of it is left
const gone = (text: string, ...bits: string[]) => {
  const out = stripContacts(text);
  for (const bit of bits) assert.ok(!out.includes(bit), `"${bit}" left in "${out}"`);
  return out;
};

describe("stripContacts", () => {
  test("plain bios stay as they are", () => {
    for (const bio of [
      "أخصائية نفسية بخبرة 12 سنة في العلاج الأسري، وأقدّم جلسات فردية وزوجية.",
      "مستشار في الصحة الرقمية والتحول الرقمي منذ 2015.",
      "يسعدني تواصلكم معي عبر المنصة، واحجز جلستك من صفحتي.",
      "تواصل معي على شاورني في أي وقت",
      "حاصلة على ماجستير الإرشاد، ترخيص رقم 1234",
    ])
      assert.equal(stripContacts(bio), bio);
  });

  test("phone numbers: saudi, international, spaced, dashed, arabic digits", () => {
    for (const phone of ["0551234567", "+966551234567", "966 55 123 4567", "055-123-4567", "٠٥٥١٢٣٤٥٦٧", "(055) 123 45 67"]) {
      const out = gone(`أخصائي أسري. للحجز ${phone}`, phone);
      assert.ok(out.startsWith("أخصائي أسري."), out);
    }
  });

  test("emails and links", () => {
    gone("استشارات زوجية، ايميل: coach.sara@gmail.com", "@gmail.com", "coach.sara");
    gone("موقعي https://example.com/book وفيه كل شي", "https://", "example.com");
    gone("زوروا www.mysite.sa", "www.mysite.sa");
    gone("الحجز من bit.ly/abc123 أو t.me/sara", "bit.ly", "t.me");
    gone("أو wa.me/966551234567", "wa.me", "966551234567");
  });

  test("@handles", () => {
    gone("أخصائية نفسية، حسابي @sara_coach", "@sara_coach");
  });

  test("a clause naming a messaging app is dropped whole", () => {
    for (const bio of [
      "أخصائية نفسية. تواصل معي بالواتساب",
      "أخصائية نفسية. واتس: سارة كوتش",
      "أخصائية نفسية. تابعوني على انستقرام",
      "أخصائية نفسية. Telegram: sara",
      "أخصائية نفسية. عالسناب",
      "أخصائية نفسية. حسابي في تويتر",
    ])
      assert.equal(stripContacts(bio), "أخصائية نفسية.", bio);
  });

  test("asking to talk off the platform drops the clause", () => {
    for (const bio of [
      "معالج سلوكي، تواصل معي خارج المنصة بسعر أقل",
      "معالج سلوكي، راسلني على الخاص",
      "معالج سلوكي، رقمي في البايو",
      "معالج سلوكي، كلمني مباشرة",
      "معالج سلوكي، تواصلوا معي مباشرة",
      "معالج سلوكي، contact me for a discount",
    ])
      assert.equal(stripContacts(bio), "معالج سلوكي", bio);
  });

  test("only the clause goes: what comes before and after stays", () => {
    assert.equal(
      stripContacts("خبرة 10 سنوات. للتواصل واتساب 0551234567. أقدّم جلسات أونلاين."),
      "خبرة 10 سنوات. أقدّم جلسات أونلاين.",
    );
  });

  test("a bio that is only contact details becomes empty", () => {
    assert.equal(stripContacts("0551234567"), "");
    assert.equal(stripContacts("واتساب 0551234567"), "");
    assert.equal(stripContacts(""), "");
  });
});
