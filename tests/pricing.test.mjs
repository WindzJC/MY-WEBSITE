import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const homepage = await read("index.html");
const authorWebsites = await read("author-websites.html");
const bookTrailers = await read("book-trailers.html");

const graphOf = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .flatMap((match) => JSON.parse(match[1])["@graph"] ?? []);
const serviceOf = (html) => graphOf(html).find((entry) => entry["@type"] === "Service" && entry["@id"]?.endsWith("#author-services"));
const service = serviceOf(homepage);
const pricing = homepage.match(/<section class="pricing" id="pricing"[\s\S]*?<\/section>/)?.[0] ?? "";
const serviceRows = [...pricing.matchAll(/<article class="service" id="([^"]+)"[\s\S]*?<\/article>/g)];
const bundleCard = pricing.match(/<article class="bundle"[\s\S]*?<\/article>/)?.[0] ?? "";
const usd = (n) => "$" + Number(n).toLocaleString("en-US");

const PRICES = { "Author Website": 649, "Cinematic Book Trailer": 849, "Cinematic Author Film": 999, "Original Illustrated Book Cover": 449, "Website + Trailer Bundle": 1399 };

const REFINEMENTS = "Design refinements until you’re satisfied, within the agreed scope";

test("website design refinements have no round limit; other services confirm revisions in the quote", () => {
  for (const page of [homepage, authorWebsites]) assert.doesNotMatch(page, /two (?:standard )?revision rounds/i);
  const website = service.offers.find((offer) => offer.name === "Author Website");
  assert.match(website.description, /Design refinements before launch until the author is satisfied, within the agreed scope, and 30-day post-launch bug fixes are included/);
  for (const id of ["trailer-service", "cover-pricing"]) {
    assert.match(serviceRows.find(([, rowId]) => rowId === id)[0], /<li>Revision plan confirmed in your quote<\/li>/, id);
  }
  for (const [row, id] of serviceRows) if (id !== "website-pricing") assert.doesNotMatch(row, /until you’re satisfied/, id);
  const faqAnswer = graphOf(homepage).find((entry) => entry["@type"] === "FAQPage").mainEntity.find((q) => /How many revisions/.test(q.name)).acceptedAnswer.text;
  assert.match(faqAnswer, /until you’re satisfied, within the agreed scope\. Most projects take about two rounds, but that isn’t a limit\./);
});

test("all pricing pages present one price per service without a seasonal offer", () => {
  for (const page of [homepage, authorWebsites, bookTrailers]) {
    assert.doesNotMatch(page, /December|2026-12-31|promo-|regular-only|Regular price|<del\b|limited[- ]time|countdown|last chance|hurry|validThrough/i);
    assert.doesNotMatch(page, /\$299\b|\$2,199|\$499\b|Essentials/);
  }
});

test("structured offers list the current prices once, in USD and without an expiration", () => {
  assert.ok(service, "author services JSON-LD is present");
  assert.deepEqual(service.offers.map(offer => offer.name).sort(), Object.keys(PRICES).sort());
  for (const offer of service.offers) {
    assert.equal(offer.price, String(PRICES[offer.name]), offer.name);
    assert.equal(offer.priceCurrency, "USD");
    assert.equal(offer.priceValidUntil, undefined);
    assert.equal(offer.priceSpecification, undefined);
    assert.doesNotMatch(offer.description, /\$\d/, "descriptions do not duplicate prices");
  }
  assert.ok(!service.serviceType.includes("Strategic author audit"));
});

test("service rows agree with the matching offer and state the type of fee", () => {
  const names = [];
  for (const [row] of serviceRows) {
    const name = row.match(/<h3 id="[^"]+">([^<]+)<\/h3>/)[1];
    names.push(name);
    const offer = service.offers.find(item => item.name === name);
    const label = name === "Author Website" ? "One-time, from" : "From";
    const price = row.match(/<p class="service-price">([\s\S]*?)<\/p>/)[1];
    assert.equal(price, '<small>' + label + '</small><span class="amount">' + usd(offer.price) + '</span>', name);
  }
  assert.deepEqual(names, ["Author Website", "Cinematic Book Trailer", "Cinematic Author Film", "Original Illustrated Book Cover"]);
});

