import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { trailerIdFrom } from "../trailer-lightbox.js";

import { serviceKey } from '../inquiry-services.js';
const page = await readFile(new URL("../book-trailers.html", import.meta.url), "utf8");
const section = page.match(/<section class="as-section as-difference"[\s\S]*?<\/section>/)?.[0] ?? "";

const catalogue = await readFile(new URL("../our-work/book-trailers.html", import.meta.url), "utf8");
const entries = [...catalogue.matchAll(/<article class="as-project-card">([\s\S]*?)<\/article>/g)].map(([, card]) => {
  const id = trailerIdFrom(card.match(/class="as-video-thumb" href="([^"]+)"/)[1]);
  const [, credit, title] = card.match(/<span class="as-tag">([^<]+)<\/span><h3>([^<]+)<\/h3>/);
  return [id, { credit, title }];
});
const films = [...page.matchAll(/<a class="screen-film[^"]*" href="([^"]+)"([^>]*)>([\s\S]*?)<\/a>/g)];

test("the opening and programme present six distinct published films before the craft study", () => {
  assert.equal(films.length, 6);
  const ids = films.map(([, href]) => trailerIdFrom(href));
  assert.deepEqual(ids, ["luX6gA05Si4", "96weNjdV0A4", "fNwTSZKmpis", "YJNUH5L8cFc", "o0Vr7hwgJsc", "gLTgp94h170"]);
  assert.equal(new Set(ids).size, 6);
  assert.equal(page.match(/youtube\.com\/watch/g).length, films.length);
  assert.match(films[0][0], /screen-lead/);
  assert.ok(films[0].index < page.indexOf('class="programme"'));
  assert.ok(films[5].index < page.indexOf('id="astra-difference"'));
  assert.doesNotMatch(page, /<iframe|<video|autoplay|youtube-nocookie|i\.ytimg/);
});

test("each poster and title share a labeled, script-independent link with the exact catalogue credit", async () => {
  const byId = new Map(entries);
  for (const [index, [, href, attrs, body]] of films.entries()) {
    const { title, credit } = byId.get(trailerIdFrom(href));
    assert.ok(body.includes("<strong>" + title + "</strong>"));
    assert.ok(body.includes('<span class="screen-credit">' + credit + '</span>'));
    assert.ok(attrs.includes('aria-label="Play ' + title + ' — ' + credit + '"'));
    assert.match(attrs, /target="_blank" rel="noopener noreferrer"/);
    assert.match(body, /class="screen-play" aria-hidden="true">▶/);
    assert.match(body, index ? /loading="lazy"/ : /fetchpriority="high"/);
    const path = body.match(/<img src="(\/[^"]+)" width="\d+" height="\d+"/)[1];
    assert.ok((await readFile(new URL("../public" + path, import.meta.url))).length > 1000);
  }
});

test("the complete portfolio link follows the selection and matches the published count", () => {
  const count = entries.length;
  assert.equal(count, 11);
  const [content, footer] = page.split("</main>");
  assert.equal(content.match(/href="\/our-work\/book-trailers"/g).length, 1);
  assert.match(footer, /href="\/our-work\/book-trailers">Trailer Projects/);
  const link = page.indexOf('href="/our-work/book-trailers">Explore all ' + count + ' trailers and teasers');
  assert.ok(link > films.at(-1).index && link < page.indexOf('id="astra-difference"'));
  assert.ok(catalogue.includes(count + " published book trailers and teasers"));
  assert.match(catalogue, /href="\/book-trailers#trailer-pricing"/);
});

test("trailer service explains craft with genuine published portfolio frames", async () => {
  assert.match(section, /The Astra difference/);
  assert.match(page, /Make them <em>feel the story/);
  for (const name of ["hide-movement.jpg", "hide-forest.jpg", "hide-door.jpg", "queen-window.jpg"]) {
    assert.ok(section.includes("/case-studies/stills/" + name));
    const asset = await readFile(new URL("../public/case-studies/stills/" + name, import.meta.url));
    assert.ok(asset.length > 1000);
  }
  assert.match(section, /Three frames from <cite>Hide and Seek/);
  assert.deepEqual([...section.matchAll(/<figcaption><strong>([^<]+)</g)].map(m => m[1]), ["Movement", "Atmosphere", "Anticipation"]);
  assert.doesNotMatch(section, /<iframe|<video|westbow|guarantee/i);
  for (const href of ["/projects/hide-and-seek", "/projects/queen-of-intelligence"]) assert.ok(section.includes('href="' + href + '"'));
});

test("production steps, prices and quote routes are available without opening a player", () => {
  const process = page.match(/<section class="production"[\s\S]*?<\/section>/)[0];
  assert.equal(process.match(/<li>/g).length, 3);
  assert.match(process, /approve the script or creative outline/);
  assert.match(page, /editing-led.*licensed or client-approved material.*Live-action filming, actors and custom location shoots are not part/);
  assert.equal(page.match(/href="#trailer-pricing"/g).length, 2);
  assert.equal(page.match(/href="\/\?intent=quote&amp;service=trailer&amp;source=trailer-quote#start"/g).length, 3);
  assert.match(page, /<section class="as-section as-pricing-section" id="trailer-pricing"/);
  assert.match(page, /<strong><span class="promo-only">\$849 <del class="was"><span class="sr-only">Regular price <\/span>\$999<\/del><\/span><span class="regular-only">\$999<\/span> <small>USD<\/small><\/strong>/);
  assert.match(page, /href="\/\?intent=quote&amp;service=trailer&amp;source=trailer-quote#start"/);
  assert.equal(serviceKey(decodeURIComponent("Book%20promotion%20%2F%20trailer")), "trailer");
  assert.equal((page.match(/source=trailer-quote#start/g) ?? []).length, 3);
  assert.match(page, /src="\/trailer-lightbox.js"/);
});
