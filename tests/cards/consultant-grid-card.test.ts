// the shared grid card that replaced three identical copies (/consultants, /freesessions, /event):
// rendered, with its default link and review word, and the free-sessions link and word
import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ConsultantGridCard } from "@/components/clients/shared/consultant-grid-card";

const consultant = {
  cid: 7,
  name: "د. سارة",
  image: null,
  gender: "FEMALE",
  category: "FAMILY",
  rate: 4.5,
  years: 0,
  review_count: 12,
} as unknown as React.ComponentProps<typeof ConsultantGridCard>["consultant"];

const render = (props: Partial<React.ComponentProps<typeof ConsultantGridCard>> = {}) =>
  renderToStaticMarkup(React.createElement(ConsultantGridCard, { consultant, ...props }));

test("default: links to his page and says تقييمات", () => {
  const html = render();
  assert.ok(html.includes('href="/consultants/7"'));
  assert.ok(html.includes("تقييمات"));
  assert.ok(html.includes("د. سارة"));
  // years 0 shows as 1, as before
  assert.match(html.replace(/<!-- -->/g, ""), /خبرة 1 سنوات/);
});

test("free sessions: its own link and مرجعات", () => {
  const html = render({ href: "/freesessions/consultants/7", reviewsLabel: "مرجعات" });
  assert.ok(html.includes('href="/freesessions/consultants/7"'));
  assert.ok(html.includes("مرجعات"));
  assert.ok(!html.includes("تقييمات"));
});

test("no reviews and no rate: neither shows", () => {
  const html = render({ consultant: { ...consultant, review_count: 0, rate: 0 } });
  assert.ok(!html.includes("تقييمات"));
  assert.ok(!html.includes("4.5"));
});