test("the bundle shows one saving compared with buying the same services separately", () => {
  const total = PRICES["Author Website"] + PRICES["Cinematic Book Trailer"];
  const bundle = PRICES["Website + Trailer Bundle"];
  const saving = total - bundle;
  assert.equal(saving, 99);
  assert.ok(bundleCard.includes('<p class="bundle-price">' + usd(bundle) + '</p>'));
  assert.ok(bundleCard.includes('<p class="bundle-compare"><strong>Save ' + usd(saving) + '</strong><br>' + usd(total) + ' when purchased separately.</p>'));
  assert.equal((bundleCard.match(/Save \$/g) ?? []).length, 1);
  assert.doesNotMatch(bundleCard, /\$1,299|\$400|<del\b/);
  const visible = bundleCard.split("<details")[0];
  assert.match(visible, /To stay with Astra from year two, choose <a href="#care-heading">Essential Hosting at \$249\/year or Website Care at \$64\/month<\/a>/);
  assert.match(visible, /<strong>Free standard domain registration and hosting for 12 months[.]<\/strong>/);
  assert.match(bundleCard, /<details class="bundle-details">[^]*First-year SSL, DNS management, essential technical maintenance, backups and technical support[.] Content changes quoted separately unless agreed[.]/);
  assert.match(bundleCard, /href="\/\?intent=quote&amp;service=bundle&amp;source=pricing-bundle#start" data-service="bundle" data-inquiry-intent="quote"/);
  const offer = service.offers.find((o) => o.name === "Website + Trailer Bundle");
  assert.doesNotMatch(offer.description, /(?:99|199|300|400) USD|\$(?:99|199|300|400)\b/);
  for (const name of ["Author Website", "Website + Trailer Bundle"]) {
    const description = service.offers.find(item => item.name === name).description;
    assert.match(description, /free standard domain registration and hosting for the first 12 months, plus SSL, DNS management, essential technical maintenance, backups, restoration assistance and technical support/i);
    assert.match(description, /First-year content updates are quoted separately unless agreed/);
    assert.match(description, /Only Website Care includes up to six hours of routine content updates per 12 paid months/);
    assert.match(description, /From year two, choose Essential Hosting at 249 USD per year or Website Care at 64 USD per month\./);
  }
  // Retired offers stay out of all three public pricing pages.
  for (const page of [homepage, authorWebsites, bookTrailers]) {
    assert.doesNotMatch(page, /\$749\b|\$949\b|\$1,499\b|\$1,698\b|SAVE \$399\b|\$599\b/);
  }
});

test("each service shows its benefit, price, visible limits, deliverables and a relevant inquiry action", () => {
  const expected = {
    "website-pricing": ['data-service="website" data-inquiry-intent="concept"', "Free homepage concept"],
    "trailer-service": ['data-service="trailer" data-inquiry-intent="quote"', "Request a trailer quote"],
    "author-film-pricing": ['data-service="film" data-inquiry-intent="quote"', "Request a film quote"],
    "cover-pricing": ['data-service="cover" data-inquiry-intent="quote"', "Request a cover quote"],
  };
  for (const [row, id] of serviceRows) {
    const [attrs, label] = expected[id];
    assert.match(row, /<p class="service-benefit">[^<]{40,}<\/p>/, id);
    assert.match(row.split("<details")[0], /<p class="service-terms">[^<]{30,}<\/p>/, id);
    assert.match(row, /<details class="service-details">\s*<summary>Includes<\/summary>\s*<ul>(<li>[^<]+<\/li>){5,}<\/ul>/, id);
    const [, service, intent] = attrs.match(/data-service="(\w+)" data-inquiry-intent="(\w+)"/);
    assert.ok(row.includes(`href="/?intent=${intent}&amp;service=${service}&amp;source=pricing-${service}#start" ${attrs}`), id);
    assert.ok(row.includes(`>${label} <span aria-hidden="true">→</span></a>`), id);
  }
});

