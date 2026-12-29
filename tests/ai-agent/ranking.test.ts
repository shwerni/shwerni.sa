// shwerni ai agent: arabic keyword matching and the searchConsultants scores (pure functions)
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { arabicKeywords, foldArabic, givenChoices } from "@/lib/ai-agent/arabic";
import {
  availabilityScore,
  exposurePenalty,
  priceScore,
  ratingScore,
  slotLabel,
  totalScore,
  whyLine,
} from "@/lib/ai-agent/ranking";
import { focusNeed, parseNeed, specialtyMatch } from "@/lib/ai-agent/topics";
import { AGENT_TOPICS } from "@/constants/ai-agent/topics";
import { EXPOSURE_PENALTY, SCORE_BAND } from "@/constants/ai-agent/limits";

const keys = (topics: { key: string }[]) => topics.map((t) => t.key);

describe("foldArabic", () => {
  test("folds alef forms, ta marbuta, alef maqsura, diacritics and tatweel", () => {
    assert.equal(foldArabic("أإآ ة ى"), "ااا ه ي");
    assert.equal(foldArabic("مُسْتَشـــار"), "مستشار");
    assert.equal(foldArabic("قلق، وتوتر!"), "قلق وتوتر");
  });
});

describe("arabicKeywords", () => {
  test("drops filler words, strips the article and a leading و/ب, keeps at most max", () => {
    assert.deepEqual(arabicKeywords("أبغى مقالات عن القلق والاكتئاب عند الأطفال", 3), ["قلق", "اكتئاب", "اطفال"]);
  });

  test("deduplicates and ignores one-letter words", () => {
    assert.deepEqual(arabicKeywords("الزواج بالزواج و زواج"), ["زواج"]);
  });

  test("only filler words: no keywords", () => {
    assert.deepEqual(arabicKeywords("وش من مقالات؟"), []);
    assert.deepEqual(arabicKeywords("أبغى أقرأ عن"), []);
  });
});

describe("givenChoices", () => {
  const methods = ["visaMoyasar", "tabby"] as const;

  test("reads the length and method from the client's words, not the time", () => {
    assert.deepEqual(givenChoices(["أبغى أحجز بكرة الساعة 01:00 مساءً، 30 دقيقة، دفعة وحدة"], [30, 60], methods), {
      minutes: 30,
      method: "visaMoyasar",
    });
    assert.deepEqual(givenChoices(["٦٠ دقيقة بالتقسيط"], [30, 60], methods), { minutes: 60, method: "tabby" });
    assert.deepEqual(givenChoices(["نص ساعة"], [30, 60], methods), { minutes: 30, method: null });
  });

  test("only what the consultant offers; the latest mention wins; nothing given is null", () => {
    assert.deepEqual(givenChoices(["45 دقيقة تابي"], [30, 60], ["visaMoyasar"]), { minutes: null, method: null });
    assert.deepEqual(givenChoices(["30 دقيقة تابي", "لا خلها 60 دقيقة دفعة وحدة"], [30, 60], methods), {
      minutes: 60,
      method: "visaMoyasar",
    });
    assert.deepEqual(givenChoices(["بكرة الساعة 5"], [30, 60], methods), { minutes: null, method: null });
  });
});

