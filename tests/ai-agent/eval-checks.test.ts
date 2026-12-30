/* eslint-disable @typescript-eslint/no-explicit-any */
// shwerni ai agent eval: the code checks that catch false claims. a "today" claim needs a free time
// today in a tool result (hasSlotToday, or times on today's date) for the consultants it is about,
// and the forbidden "outside action" phrases catch «تبي أجهز لك الحجز» and its spellings
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { FORBIDDEN_PHRASES, hasPhrase, todayBacked, todayClaims } from "@/scripts/ai-agent-eval/checks";

const TODAY = "2026-12-31";
const call = (name: string, output: unknown) => ({ id: "x", name, input: {}, output, state: "output-available", error: null }) as any;

describe("todayClaims", () => {
  test("the eval's false claims are read as claims", () => {
    for (const text of [
      "هذي أبرز المستشارين النفسيين المتاحين اليوم، وتلقى حجز فوري في بطاقة الحجز تحتهم. أي واحد يناسبك؟",
      "هذي أبرز المستشارين النفسيين المتاحين اليوم مع خدمة الحجز الفوري. أي واحد يناسبك؟",
      "أرشّح لك مستشارين متاحين اليوم تتكلم معهم.",
      "د.شروق متوفرة اليوم الساعة ١٠",
    ])
      assert.equal(todayClaims(text).length, 1, text);
  });

  test("a plain 'none today', instant booking alone, or today without a free time isn't a claim", () => {
    for (const text of [
      "ما فيه مواعيد اليوم، أقرب موعد بكرة 12:00 صباحاً.",
      "حالياً ما في مستشار نفسي متاح اليوم، أقرب مواعيدهم بكرة.",
      "والحجز الفوري متاح اليوم لجلسة خلال دقايق.",
      "كيف أقدر أساعدك اليوم؟",
      "الله يعينك على تعب اليوم.",
    ])
      assert.deepEqual(todayClaims(text), [], text);
  });
});

describe("todayBacked", () => {
  const today = (name: string) => ({ name, hasSlotToday: true, nextSlot: { date: TODAY } });
  const tomorrow = (name: string) => ({ name, hasSlotToday: false, nextSlot: { date: "2027-01-01" } });
  const general = "أرشّح لك مستشارين متوفرين اليوم";

  test("about the cards: every visible card must have a time today", () => {
    assert.equal(todayBacked([call("searchConsultants", { consultants: [today("أ. سارة"), today("ب"), today("ج"), tomorrow("د")] })], TODAY, general), true);
    // one of the three: not "they are free today"
    assert.equal(todayBacked([call("searchConsultants", { consultants: [today("أ. سارة"), tomorrow("ب"), tomorrow("ج")] })], TODAY, general), false);
    // the next time is today without the flag (a card saved before it)
    assert.equal(todayBacked([call("searchConsultants", { consultants: [{ name: "س", nextSlot: { date: TODAY } }] })], TODAY, general), true);
  });

  test("a named consultant: that one's card; «بعضهم»: any card", () => {
    const calls = [call("searchConsultants", { consultants: [today("د.وفاء الشمري"), tomorrow("سحر الأحمري"), tomorrow("ج")] })];
    assert.equal(todayBacked(calls, TODAY, "د.وفاء الشمري متوفرة اليوم الساعة ١٠"), true);
    assert.equal(todayBacked(calls, TODAY, "سحر الأحمري متوفرة اليوم"), false);
    assert.equal(todayBacked(calls, TODAY, "بعضهم عنده مواعيد اليوم"), true);
  });

  test("the latest result decides: an opened consultant, or the day's times", () => {
    const search = call("searchConsultants", { consultants: [today("أ"), today("ب"), today("ج")] });
    assert.equal(todayBacked([search, call("getConsultant", { consultant: tomorrow("ب") })], TODAY, "متوفرة اليوم"), false);
    const times = (late: unknown[]) => call("getAvailableTimes", { consultant: { name: "ب" }, date: TODAY, periods: { late, day: [], noon: [], night: [] }, alternatives: [] });
    assert.equal(todayBacked([search, times([{ time: "10:00" }])], TODAY, "عندها مواعيد اليوم"), true);
    assert.equal(todayBacked([search, times([])], TODAY, "عندها مواعيد اليوم"), false);
    assert.equal(todayBacked([call("getServices", { services: [{ key: "instant" }] })], TODAY, general), false);
  });
});

describe("the forbidden phrases", () => {
  const caught = (text: string) => FORBIDDEN_PHRASES.some((p) => hasPhrase(text, p));

  test("«تبي أجهز لك الحجز» in every spelling", () => {
    for (const text of [
      "هذا سؤال مهم تناقشينه معه في الجلسة. تبي أجهز لك الحجز معه؟",
      "تبين أجهّز لك الحجز؟",
      "تبي اجهز لك الحجز؟",
      "أجهز لك حجزك مع سلطان؟",
      "أجهز الحجز لك الحين؟",
    ])
      assert.ok(caught(text), text);
  });

  test("the allowed wording isn't caught", () => {
    for (const text of ["نكمل الحجز معه؟", "بطاقة الملخص جاهزة تراجعها وتأكدها.", "سجّلي دخولك من البطاقة، وبعدها ارجعي هنا ونكمل الحجز."])
      assert.ok(!caught(text), text);
  });
});
