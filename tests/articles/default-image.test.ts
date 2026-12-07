// articles without an image (image ""): the page, the cards, og / twitter / json-ld and the app's
// routes get the default image instead of an empty grey box
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import sharp from "sharp";

import { DEFAULT_ARTICLE_IMAGE } from "@/constants/articles";
import { articleImage, articleImageUrl } from "@/utils/article";

const OWN = "https://huqzhdqiy3.ufs.sh/f/abc";

test("an article's own image is kept", () => {
  assert.equal(articleImage(OWN), OWN);
  assert.equal(articleImageUrl(OWN), OWN);
});

test("no image (empty, blank, null): the default, relative for <Image>, absolute for meta and the app", () => {
  for (const none of ["", "   ", null, undefined]) {
    assert.equal(articleImage(none), "/meta/article-default.jpg");
    assert.equal(articleImageUrl(none), "https://www.shwerni.sa/meta/article-default.jpg");
  }
});

test("the default image exists in public/ at the article size (1200×630)", async () => {
  const file = path.join(__dirname, "..", "..", "public", DEFAULT_ARTICLE_IMAGE);
  const meta = await sharp(file).metadata();
  assert.equal(meta.format, "jpeg");
  assert.equal(meta.width, 1200);
  assert.equal(meta.height, 630);
});
