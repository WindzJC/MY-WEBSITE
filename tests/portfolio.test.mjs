import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const servicePage = await readFile(new URL("../author-websites.html", import.meta.url), "utf8");
const portfolioPage = await readFile(new URL("../our-work/author-websites.html", import.meta.url), "utf8");
const overviewPage = await readFile(new URL("../our-work.html", import.meta.url), "utf8");

test("author website portfolio contains seven projects including Robert S. Maiden", () => {
  const grid = portfolioPage.match(/<div class="as-project-grid as-website-project-grid">([\s\S]*?)<\/div><\/section>/)?.[1];
  assert.ok(grid, "author website project grid is present");
  assert.equal((grid.match(/<article class="as-project-card">/g) ?? []).length, 7);
  assert.match(grid, /Homepage concept · Dark fantasy &amp; short stories/);
  assert.match(grid, /Robert S\. Maiden — All for Her, Them, and Me/);
  assert.match(grid, /https:\/\/robert-maiden-website\.pages\.dev\//);
  assert.match(grid, /\/case-studies\/robert-maiden-author-website\.webp/);
  assert.doesNotMatch(grid, /Client website[^<]*Robert S\. Maiden|Robert S\. Maiden[^<]*Client website/i);
});

test("author website service page includes Robert as a homepage concept", () => {
  assert.match(servicePage, /HOMEPAGE CONCEPT \/ ROBERT S\. MAIDEN/);
  assert.match(servicePage, /<h3>All for Her, Them, and Me<\/h3>/);
  assert.match(servicePage, /including <cite>It’s a Puzzle<\/cite>/);
  assert.equal((servicePage.match(/href="\/our-work\/author-websites">See all website projects ↗</g) ?? []).length, 1);
  assert.doesNotMatch(servicePage, /See all seven websites/);
});

test("Our Work routes both legacy anchors to complete galleries without duplicating cards", () => {
  const links = [...overviewPage.matchAll(/<a id="(websites|trailers)" href="([^"]+)">\s*<img src="([^"]+)"/g)];
  assert.deepEqual(links.map(m => m.slice(1)), [
    ["websites", "/our-work/author-websites", "/case-studies/jeffery-sealing-detail.webp"],
    ["trailers", "/our-work/book-trailers", "/case-studies/stills/hide-forest.jpg"],
  ]);
  assert.match(overviewPage, /one commissioned website and six homepage concepts/);
  assert.doesNotMatch(overviewPage, /as-project-card|as-site-thumb|as-video-thumb/);
  assert.equal(portfolioPage.match(/<article class="as-project-card">/g)?.length, 7);

  for (const url of [
    "www.jefferysealing.com",
    "david-graham-website.pages.dev",
    "mark-website-eij.pages.dev",
    "michael-s-website-2m5.pages.dev",
    "tony-website.pages.dev",
    "robert-maiden-website.pages.dev",
  ]) {
    assert.ok(portfolioPage.includes(url), "Missing website: " + url);
  }

  assert.doesNotMatch(portfolioPage, /predator-awareness-website/);
  assert.match(portfolioPage, /<figure class="as-card-media"><img src="\/case-studies\/mark-coats-author-website\.webp"[^>]*><\/figure>\s*<div class="as-card-content"><span class="as-tag">Homepage concept · Ranching nonfiction<\/span><h3>Mark Coats — Predator Awareness/);

  const robertPattern = /<article class="as-project-card"><a class="as-site-thumb" href="https:\/\/robert-maiden-website\.pages\.dev\/"[\s\S]*?<\/article>/;
  const canonicalCard = portfolioPage.match(robertPattern)?.[0];
  assert.match(canonicalCard, /Homepage concept/);
  assert.match(canonicalCard, /robert-maiden-author-website\.webp/);
  assert.equal((portfolioPage.match(/robert-maiden-website\.pages\.dev/g) ?? []).length, 2, "Robert appears only once");
});