test("mobile shortcuts mirror five service prices and link only to approved work", () => {
  const index = homepage.split('<nav class="price-index"')[1].split("</nav>")[0];
  const links = [...index.matchAll(/href="#([^"]+)">[^<]*<span>(\$[\d,]+)<\/span>/g)];
  assert.deepEqual(links.map(m => m[1]), [...serviceRows.map(row => row[1]), "bundle-pricing"]);
  assert.deepEqual(links.map(m => m[2]), Object.values(PRICES).map(usd));
  const samples = ["/our-work/author-websites", "/our-work/book-trailers", null, null, "#jeffery-work"];
  [...serviceRows.map(row => row[0]), bundleCard].forEach((row, i) => {
    const visible = row.split("<details")[0];
    assert.equal(visible.match(/class="sample" href="([^"]+)"/)?.[1] ?? null, samples[i]);
    if (!samples[i]) assert.doesNotMatch(row, /our-work|youtube|class="sample"/);
  });
});

test("website pricing keeps its material terms visible, not only inside details", () => {
  const website = serviceRows.find(([, id]) => id === "website-pricing")[0];
  const terms = website.match(/<p class="service-terms">([^<]+)<\/p>/)[1];
  assert.equal(terms, "Free standard domain registration and hosting for your first 12 months.");
  const visible = website.split("<details")[0];
  assert.match(visible, /<small>One-time, from<\/small>/);
  assert.match(visible, /Every new paid Astra-managed website includes essential technical maintenance, SSL, DNS management, backups and technical support/);
  const careSummary = pricing.match(/<div class="website-care"[^>]*>([\s\S]*?)<details/)[1];
  assert.match(careSummary, /Essential Hosting <span>\$249\/year<\/span>/);
  assert.match(careSummary, /Website Care <span>\$64\/month<\/span>/);
  assert.match(pricing, /<\/details>\s*<a href="\/author-websites#website-care">Compare plans/);
  const order = ["website-pricing", "trailer-service", "author-film-pricing", "cover-pricing", "bundle-pricing", "care-heading"].map(id => pricing.indexOf('id="' + id + '"'));
  assert.ok(order.every((pos, i) => pos >= 0 && (!i || pos > order[i - 1])));
  assert.match(pricing, /href="#care-heading">Year two with Astra [^<]*\$249\/year or Website Care \$64\/month/);
  assert.ok(website.includes(`<li>${REFINEMENTS}</li>`));
  assert.match(website, /30 days of post-launch technical bug fixes/);
  assert.match(website, /Ownership and handoff follow the agreed terms/);
  assert.match(website, /additional functionality and later updates are quoted first/);
  assert.match(website, /href="\/author-websites"/);
  assert.match(pricing, /Larger projects and additional services are quoted separately\./);
  assert.match(pricing, /We edit licensed or author-approved footage\. No live-action filming\./);
});

test("standalone pages use the same starting prices and USD labels as the homepage", () => {
  for (const [page, label, name] of [
    [authorWebsites, "ONE-TIME WEBSITE FEE · FROM", "Author Website"],
    [bookTrailers, "STARTING AT", "Cinematic Book Trailer"],
  ]) {
    assert.ok(page.includes('<span>' + label + '</span><strong>' + usd(PRICES[name]) + ' <small>USD</small></strong>'));
  }
  assert.match(authorWebsites, /one-time fee for the agreed scope/);
});