describe("parseNeed", () => {
  test("a topic the client excludes is negative, the rest positive", () => {
    const need = parseNeed("محتاج مساعدة في سلوك الأطفال مش الانفصال");
    assert.deepEqual(keys(need.positive), ["children_behaviour"]);
    assert.deepEqual(keys(need.negative), ["separation"]);
    assert.deepEqual(keys(parseNeed("سلوك الأطفال", "الانفصال").negative), ["separation"]);
  });

  test("a negated adjective is not an excluded topic", () => {
    assert.deepEqual(keys(parseNeed("زوجي مو مهتم فيني").positive), ["spouse_silence"]);
    assert.deepEqual(parseNeed("زوجي مو مهتم فيني").negative, []);
  });

  test("the longest term wins, and a word ending must be a real one", () => {
    assert.deepEqual(keys(parseNeed("طلاق عاطفي").positive), ["emotional_divorce"]);
    assert.deepEqual(keys(parseNeed("اختيار تخصص").positive), ["career"]);
    assert.deepEqual(keys(parseNeed("أبي أكلم أحد").positive), []);
  });

  test("who the need is about counts only when nothing says what", () => {
    assert.deepEqual(keys(parseNeed("أخوي مدمن").positive), ["addiction"]);
    assert.deepEqual(keys(parseNeed("مشاكل مع زوجي").positive), ["marital_conflict"]);
    assert.deepEqual(keys(parseNeed("زوجي").positive), ["spouse"]);
  });

  test("pills and drinking alone are not addiction; with drugs or alcohol they are", () => {
    assert.deepEqual(keys(parseNeed("آخذ حبوب للصداع").positive), []);
    assert.deepEqual(keys(parseNeed("زوجي يشرب كثير قهوة").positive), ["spouse"]);
    assert.deepEqual(keys(parseNeed("أخوي ياخذ حبوب مخدرة").positive), ["addiction"]);
    assert.deepEqual(keys(parseNeed("زوجي يشرب خمر").positive), ["addiction"]);
    assert.deepEqual(keys(parseNeed("مسكر").positive), ["addiction"]);
  });

  test("a complex (عقدة) is never a contract; a contract still is", () => {
    assert.ok(!keys(parseNeed("عندي عقدة نفسية").positive).includes("contracts"));
    assert.ok(!keys(parseNeed("العقدة من الماضي").positive).includes("contracts"));
    assert.deepEqual(keys(parseNeed("صياغة عقد إيجار").positive), ["contracts"]);
    assert.deepEqual(keys(parseNeed("عقدي مع الشركة").positive), ["contracts"]);
  });

  test("a system (نظام) counts only with a legal word in the need", () => {
    assert.deepEqual(keys(parseNeed("أبي أنظم نظام نومي").positive), ["sleep"]);
    assert.deepEqual(keys(parseNeed("نظام").positive), []);
    assert.ok(keys(parseNeed("مخالفة نظام البلدية").positive).includes("regulations"));
    assert.ok(keys(parseNeed("قضية ضد جهة حكومية حسب الأنظمة").positive).includes("regulations"));
  });

  test("a company and a ruling are weak words; wisdom is never a ruling", () => {
    assert.deepEqual(keys(parseNeed("مديري في الشركة يضغطني").positive), ["work_stress"]);
    assert.deepEqual(keys(parseNeed("مشكلة مع الشركة").positive), ["company"]);
    assert.deepEqual(keys(parseNeed("صدر حكم ضدي").positive), ["ruling"]);
    assert.deepEqual(keys(parseNeed("أبي أتعلم الحكمة").positive), []);
    assert.deepEqual(keys(parseNeed("تنفيذ حكم نفقة").positive).sort(), ["family_law", "litigation"]);
  });

  test("العادة السرية is its own topic (pornography and intimacy specialties), never the compulsive habits", () => {
    for (const text of [
      "زوجي يمارس العادة وينكر",
      "زوجتي تمارس العادة السرية",
      "أبغى أترك العادة السرية",
      "عندي إدمان العادة",
      "استمناء",
    ]) {
      assert.deepEqual(keys(parseNeed(text).positive), ["masturbation"], text);
    }
    assert.deepEqual(keys(parseNeed("عندي عادة سيئة").positive), ["habits"]);
    assert.ok(!keys(parseNeed("زوجي يمارس عادته اليومية بالمشي").positive).includes("masturbation"));

    const need = parseNeed("زوجي يمارس العادة وينكر");
    const porn = specialtyMatch(need, ["مشاهدة الأفلام الإباحية"], "");
    const intimacy = specialtyMatch(need, ["العلاقات الحميمية"], "");
    const habits = specialtyMatch(need, ["قضم الاظافر", "بناء العادات"], "");
    assert.equal(porn.score, 1);
    assert.equal(intimacy.matched, "العلاقات الحميمية", "a family consultant matches it too");
    assert.ok(intimacy.score > habits.score);
    assert.equal(habits.score, 0);
    // a family search keeps it (no family topic beside the spouse)
    assert.deepEqual(keys(focusNeed(need, "FAMILY").positive), ["masturbation"]);
  });

  test("the searched category's topics first", () => {
    const need = parseNeed("قضية حضانة عيالي ومشاكل سلوك");
    assert.deepEqual(keys(focusNeed(need, "LAW").positive), ["family_law", "litigation"]);
  });

  test("generic words only: no topic and no words (neutral)", () => {
    const need = parseNeed("أبغى أحجز جلسة مع مستشار أسري");
    assert.deepEqual(need.positive, []);
    assert.deepEqual(need.words, []);
  });

  test("every topic's specialties are unique and every topic has terms", () => {
    for (const topic of AGENT_TOPICS) {
      assert.ok(topic.terms.length > 0, topic.key);
      assert.equal(new Set(topic.specialties).size, topic.specialties.length, topic.key);
    }
    assert.equal(new Set(AGENT_TOPICS.map((t) => t.key)).size, AGENT_TOPICS.length);
  });
});

