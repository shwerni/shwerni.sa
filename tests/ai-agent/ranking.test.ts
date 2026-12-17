// shwerni ai agent: arabic keyword matching and the searchConsultants scores (pure functions)
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { arabicKeywords, foldArabic } from "@/lib/ai-agent/arabic";
import {
  availabilityScore,
  priceScore,
  ratingScore,
  slotLabel,
  specialtyScore,
  totalScore,
} from "@/lib/ai-agent/ranking";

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

describe("specialtyScore", () => {
  test("the share of the need's keywords found in specialties and title", () => {
    assert.equal(specialtyScore("خلافات زوجية", ["الخلافات الزوجية"], "مستشار أسري"), 1);
    assert.equal(specialtyScore("خلافات زوجية", ["القلق"], "مستشار نفسي"), 0);
    assert.equal(specialtyScore("قلق وخلافات", ["القلق"], "مستشار"), 0.5);
  });

  test("no need: neutral", () => {
    assert.equal(specialtyScore(undefined, ["القلق"], "مستشار"), 0.5);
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
