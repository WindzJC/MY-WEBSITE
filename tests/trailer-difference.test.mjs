import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { trailerIdFrom } from "../trailer-lightbox.js";

import { serviceKey } from '../inquiry-services.js';
const page = await readFile(new URL("../book-trailers.html", import.meta.url), "utf8");
const section = page.match(/<section class="as-section as-difference"[\s\S]*?<\/section>/)?.[0] ?? "";

test("trailer service explains craft with genuine published portfolio frames", async () => {
  assert.match(section, /THE ASTRA DIFFERENCE/);
  assert.match(section, /Make them feel the story/);
  for (const name of ["hide-movement.jpg", "hide-forest.jpg", "hide-door.jpg", "queen-window.jpg"]) {
    assert.ok(section.includes("/case-studies/stills/" + name));
    const asset = await readFile(new URL("../public/case-studies/stills/" + name, import.meta.url));
    assert.ok(asset.length > 1000);
  }
  assert.match(section, /These are stills, not the complete edit/);
  assert.doesNotMatch(section, /<iframe|<video|westbow|guarantee/i);
});

test("published trailers use existing click-to-play player and proof destinations", () => {
  const links = [...section.matchAll(/href="(https:\/\/www\.youtube\.com\/watch\?v=[\w-]+)"/g)].map(m => m[1]);
  assert.deepEqual([...new Set(links.map(trailerIdFrom))].sort(), ["96weNjdV0A4", "YJNUH5L8cFc", "fNwTSZKmpis", "luX6gA05Si4"].sort());
  for (const href of ["/projects/hide-and-seek", "/projects/queen-of-intelligence", "/our-work/book-trailers", "#trailer-pricing"]) assert.ok(section.includes('href="' + href + '"'));
  assert.equal((section.match(/class="as-button primary"/g) ?? []).length, 1);
  assert.match(page, /<section class="as-section as-pricing-section" id="trailer-pricing"/);
  assert.match(page, /<strong><span class="promo-only">\$849 <del class="was"><span class="sr-only">Regular price <\/span>\$999<\/del><\/span><span class="regular-only">\$999<\/span> <small>USD<\/small><\/strong>/);
  assert.match(page, /href="\/\?intent=quote&amp;service=trailer&amp;source=trailer-quote#start"/);
  assert.equal(serviceKey(decodeURIComponent("Book%20promotion%20%2F%20trailer")), "trailer");
  assert.equal((page.match(/source=trailer-quote#start/g) ?? []).length, 3);
  assert.match(page, /src="\/trailer-lightbox.js"/);
});