describe("specialtyMatch", () => {
  const kids = parseNeed("سلوك الأطفال مش الانفصال");

  test("the topic's first specialty counts most; the matched one leads the chips", () => {
    const match = specialtyMatch(kids, ["احتواء زوجي", "العناد", "تعديل السلوك"], "مستشار");
    assert.equal(match.score, 1);
    assert.equal(match.matched, "تعديل السلوك");
    assert.deepEqual(match.ordered.slice(0, 2), ["تعديل السلوك", "العناد"]);
  });

  test("the excluded topic's specialty lowers the score and goes last", () => {
    const both = specialtyMatch(kids, ["الانفصال والطلاق", "تعديل السلوك", "احتواء زوجي"], "مستشار");
    const only = specialtyMatch(kids, ["تعديل السلوك"], "مستشار");
    assert.ok(only.score > both.score);
    assert.equal(both.ordered.at(-1), "الانفصال والطلاق");
  });

  test("the title alone counts less; nothing: 0; no need: neutral", () => {
    assert.equal(specialtyMatch(parseNeed("تربية"), [], "مستشارة تربية وأسرة").score, 0.5);
    assert.equal(specialtyMatch(parseNeed("قلق"), ["الانفصال والطلاق"], "مستشار").score, 0);
    assert.equal(specialtyMatch(parseNeed(undefined), ["القلق والتوتر"], "مستشار").score, 0.5);
  });

  test("a clearly better match (0.2 more) beats the most band and exposure can add", () => {
    const strong = totalScore({ specialty: 1, availability: 0.5, rating: 0.8, price: 0.5 }) - EXPOSURE_PENALTY;
    const weak = totalScore({ specialty: 0.8, availability: 0.5, rating: 0.8, price: 0.5 }) + SCORE_BAND;
    assert.ok(strong > weak);
  });
});

describe("exposurePenalty and whyLine", () => {
  test("no penalty for a few shows, the whole penalty for many", () => {
    assert.equal(exposurePenalty(3), 0);
    assert.equal(exposurePenalty(500), EXPOSURE_PENALTY);
  });

  test("only the matched specialty, in the consultant's gender (the time is on the card)", () => {
    assert.equal(whyLine("تعديل السلوك", false), "متخصص في تعديل السلوك");
    assert.equal(whyLine("تعديل السلوك", true), "متخصصة في تعديل السلوك");
    assert.equal(whyLine(null, true), null);
  });
});

describe("availabilityScore", () => {
  const now = new Date(2026, 11, 17, 10, 0);

  test("within a day: 1; a week out: 0.2; no slot: 0", () => {
    assert.equal(availabilityScore({ date: "2026-12-17", time: "14:00" }, now), 1);
    assert.equal(availabilityScore({ date: "2026-12-24", time: "10:00" }, now), 0.2);
    assert.equal(availabilityScore(null, now), 0);
  });

  test("sooner scores higher", () => {
    const soon = availabilityScore({ date: "2026-12-19", time: "10:00" }, now);
    const later = availabilityScore({ date: "2026-12-22", time: "10:00" }, now);
    assert.ok(soon > later);
  });
});

describe("ratingScore", () => {
  test("many reviews beat a perfect rate from one review", () => {
    assert.ok(ratingScore(4.8, 50, 4) > ratingScore(5, 1, 4));
  });

  test("no rate counts as the average", () => {
    assert.equal(ratingScore(null, 0, 4), 4 / 5);
  });
});

describe("priceScore", () => {
  test("no budget: neutral; over it or unpriced: 0; cheaper within it: higher", () => {
    assert.equal(priceScore(300, undefined), 0.5);
    assert.equal(priceScore(300, 200), 0);
    assert.equal(priceScore(null, 200), 0);
    assert.ok(priceScore(100, 200) > priceScore(190, 200));
  });
});

describe("totalScore", () => {
  test("specialty match outweighs a sooner slot", () => {
    const match = totalScore({ specialty: 1, availability: 0.2, rating: 0.8, price: 0.5 });
    const soon = totalScore({ specialty: 0, availability: 1, rating: 0.8, price: 0.5 });
    assert.ok(match > soon);
  });
});

describe("slotLabel", () => {
  test("today, tomorrow, then the day name and date", () => {
    assert.equal(slotLabel({ date: "2026-12-17", time: "14:00" }, "2026-12-17"), "اليوم 02:00 مساءً");
    assert.equal(slotLabel({ date: "2026-12-18", time: "09:30" }, "2026-12-17"), "بكرة 09:30 صباحاً");
    assert.equal(slotLabel({ date: "2026-12-20", time: "14:00" }, "2026-12-17"), "الأحد 20-12 · 02:00 مساءً");
  });
});
