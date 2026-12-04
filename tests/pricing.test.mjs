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
  for (const text of ["$899", "$699", "$999", "$1,499", "$1,699", "$1,898", "SAVE $199"]) {
    assert.match(homepage, new RegExp(text.replace("$", "\\$")));
  }
  assert.doesNotMatch(homepage, /\$299\b/);
  assert.match(homepage, /<del>\$1,898<\/del> when purchased separately/);
  assert.match(homepage, /WEBSITE \+ TRAILER BUNDLE/);
  assert.doesNotMatch(homepage, /limited[- ]time/i);
  assert.doesNotMatch(homepage, /countdown|last chance|validThrough/i);
});

test("structured offers match the customer-facing prices", () => {
  assert.ok(service, "author services JSON-LD is present");
  const prices = Object.fromEntries(service.offers.map((offer) => [offer.name, offer.price]));
  assert.deepEqual(prices, {
    "Author Website": "899",
    "Cinematic Book Trailer": "999",
    "Website + Trailer Bundle": "1699",
    "Original Illustrated Book Cover": "699",
    "Cinematic Author Film": "1499",
  });
});

test("every visible standalone price matches its structured offer", () => {
  const offers = Object.fromEntries(service.offers.map((offer) => [offer.name, offer.price]));
  const prices = homepage.match(/<div class="ah-prices"[\s\S]*?<p class="ah-fine">/)[0];
  const cards = [...prices.matchAll(/<article(?! class="is-featured ah-bundle")[^>]*>\s*<h3>([^<]+)<\/h3>\s*<p class="ah-price"><small>[^<]+<\/small>\$([\d,]+)<\/p>/g)];
  assert.equal(cards.length, 4, "four standalone pricing cards");
  for (const [, name, price] of cards) assert.equal(offers[name], price.replace(",", ""), name);
  const serviceCards = [...homepage.match(/<section class="astra-cinema-services"[\s\S]*?<\/section>/)[0].matchAll(/<strong>([^<]+)<\/strong><span class="ah-service-price">Starting at \$([\d,]+) USD/g)];
  assert.deepEqual(serviceCards.map(([, , price]) => price).sort(), ["1,499", "699", "899", "999"]);
});

test("author website service page uses the approved one-time starting price", () => {
  assert.match(authorWebsites, /<strong>\$899 <small>USD<\/small><\/strong>/);
  assert.match(authorWebsites, /Website design and development from \$899, paid once for the agreed scope/);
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

test("bundle comparison and savings are calculated from standalone offer prices", () => {
  const prices = Object.fromEntries(service.offers.map(offer => [offer.name, Number(offer.price)]));
  const total = prices["Author Website"] + prices["Cinematic Book Trailer"];
  const bundle = prices["Website + Trailer Bundle"];
  const savings = total - bundle;
  const usd = n => "$" + n.toLocaleString("en-US");
  const bundleCard = homepage.match(/<article class="is-featured ah-bundle">([\s\S]*?)<\/article>/)?.[1];
  assert.ok(bundleCard, "bundle pricing card is present");
  assert.ok(bundleCard.includes('<p class="ah-price ah-bundle-price">' + usd(bundle) + '</p>'));
  assert.ok(bundleCard.includes('<del>' + usd(total) + '</del> when purchased separately'));
  assert.ok(bundleCard.includes('<p class="ah-save">SAVE ' + usd(savings) + '</p>'));
  assert.equal(savings, 199, "preserve the approved standard bundle savings");
  const offer = service.offers.find(offer => offer.name === "Website + Trailer Bundle");
  assert.ok(offer.description.includes(total + " USD, a saving of " + savings + " USD"));
  // $1,499 was the previous bundle price; it may now appear only on the Cinematic Author Film.
  assert.doesNotMatch(bundleCard, /1,499/);
  const withoutFilm = homepage
    .replace(/<article id="author-film-pricing">[\s\S]*?<\/article>/, "")
    .replace(/<a class="astra-cinema-service is-author-film"[\s\S]*?<\/a>/, "");
  assert.doesNotMatch(withoutFilm, /\$1,499\b|SAVE \$399\b|\$599\b/);
});

test("cinematic author film is a standalone service from $1,499 with a quote CTA", () => {
  const card = homepage.match(/<article id="author-film-pricing">([\s\S]*?)<\/article>/)?.[1];
  assert.ok(card);
  assert.match(card, /<h3>Cinematic Author Film<\/h3>/);
  assert.match(card, /<p class="ah-price"><small>Starting at<\/small>\$1,499<\/p>/);
  assert.match(card, /Let readers discover the person behind your books\. A personalized cinematic film exploring your life, inspirations, writing journey and body of work\./);
  for (const item of [
    "In-depth author and bibliography research",
    "Original narrative development and script",
    "Narration and creative direction",
    "Cinematic presentation of your books and accomplishments",
    "Professional editing, motion graphics, music and sound design",
    "Finished film for your website, YouTube and promotional use",
    "Website integration where agreed",
  ]) assert.ok(card.includes(`<li>${item}</li>`), item);
  assert.match(card, /Film duration, catalogue coverage, asset requirements, revisions and delivery formats are confirmed in your quote\. Paid advertising, ongoing marketing and on-location filming are not included\./);
  assert.doesNotMatch(card, /custom quote|guarantee|unlimited/i);
  const cta = card.match(/<a [^>]*data-service="([^"]+)"[^>]*>REQUEST AN AUTHOR FILM QUOTE/);
  assert.ok(cta, "author film CTA");
  assert.match(cta[0], /href="#start" data-inquiry-intent="quote"/);
  assert.match(homepage, new RegExp(`<option value="${cta[1]}">Cinematic author film</option>`));
  assert.doesNotMatch(homepage, /introduction film|Custom quote/i);
  assert.ok(service.serviceType.includes("Cinematic author film production"));
  assert.ok(!service.offers.some((offer) => /film/i.test(offer.name) && /bundle/i.test(offer.name)), "no author film bundle");
});
