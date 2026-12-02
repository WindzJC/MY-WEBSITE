import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const homepage = await readFile(new URL("../index.html", import.meta.url), "utf8");
const authorWebsites = await readFile(new URL("../author-websites.html", import.meta.url), "utf8");

const jsonLdBlocks = [...homepage.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .map((match) => JSON.parse(match[1]));
const service = jsonLdBlocks
  .flatMap((block) => block["@graph"] ?? [])
  .find((entry) => entry["@type"] === "Service" && entry["@id"]?.endsWith("#author-services"));

test("homepage advertises the approved prices and savings", () => {
  for (const text of ["$699", "$599", "$999", "$1,499", "$1,698", "SAVE $199"]) {
    assert.match(homepage, new RegExp(text.replace("$", "\\$")));
  }
  assert.doesNotMatch(homepage, /\$299\b/);
  assert.match(homepage, /<del>\$1,698<\/del> when purchased separately/);
  assert.match(homepage, /WEBSITE \+ TRAILER BUNDLE/);
  assert.doesNotMatch(homepage, /limited[- ]time/i);
  assert.doesNotMatch(homepage, /countdown|last chance|validThrough/i);
});

test("structured offers match the customer-facing prices", () => {
  assert.ok(service, "author services JSON-LD is present");
  const prices = Object.fromEntries(service.offers.map((offer) => [offer.name, offer.price]));
  assert.deepEqual(prices, {
    "Author Website": "699",
    "Cinematic Book Trailer": "999",
    "Website + Trailer Bundle": "1499",
    "Original Illustrated Book Cover": "599",
  });
});

test("author website service page uses the approved one-time starting price", () => {
  assert.match(authorWebsites, /<strong>\$699 <small>USD<\/small><\/strong>/);
  assert.match(authorWebsites, /Website design and development from \$699, paid once for the agreed scope/);
  assert.match(authorWebsites, /Domain registration, renewal and any paid hosting are separate/);
  assert.match(authorWebsites, /Two standard revision rounds included/);
  assert.match(authorWebsites, /30 days of post-launch bug fixes/);
  assert.match(authorWebsites, /Additional functionality and future updates are quoted and approved/);
});

test("author website page CTAs request the complimentary homepage concept", () => {
  const ctas = [...authorWebsites.matchAll(/<a class="as-button primary" href="([^"]+)">([^<]+)/g)];
  assert.equal(ctas.length, 3);
  for (const [, href, label] of ctas) {
    assert.equal(href, "/?intent=concept#start");
    assert.match(label, /^REQUEST MY FREE HOMEPAGE CONCEPT/);
  }
  assert.doesNotMatch(authorWebsites, /class="as-button primary"[^>]*>GET MY FREE REVIEW/);
  assert.match(authorWebsites, /See a bespoke homepage direction inspired by your books, with no obligation to proceed\./);
  assert.match(authorWebsites, /confirm it’s a fit before creating the concept/);
});