test("author website service page keeps its terms", () => {
  const panel = authorWebsites.match(/<div class="as-price-panel">([\s\S]*?)<details/)[1];
  assert.match(panel, /Free standard domain registration and hosting for your first 12 months/);
  assert.match(panel, /Every new paid Astra-managed website includes SSL and DNS management. Essential technical maintenance includes backups/);
  assert.match(panel, /From year two, choose Essential Hosting at \$249\/year or Website Care at \$64\/month\. <a href="#website-care">Compare plans/);
  assert.match(authorWebsites, /id="website-care" role="region" aria-labelledby="care-heading"/);
  assert.match(authorWebsites, /Your quote confirms the hosting arrangement/);
  assert.ok(authorWebsites.includes(`<li>${REFINEMENTS}</li>`));
  assert.match(authorWebsites, /30 days of post-launch bug fixes/);
  assert.match(authorWebsites, /Additional functionality and future updates are quoted and approved/);
});

test("author website page CTAs request the complimentary homepage concept", () => {
  const ctas = [...authorWebsites.matchAll(/<a class="as-button primary" href="([^"]+)">([^<]+)/g)];
  assert.equal(ctas.length, 3);
  for (const [, href, label] of ctas) {
    assert.equal(href, "/?intent=concept&amp;service=website&amp;source=website-concept#start");
    assert.match(label, /^Request my free homepage concept/);
  }
  assert.doesNotMatch(authorWebsites, /GET MY FREE REVIEW/);
  assert.match(authorWebsites, /See a bespoke homepage direction inspired by your books, with no obligation to proceed\./);
  assert.match(authorWebsites, /confirm it’s a fit before creating the concept/);
});

test("public pages have no date-driven price changes in browser scripts or shared styles", async () => {
  for (const file of ["script.js", "astra-chrome.css", "astra-home.css", "astra-unified.css"]) {
    assert.doesNotMatch(await read(file), /astraPromo|promo-(?:ended|only|note|tag)|regular-only|del\.was/, file);
  }
});

test("the production build does not transform prices by date", async () => {
  assert.doesNotMatch(await read("vite.config.js"), /ASTRA_BUILD_DATE|promoPricing|loadPromo|promo-pricing/);
});

test("cinematic author film has a single price, its own scope and a quote CTA", () => {
  const card = serviceRows.find(([, id]) => id === "author-film-pricing")?.[0];
  assert.ok(card);
  assert.match(card, /<h3 id="svc-film">Cinematic Author Film<\/h3>/);
  assert.ok(card.includes('<span class="amount">' + usd(PRICES["Cinematic Author Film"]) + '</span>'));
  assert.match(card, /Introduce readers to the author behind the books/);
  for (const item of [
    "In-depth author and bibliography research",
    "Original narrative development and script",
    "Narration and creative direction",
    "Cinematic presentation of your books and accomplishments",
    "Professional editing, motion graphics, music and sound design",
    "Finished film for your website, YouTube and promotional use",
    "Website integration where agreed",
  ]) assert.ok(card.includes(`<li>${item}</li>`), item);
  assert.match(card, /Film duration, catalogue coverage, asset requirements, revisions and delivery formats are confirmed in your quote\./);
  assert.match(card, /Excludes paid advertising, ongoing marketing and on-location filming\./);
  assert.doesNotMatch(card, /custom quote|guarantee|unlimited/i);
  assert.match(homepage, /<option value="film">Cinematic Author Film<\/option>/);
  assert.doesNotMatch(homepage, /introduction film|Custom quote/i);
  assert.ok(service.serviceType.includes("Cinematic author film production"));
  assert.ok(!service.offers.some((offer) => /film/i.test(offer.name) && /bundle/i.test(offer.name)), "no author film bundle");
});

test("first-year coverage and the two renewal plans stay separate from the development fee", async () => {
  const choice = "From year two, choose Essential Hosting at $249/year or Website Care at $64/month.";
  const stale = /\$(?:100|299)\b|Managed domain and hosting \u00b7|Care is required|required managed care|care (?:is )?mandatory|only if you choose Website Care|Website Care is optional at|maintenance beyond the 30-day defect support/i;
  for (const page of [homepage, authorWebsites]) {
    const html = page;
    const firstYear = html.split('id="website-pricing"')[1].split('<div class="website-care"')[0];
    const care = html.match(/<div class="website-care"[^>]*>([\s\S]*?)<\/div>\s*(?:<p class="fine">|<\/section>)/)[1];
    const visible = care.split("<details")[0];
    assert.doesNotMatch(html, stale);
    assert.ok(html.includes(choice));
    for (const term of [
      "Free standard domain registration and hosting for your first 12 months",
      "Every new paid Astra-managed website", "No extra standard setup or hosting charges in year one",
    ]) assert.ok(firstYear.split("<details")[0].includes(term), term);
    assert.doesNotMatch(firstYear, /six hours/);
    for (const term of [
      "Essential technical maintenance includes backups, restoration assistance and support for hosting or configuration issues",
      "technical setup, launch assistance and 30 days of post-launch technical bug fixes",
      "review later bug reports and confirm any cost before work begins",
      "We quote first-year content updates separately unless your agreement includes them",
    ]) assert.ok((firstYear + care).includes(term), term);
    const plans = [...visible.matchAll(/<dt>(.*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)];
    assert.deepEqual(plans.map(m => m[1]), page === homepage ? [
      "Essential Hosting <span>$249/year</span>", "Website Care <span>$64/month</span>",
    ] : [
      "Essential Hosting <span>$249 <small>USD/year</small></span>",
      "Website Care <span>$64 <small>USD/month</small></span>",
    ]);
    assert.match(plans[0][2], /occasional/i);
    assert.match(plans[0][2], /quote content updates separately/);
    assert.doesNotMatch(plans[0][2], /six hours/);
    const basePlan = page === homepage ? care.split("With either plan,")[1].split("</p>")[0] : plans[0][2];
    for (const term of [
      "standard domain renewal", "hosting", "SSL and DNS management", "technical maintenance",
      "backups and restoration assistance", "technical support",
    ]) assert.ok(basePlan.toLowerCase().includes(term.toLowerCase()), term);
    assert.match(plans[1][2], /Everything in Essential Hosting/);
    assert.match(plans[1][2], /up to six hours of routine content updates (?:in total )?per 12 paid months/i);
    if (page === authorWebsites) {
      for (const term of ["New books in existing layouts", "Biography, photograph and purchase link updates", "Announcements and upcoming events"]) {
        assert.ok(plans[1][2].includes(term), term);
      }
    } else {
      assert.match(care, /add a book to your existing layout/);
      assert.match(html, /<p class="bundle-hosting"><strong>Free standard domain registration and hosting for 12 months/);
    }
    for (const term of [
      "What happens after your first year?", "contact you before your first year ends", "choose one plan",
      ...(page === homepage ? ["choose one plan", "Both plans include hosting, standard domain renewal and technical maintenance"] :
        ["You only pay for one plan", "Website Care includes hosting, standard domain renewal and technical maintenance"]),
      "no separate annual hosting fee",
    ]) assert.ok(visible.includes(term), term);
    for (const term of [
      "billing starts on the agreed renewal date", "as needed throughout the year",
      "Technical maintenance doesn’t use your editing hours", "confirm the scope and estimated hours",
      "advance quote and your approval", "We hand over your website files and domain",
      "one standard move to your provider at no charge", "You then pay that provider for hosting and domain renewal",
      "website remains yours", "transfer it to another provider",
      "No automatic overage charges or payment collection", "Existing quotes and agreements are honored",
    ]) assert.ok(care.includes(term), term);
  }
  const script = await read("script.js");
  const terms = homepage.match(/<div class="inquiry-terms"[\s\S]+?<\/div>/)[0];
  assert.ok(terms.includes("Year two with Astra — choose Essential Hosting at $249/year or Website Care at $64/month."));
  assert.match(terms, /30 days of post-launch bug fixes\. We quote first-year content updates separately/);
  assert.doesNotMatch(script, stale);
  const questions = graphOf(homepage).find(entry => entry["@type"] === "FAQPage").mainEntity;
  const ownership = questions.find(q => q.name.startsWith("Who owns"));
  const updates = questions.find(q => q.name.startsWith("Can Astra update"));
  assert.ok(ownership.acceptedAnswer.text.includes(choice));
  assert.match(ownership.acceptedAnswer.text, /new paid Astra-managed website, alone or with a trailer, standard domain registration and hosting are free for the first 12 months/);
  assert.match(ownership.acceptedAnswer.text, /You pay for one plan only/);
  assert.match(updates.acceptedAnswer.text, /first year and on Essential Hosting, we quote content updates separately/);
  assert.match(updates.acceptedAnswer.text, /six hours of routine content updates per 12 paid months/);
  for (const q of [ownership, updates]) {
    assert.ok(homepage.includes("<summary>" + q.name + "</summary><p>" + q.acceptedAnswer.text + "</p>"));
  }
});

test("the support question precedes the optional comparison with no new form controls", async () => {
  const summary = homepage.match(/<details class="care-summary" id="care-summary" hidden>([\s\S]+?)<\/details>/)[1];
  assert.match(homepage, /id="short_blurb"[\s\S]*id="care-summary"[\s\S]*type="submit"/);
  assert.match(summary, /<summary>Compare hosting and care plans<\/summary>/);
  assert.match(summary, /Free standard domain registration and hosting for 12 months with a new paid Astra-managed website or bundle/);
  assert.match(summary, /From year two, choose one plan/);
  assert.match(summary, /six hours of routine content updates per 12 paid months with no extra annual hosting fee/);
  assert.match(summary, /Essential Hosting<\/dt><dd>\$249\/year<\/dd>/);
  assert.match(summary, /Website Care<\/dt><dd>\$64\/month<\/dd>/);
  assert.match(summary, /href="\/author-websites#website-care" target="_blank" rel="noopener noreferrer">Full plan and transfer terms/);
  assert.match(summary, /opens in a new tab/);
  assert.doesNotMatch(summary, /<(input|select|textarea|button)\b/);
  const script = await read("script.js");
  assert.match(script, /const support = mode === "support";[\s\S]*getElementById\("care-summary"\).hidden = !support;/);
  assert.match(script, /getElementById\("inquiry-terms"\).hidden = key !== "website" && key !== "bundle";/);
});

test("Pages serves pricing as static HTML and keeps the inquiry API enabled", async () => {
  const routes = JSON.parse(await read("public/_routes.json"));
  assert.deepEqual(routes, { version: 1, include: ["/api/*"], exclude: [] });
  for (const file of ["public/promo-pricing.js", "pricing-response.js", "functions/index.js", "functions/author-websites.js", "functions/book-trailers.js"]) {
    await assert.rejects(read(file), { code: "ENOENT" }, file);
  }
  assert.match(await read("functions/api/inquiry.js"), /onRequest/);
});

test("404 is a noindex recovery page and the sitemap makes no build-date claims", async () => {
  const missing = await read("public/404.html");
  assert.match(missing, /noindex, follow/);
  for (const route of ["/", "/our-work"]) assert.ok(missing.includes('href="' + route + '"'));
  assert.doesNotMatch(await read("public/sitemap.xml"), /lastmod|404|thank-you/);
});

test("website and bundle detours reuse live comparison prices and resume the original inquiry", async () => {
  const script = await read("script.js");
  const terms = homepage.match(/<div class="inquiry-terms"[\s\S]+?<\/div>/)[0];
  assert.match(terms, /id="inquiry-price" href="#website-pricing"[\s\S]*?Year two with Astra/);
  assert.doesNotMatch(terms.split("Year two")[0], /\$\d/);
  assert.match(script, /review your request and email you.*Eligible authors.*one free, personalized homepage preview\. No obligation/);
  const update = script.slice(script.indexOf("function updatePriceReturn"), script.indexOf("function renderInquiry"));
  const render = script.slice(script.indexOf("function renderInquiry"), script.indexOf("function validateFields"));
  assert.match(render, /price-index a\[href=.*target.*\] > span/);
  assert.match(render, /priceLink\.replaceChildren\([\s\S]*?price\.cloneNode\(true\)/);
  assert.doesNotMatch(render, /\$\d/);
  for (const key of ["website", "bundle"]) {
    const id = key + "-pricing";
    const card = pricing.split('id="' + id + '"')[1].split("</article>")[0];
    assert.match(card, /<a class="inquiry-return" href="#start" hidden>Return to my inquiry/);
    for (const [value, hash, expected] of [[key, "#" + id, true], [key, "#start", false], ["", "#" + id, false], ["care", "#" + id, false]]) {
      const cta = { hidden: false };
      const link = { hidden: true, closest: () => ({ id, querySelector: () => cta }) };
      vm.runInNewContext(update + "\nupdatePriceReturn()", {
        document: { querySelectorAll: () => [link] }, service: { value }, location: { hash },
      });
      assert.equal(link.hidden, !expected);
      assert.equal(cta.hidden, expected);
    }
  }
});

test("service pricing links stay visible and portfolio labels distinguish work from concepts", async () => {
  const gallery = await read("our-work/author-websites.html");
  for (const [page, title] of [
    [authorWebsites, "Custom Author Website Design &amp; Pricing"],
    [gallery, "Author Website Examples | Client Site &amp; Concepts"],
  ]) {
    assert.ok(page.includes("<title>" + title + " | Astra Productions</title>"));
    assert.ok(page.includes('property="og:title" content="' + title + ' | Astra Productions"'));
    const desc = page.match(/name="description" content="([^"]+)"/)[1];
    assert.ok(page.includes('property="og:description" content="' + desc + '"'));
    assert.doesNotMatch(desc, /\$\d|December/);
    assert.equal(page.match(/>View concept ↗/g).length, page === gallery ? 5 : 3);
    assert.doesNotMatch(page, /pages\.dev\/"[^>]*>View website/);
  }
  assert.equal(gallery.match(/>View website ↗/g).length, 1);
  assert.match(authorWebsites, /Jeffery Sealing · Commissioned website/);
  const visible = pricing.replace(/<details\b[\s\S]*?<\/details>/g, "");
  for (const path of ["author-websites", "book-trailers"]) {
    assert.ok(visible.includes('href="/' + path + '"'));
    assert.ok(visible.includes('href="/our-work/' + path + '"'));
  }
});

test("renewal comparisons link to support for both plans without implying a renewal", async () => {
  const { INQUIRY_SOURCES } = await import("../inquiry-services.js");
  for (const [page, source] of [[homepage, "home-care"], [authorWebsites, "website-care"]]) {
    const care = page.split('<div class="website-care"')[1].split("</section>")[0];
    assert.ok(care.replace(/<details\b[\s\S]*?<\/details>/g, "").includes("intent=support&amp;service=care&amp;source=" + source + "#start"));
    assert.match(INQUIRY_SOURCES[source], /Hosting & Website Care/);
  }
  assert.notEqual(INQUIRY_SOURCES["home-care"], INQUIRY_SOURCES["website-care"]);
  assert.match(await read("script.js"), /doesn’t renew your plan.*passwords and payment details/);
});

test("the trailer introduction explains scope before a quote and Jeffery’s work links to the bundle", async () => {
  const opening = bookTrailers.split('class="screen-opening"')[1].split("</section>")[0];
  assert.match(opening, /Typically 30–60 seconds, edited from licensed or client-approved material\. No live-action filming\.[\s\S]*?intent=quote&amp;service=trailer/);
  assert.match(opening, /href="#trailer-pricing">Trailer pricing/);
  for (const page of [bookTrailers, authorWebsites, await read("discover-books.html")]) {
    assert.match(page, /href="\/#jeffery-work"/);
  }
  assert.match(homepage.split('id="jeffery-work"')[1].split("</article>")[0], /href="#bundle-pricing">Website \+ trailer pricing/);
});
