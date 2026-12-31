import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { trailerIdFrom } from "../trailer-lightbox.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const homepage = await read("index.html");
const homepageScript = await read("script.js");

const section = (id) => homepage.match(new RegExp(`<section[^>]*id="${id}"[\\s\\S]*?<\\/section>`))?.[0] ?? "";
const PAGES = ["index.html", "author-websites.html", "book-trailers.html", "our-work.html", "our-work/author-websites.html", "our-work/book-trailers.html", "discover-books.html", "privacy/index.html", "projects/hide-and-seek.html", "projects/queen-of-intelligence.html", "thank-you.html"];

test("the homepage has seven sections, each answering one author question, in order", () => {
  const main = homepage.match(/<main id="main">([\s\S]*?)<\/main>/)[1];
  const ids = [...main.matchAll(/<section class="[^"]+" id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["overview", "work", "pricing", "process", "authors", "about", "start"]);
  const headings = [...main.matchAll(/<h2 id="[^"]+">([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(headings, [
    "Selected work",
    "Services &amp; pricing",
    "How it works",
    "Meet our authors",
    "About Astra",
    "How can we help you?",
  ]);
  assert.equal((homepage.match(/<h1[ >]/g) ?? []).length, 1);
});

test("the hero leads with value and offers one primary action", () => {
  const hero = section("overview");
  assert.match(hero, /Independent studio for authors/);
  assert.match(hero, /Let readers into <span>your world[.]<\/span>/);
  assert.match(hero, /custom author websites, cinematic book trailers, author films and illustrated covers/);
  assert.match(hero, /class="deck"/);
  assert.ok(hero.indexOf('class="deck"') < hero.indexOf('class="cta"'), "the benefit sentence precedes the action");
  assert.equal((hero.match(/class="cta"/g) ?? []).length, 1, "one primary call to action");
  assert.match(hero, /<a class="cta" href="\/\?intent=concept&amp;service=website&amp;source=home-concept#start" data-service="website" data-inquiry-intent="concept" data-inquiry-source="home-concept"[^>]*>Request a Free Homepage Concept/);
  assert.match(hero, /No charge[.] No obligation[.]/);
  assert.match(hero, /Eligible authors see a personalized homepage draft before deciding/);
  assert.doesNotMatch(hero, /<iframe|autoplay|data-reel-controls|data-frame-step/);
});

test("website examples pair visible genres with authors, project status and direct destinations", () => {
  const hero = section("overview");
  const projects = [...hero.matchAll(/<a class="project [^"]+" id="([^"]+)" href="([^"]+)"[^>]*>[\s\S]*?<\/a>/g)];
  assert.deepEqual(projects.map(m => m[1]), ["maiden", "sealing", "graham"]);
  assert.deepEqual(projects.map(m => m[2]), [
    "https://robert-maiden-website.pages.dev/", "https://www.jefferysealing.com/", "https://david-graham-website.pages.dev/",
  ]);
  const genres = { maiden: "Dark fantasy", sealing: "Mysteries", graham: "Children’s" };
  assert.match(hero, /role="group" aria-label="Explore author websites by genre"/);
  for (const [entry, id] of projects) {
    assert.equal(entry.includes(" hidden>"), id !== "maiden");
    assert.match(entry, /<img [^>]+alt="[^"]+"/);
    assert.match(entry, /<img [^>]+alt="[^"]+"/, "each website needs a useful fallback");
    assert.equal(entry.match(/<img /g).length, 1);
    assert.ok(entry.includes(id === "sealing" ? "Commissioned website" : "Homepage concept"));
    const button = hero.split("<button ").find(s => s.startsWith('type="button" aria-controls="' + id + '"'));
    assert.ok(button?.includes('aria-pressed="' + (id === "maiden") + '"'));
    const author = entry.match(/<strong>([^<]+)<\/strong>/)[1];
    assert.ok(button.includes('aria-label="' + genres[id] + " — " + author + '"'));
    assert.ok(button.includes(">" + genres[id] + "</button>"));
  }
  assert.equal(hero.match(/fetchpriority="high"/g)?.length, 1);
  assert.match(projects[0][0], /robert-maiden-author-website.webp[^>]*fetchpriority="high"/);
  assert.match(hero, /<noscript>.*jefferysealing.*david-graham/);
  assert.doesNotMatch(homepage, /rel="preload" as="image" href="\/cinema\/hero/);
});

test("the former opening teaser keeps its still and credit without loading the player", () => {
  const teaser = section("work").match(/<a class="film" href="([^"]*96weNjdV0A4)"[\s\S]*?<\/a>/);
  assert.ok(teaser);
  assert.equal(trailerIdFrom(teaser[1]), "96weNjdV0A4");
  assert.match(teaser[0], /The Girl with the Black Hair/);
  assert.match(teaser[0], /Frank Roberts/);
  assert.match(teaser[0], /girl-wide.webp"[^>]*width="1280" height="536" loading="lazy"/);
  assert.doesNotMatch(teaser[0], /<iframe|autoplay/);
});

test("Our Work shows commissioned work, labelled concepts and published trailers with one direct link per gallery", () => {
  const work = section("work");
  assert.equal((work.match(/Commissioned author website/g) ?? []).length, 1);
  assert.match(work, /href="https:\/\/www\.jefferysealing\.com\/"/);
  assert.match(work, /25 books\. Two author names\. One clear home/);
  const concepts = [...section("overview").matchAll(/<strong>([^<]+)<\/strong> Homepage concept/g)].map(m => m[1]);
  assert.deepEqual(concepts, ["Robert S. Maiden", "David Graham"]);
  assert.doesNotMatch(work, /Homepage concept/);
  const trailers = [...work.matchAll(/<a class="film" href="([^"]+)"[^>]*aria-label="Watch [^"]+"/g)].map((m) => trailerIdFrom(m[1]));
  assert.deepEqual(trailers, ["96weNjdV0A4", "luX6gA05Si4", "fNwTSZKmpis", "YJNUH5L8cFc"], "the teaser and three films");
  const rows = [...work.matchAll(/<a class="film" [^>]*aria-label="Watch ([^"]+)" aria-describedby="([^"]+)">([\s\S]*?)<\/a>/g)];
  assert.equal(rows.length, trailers.length);
  for (const [, title, credit, row] of rows) {
    assert.ok(row.includes('<img ') && row.includes('<h4>' + title + '</h4>'), title);
    assert.ok(row.includes('<p id="' + credit + '">'), "the linked title retains its credit");
  }
  assert.equal((section("overview").match(/<a class="project /g) ?? []).length, 3, "three websites");
  assert.deepEqual([...work.matchAll(/href="(\/our-work[^"]*)"/g)].map(m => m[1]), [
    "/our-work/author-websites", "/our-work/book-trailers",
  ]);
  assert.match(work, /id="jeffery-work"[\s\S]*class="feature-film"[\s\S]*class="feature-quote"/);
  assert.doesNotMatch(homepage, /See what your author website could become|CLIENT WEBSITE/);
  assert.doesNotMatch(work, /tony-abruzzo|One Sky|gilbride|ongkeko/i);
});

test("the opening uses real author assets and only the supporting films are collapsed", async () => {
  const work = section("work");
  assert.match(section("overview"), /class="project-index"[\s\S]*?class="folio-stage"/);
  assert.match(work, /class="site-study" href="https:\/\/www\.jefferysealing\.com\/"[^>]*>\s*<span class="case-crop"><img src="\/case-studies\/jeffery-sealing-detail\.webp"/);
  const detail = await readFile(new URL("../public/case-studies/jeffery-sealing-detail.webp", import.meta.url));
  assert.equal(detail.toString("ascii", 8, 12), "WEBP");
  for (const image of ["jeffery-sealing-author-website", "robert-maiden-author-website", "david-graham-author-website"]) {
    assert.ok(section("overview").includes('/case-studies/' + image + '.webp'));
    const asset = await readFile(new URL('../public/case-studies/' + image + '.webp', import.meta.url));
    assert.equal(asset.toString("ascii", 8, 12), "WEBP");
  }
  const extraWork = work.match(/<details class="more-work">([\s\S]*?)<\/details>/)?.[1] ?? "";
  assert.match(extraWork, /<summary>Watch four more trailers and teasers<\/summary>/);
  assert.equal(extraWork.match(/class="film"/g)?.length, 4);
  assert.doesNotMatch(extraWork, /maiden|graham|jefferysealing/i);
  assert.match(work.split("<details")[0], /href="\/our-work\/book-trailers"/);
  assert.match(work.split("<details")[0], /www\.jefferysealing\.com/);
  assert.match(work, /id="programme-title" class="visually-hidden">Cinematic book trailers/);
});

test("Jeffery Sealing’s website and trailer lead together with his own words, shown once", () => {
  const work = section("work");
  const feature = work.match(/<article class="commission"[\s\S]*?<\/blockquote>\s*<figcaption>[\s\S]*?<\/figure>\s*<\/article>/)?.[0] ?? "";
  assert.match(feature, /class="case-heading"[\s\S]*?www\.jefferysealing\.com[\s\S]*?<article class="feature"/);
  assert.ok(work.indexOf('class="feature"') < work.indexOf('class="films"'), "the feature precedes the smaller row");
  assert.equal(trailerIdFrom(feature.match(/<a class="feature-film" href="([^"]+)"/)[1]), "gLTgp94h170", "opens in the on-page player");
  assert.match(feature, /<h4 id="feature-title">The Case of the Stopped Clock &amp; The Case of the Missing Coffee Pot<\/h4><p>Book trailer for Jeffery Sealing<\/p>/);
  assert.match(feature, /src="\/trailer-thumbnails\/gLTgp94h170\.jpg"/);
  assert.doesNotMatch(feature, /<iframe|<video|autoplay|★/);
  // Exact words from his December 3, 2026 email; use confirmed by JC on December 26, 2026.
  const quote = "“Thank you for all of the hard work you have done … someone watched the trailer on YouTube … and decided that The Case of the Missing Coffee Pot would be featured in their Canadian bookstore.”";
  assert.equal(feature.split(quote).length, 2);
  assert.equal(homepage.split("Canadian bookstore").length, 2, "shown once");
  assert.match(feature.replace(/<\/?strong>/g, ""), /<figcaption>Jeffery Sealing, author of the Daniel Marcos legal mysteries<\/figcaption>/);
});

test("trailer portfolios lead with Jeffery, state their real count, and his links use his own domain", async () => {
  const directory = await read("our-work.html");
  {
    const page = "our-work/book-trailers.html";
    const html = await read(page);
    const ids = [...html.matchAll(/<a class="as-video-thumb" href="([^"]+)"/g)].map((m) => trailerIdFrom(m[1]));
    assert.ok(directory.includes(ids.length + " published trailers and teasers"));
    assert.equal(ids[0], "gLTgp94h170", page);
    const counts = [...html.matchAll(/(\d+) published (?:Astra Productions |cinematic |book )*trailers/g)].map((m) => Number(m[1]));
    assert.ok(counts.length > 0, page);
    for (const count of counts) assert.equal(count, ids.length, page);
  }
  for (const page of PAGES) assert.doesNotMatch(await read(page), /jeffery-sealing-website\.pages\.dev/, page);
});

test("the static opening links all projects without script or scroll-driven transitions", async () => {
  const hero = section("overview");
  const fallback = hero.match(/<noscript>([^]*?)<\/noscript>/)[1];
  assert.match(hero, /class="project rose" id="maiden" href="https:\/\/robert-maiden-website.pages.dev\/"[^>]*noreferrer">/);
  assert.match(fallback, /www\.jefferysealing\.com[^]*commissioned website/);
  assert.match(fallback, /david-graham-website\.pages\.dev[^]*homepage concept/);
  const css = await read("astra-home.css");
  for (const look of ["rose", "mystery", "illustration"]) assert.ok(css.includes("." + look + " .art{"));
  assert.match(css, /prefers-reduced-motion:no-preference\)\{\s*\.project\.revealed/);
  assert.match(homepageScript, /addEventListener\("hashchange", followProjectLink\)/);
  assert.doesNotMatch(homepageScript, /data-world|is-live|\.worlds\b/);
  assert.doesNotMatch(css, /scroll-snap-type|position:sticky/);
  assert.match(css, /prefers-reduced-motion/);
});

test("the website shortcut and bundle lead directly to costs, before the detailed terms", () => {
  assert.ok(homepage.includes('class="quick-pricing" href="#pricing">Pricing'));
  const pricing = section("pricing");
  assert.equal(pricing.split('id="website-pricing"').length, 2);
  const bundle = pricing.match(/<article class="bundle"[\s\S]*?<\/article>/)?.[0] ?? "";
  assert.match(bundle, /id="bundle-title">[^]*?<\/h3>\s*<\/div>\s*<div class="bundle-offer">\s*<p class="bundle-price">/);
  assert.match(bundle, /class="bundle-compare"[^]*?class="bundle-hosting"[^]*?class="bundle-cta"/);
});

test("initial pageshow respects a menu opened during loading, restored pages close it", async () => {
  const handlers = {};
  let focused = false;
  const addEventListener = (key, fn) => (handlers[key] ??= []).push(fn);
  const fire = (key, event) => handlers[key].forEach(fn => fn(event));
  const toggle = { focus: () => { focused = true; } };
  const menu = {
    addEventListener, contains: target => target === toggle,
    querySelector: selector => selector === "summary" ? toggle : null,
  };
  runInNewContext(await read("site-menu.js"), {
    document: { addEventListener, querySelector: selector => selector === "details.site-menu" ? menu : null },
    window: { addEventListener },
  });
  menu.open = true;
  fire("pageshow", { persisted: false });
  fire("focusin", { target: toggle });
  assert.equal(menu.open, true);
  fire("keydown", { key: "Escape" });
  assert.equal(menu.open, false);
  assert.equal(focused, true);
  for (const [name, event] of [
    ["pageshow", { persisted: true }],
    ["pointerdown", { target: {} }],
    ["focusin", { target: {} }],
    ["click", { target: { closest: selector => selector === "a" } }],
  ]) {
    menu.open = true;
    fire(name, event);
    assert.equal(menu.open, false, name);
  }
});

test("the sticky offset follows header wrapping when text is enlarged", async () => {
  const header = { offsetHeight: 65 };
  const root = { style: { setProperty(key, value) { this[key] = value; } } };
  let resized;
  class ResizeObserver {
    constructor(fn) { resized = fn; }
    observe(target) { assert.equal(target, header); }
  }
  runInNewContext(await read("site-menu.js"), {
    document: { documentElement: root, addEventListener() {}, querySelector: s => s === ".site-header" ? header : null },
    window: { ResizeObserver }, ResizeObserver,
  });
  assert.equal(root.style["--stickyH"], "65px");
  header.offsetHeight = 117;
  resized();
  assert.equal(root.style["--stickyH"], "117px");
  assert.match(await read("astra-chrome.css"), /scroll-padding-top:max\(0px,calc\(var\(--stickyH,84px\) - 84px\)\)/);
});

test("the retired review, fictional example and obsolete standalone modules stay removed", () => {
  assert.doesNotMatch(homepage, /free (3-point |three-point )?review|3-point|three-point|Lantern Keeper|made-up novel/i);
  assert.doesNotMatch(homepage, /id="reader-journey"|id="spotlight"|value="review"/);
});

test("website education moves to Author Websites and the spotlight to Discover Books", async () => {
  const websites = await read("author-websites.html");
  const path = websites.match(/<div class="as-reader-path">[\s\S]*?<\/div>/)?.[0] ?? "";
  for (const step of ["Discovery", "Interest", "A clear destination"]) assert.match(path, new RegExp(`<b>${step}</b>`));
  assert.match(path, /does not create an audience by itself/);
  const books = await read("discover-books.html");
  assert.match(books, /<section class="as-end-cta" id="author-spotlight">/);
  assert.match(books, /always with the author’s approval/);
  assert.match(books, /does not promise reach or sales/);
  assert.match(await read("book-trailers.html"), /href="\/discover-books#author-spotlight"/);
  assert.match(section("authors"), /class="spotlight-teaser"[\s\S]*?href="\/discover-books"/);
  for (const [id, url] of [["jeffery-sealing", "https://www.jefferysealing.com/"], ["frosty-wooldridge", "https://liveaspectacularlife.com/"]]) {
    const feature = books.split(`<section id="${id}"`)[1]?.split("</section>")[0];
    assert.ok(books.includes(`href="#${id}"`), id);
    assert.ok(section("authors").includes(`class="spotlight-teaser-author" href="/discover-books#${id}"`), id);
    assert.ok(feature?.includes(`href="${url}"`), id);
  }
});

test("three steps distinguish a concept from paid work and keep the guidance route", () => {
  const process = section("process");
  const steps = [...process.matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]);
  assert.deepEqual(steps, ["Tell us about your book", "Review our proposal", "Approve the scope"]);
  assert.deepEqual([...process.matchAll(/class="step-num" aria-hidden="true">(\d)</g)].map((m) => m[1]), ["1", "2", "3"]);
  assert.match(section("pricing"), /technical setup, launch assistance and 30 days/);
  assert.match(process, /Eligible authors can see a free homepage concept first/);
  assert.match(section("about"), /one bespoke first-draft homepage direction[^]*?not a complete free website/);
  assert.match(process, /Paid work starts with your approval\./);
  assert.match(process, /href="\/\?intent=general&amp;service=guidance&amp;source=home-guidance#start" data-service="guidance" data-inquiry-source="home-guidance"/);
});

test("About describes direct collaboration and public pages omit founder attribution", async () => {
  const about = section("about");
  for (const page of PAGES) assert.doesNotMatch(await read(page), /Windelle|founded by|founder/i, page);
  assert.match(about, /independent creative studio for authors\. You work directly with us/);
  assert.match(about, /no one can honestly guarantee sales or traffic/);
  assert.doesNotMatch(about, /youtube\.com/);
  assert.match(homepage.split("<footer")[1], /youtube\.com\/@astraproduction/);
  assert.doesNotMatch(about, /testimonial|★|\d+\+ (clients|authors|projects)|award/i);
});

test("FAQ keeps every material disclosure in seven questions, matching its structured data", () => {
  const faq = section("about").split('id="faq"')[1];
  const questions = [...faq.matchAll(/<summary>([^<]+)<\/summary>/g)].map((m) => m[1].replaceAll("’", "'"));
  assert.equal(questions.length, 7);
  const schema = [...homepage.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .flatMap((m) => JSON.parse(m[1])["@graph"] ?? []).find((e) => e["@type"] === "FAQPage");
  assert.deepEqual(schema.mainEntity.map((q) => q.name), questions);
  const answers = [...faq.matchAll(/<\/summary><p>([^<]+)<\/p>/g)].map(m => m[1].replaceAll("’", "'"));
  assert.deepEqual(schema.mainEntity.map(q => q.acceptedAnswer.text.replaceAll("’", "'")), answers);
  for (const text of [
    /not a complete free website/, /no payment or obligation to view the draft/, /existing quotes are honored/,
    /Your website remains yours/, /transfer it to another provider/, /Essential Hosting at \$249\/year or Website Care at \$64\/month/,
    /no automatic payment collection/, /We refine your website design with you before launch until you’re satisfied, within the agreed scope\. Most projects take about two rounds, but that isn’t a limit\./,
    /30 days of post-launch bug fixes/, /Revision plans for trailers, films and covers are confirmed in your quote/,
    /quoted and approved first/, /no one can honestly guarantee sales or traffic/, /traffic and book sales depend on many factors/,
    /without on-location filming/,
  ]) assert.match(faq, text);
  assert.doesNotMatch(faq, /every request|limited spots|only \d+ (spots|concepts)/i);
});

test("the contact form keeps the inquiry contract with a service-first choice", () => {
  const form = section("start");
  for (const name of ["bot_field", "inquiry_type", "user_name", "user_email", "author_website", "book_link", "service", "message", "deadline", "genre"]) {
    assert.match(form, new RegExp(`name="${name}"`));
  }
  const services = [...form.matchAll(/<option value="([^"]*)">/g)].map((m) => m[1]);
  assert.deepEqual(services, ["", "website", "trailer", "film", "cover", "bundle", "care", "guidance"]);
  assert.match(form, /<option value="guidance">Not sure yet<\/option>/);
  const choices = [...form.matchAll(/name="inquiry_type" value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(choices, ["concept", "quote"]);
  assert.match(form, /<div class="hp" aria-hidden="true">/);
  assert.match(form, /<button class="submit" type="submit" disabled>/, "submit enabled only after the handler attaches");
  assert.match(form, /mailto:jc@astraproductions\.co/);
  assert.match(form, /href="\/privacy"/);
  const ids = [...homepage.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
  for (const id of ["overview", "work", "services", "pricing", "author-film-pricing", "process", "about", "faq", "start"]) assert.ok(ids.includes(id), id);
});

test("the concept disclosure reuses draft fields and reveals invalid website addresses", () => {
  const form = section("start");
  assert.match(form, /id="book_link"[\s\S]*?<details class="contact-optional">[\s\S]*?id="inquiry-terms"[\s\S]*?class="submit"/);
  assert.match(homepageScript, /const concept = mode === "concept";/);
  assert.match(homepageScript, /if \(concept\) extrasLabel\.after\(websiteField, messageField\);\s*else extras\.before\(websiteField, messageField\);/);
  assert.match(homepageScript, /address\.addEventListener\("invalid"[^]*?if \(extras\.contains\(address\)\) extras\.open = true;/);
  assert.match(homepageScript, /book\.required = mode === "concept"/);
});

test("script routes services, retired review links and plain contact links honestly", () => {
  assert.match(homepageScript, /payload\.inquiry_type = currentMode\(\);/);
  assert.match(homepageScript, /if \(!key \|\| key === "guidance"\) return "general";/);
  assert.match(homepageScript, /if \(key !== "website"\) return "quote";/);
  assert.match(homepageScript, /service\.value = key \|\| \(intent === "concept" \? "website" : intent === "support" \? "care" : intent \? "guidance" : ""\);/);
  assert.match(homepageScript, /A plain Contact link keeps whatever the visitor has already chosen/);
  assert.match(homepageScript, /selectInquiry\(link\.dataset\.service, link\.dataset\.inquiryIntent, link\.dataset\.inquirySource\)/);
});

test("section links drop inquiry routing and keep campaigns, contact restores only routing", () => {
  const source = homepageScript.slice(homepageScript.indexOf("function destinationURL"), homepageScript.indexOf("document.addEventListener"));
  const destination = runInNewContext(source + "\ndestinationURL", { URL });
  const current = "https://astraproductions.co/?utm_campaign=fiction&intent=quote&service=bundle&source=pricing-bundle#start";
  const draft = { intent: "quote", service: "bundle", source: "pricing-bundle", user_name: "Private", book_link: "Draft" };
  for (const hash of ["#pricing", "#about", "#care-heading", "#work", "#jeffery-work", "#website-pricing"]) {
    const sectionURL = destination(current, hash, draft).href;
    assert.equal(sectionURL, "https://astraproductions.co/?utm_campaign=fiction" + hash);
    assert.equal(destination(sectionURL, "#start", draft).href, current);
    assert.equal(destination(sectionURL, "#start", {}).search, "?utm_campaign=fiction");
  }
  assert.match(homepageScript, /if \(location\.href !== url\.href\) history\.pushState\(\{ astraInquiry: route \}/);
});

test("browser-restored drafts stay in the form and legacy drafts are discarded, never read", () => {
  const code = homepageScript.slice(homepageScript.indexOf("function recoverInquiry"), homepageScript.indexOf("document.addEventListener"));
  const field = { value: "Draft title", disabled: false };
  const extras = { open: false, querySelectorAll: () => [field] };
  const store = new Map([["astra:inquiry-draft", "private"], ["other", "keep"]]);
  let pageshow, validations = 0, sent = false;
  const run = storage => runInNewContext(code + "\nrecoverInquiry", {
    window: { addEventListener(type, fn) { assert.equal(type, "pageshow"); pageshow = fn; } },
    sessionStorage: storage,
  })(extras, () => validations++, () => sent);
  run({ removeItem: key => store.delete(key) });
  assert.deepEqual([...store], [["other", "keep"]]);
  assert.equal(field.value, "Draft title");
  assert.ok(extras.open);
  extras.open = false;
  field.disabled = true;
  pageshow();
  assert.equal(extras.open, false);
  field.disabled = false;
  sent = true;
  pageshow();
  assert.equal(extras.open, false);
  assert.equal(validations, 2);
  sent = false;
  assert.doesNotThrow(() => run(null));
  assert.equal(validations, 3);
  assert.ok(extras.open);
  assert.doesNotMatch(homepageScript, /sessionStorage(?!\.removeItem)|localStorage|indexedDB|window\.name|document\.cookie|\.setItem\(/);
  assert.doesNotMatch(code, /pagehide|pushState|replaceState|JSON\.stringify|fetch\(/);
});

test("internal anchor focus persists until the destination loses focus", () => {
  assert.match(homepageScript, /needsTemporaryTabIndex/);
  assert.match(homepageScript, /addEventListener\("blur", \(\) => target\.removeAttribute\("tabindex"\), \{ once: true \}\)/);
  assert.doesNotMatch(homepageScript, /target\.focus\(\{ preventScroll: true \}\);\s*if \([^)]*\) target\.removeAttribute\("tabindex"\)/);
});

test("Facebook and LinkedIn links are removed while YouTube remains", async () => {
  for (const page of PAGES) assert.doesNotMatch(await read(page), /facebook\.com|linkedin\.com/i, page);
  assert.match(homepage, /https:\/\/www\.youtube\.com\/@astraproduction/);
});

test("every page shares the primary destinations, footer and chrome styles", async () => {
  for (const page of PAGES) {
    const html = await read(page);
    assert.match(html, /<a class="site-logo" href="\/"/, page);
    for (const label of ["Primary navigation", "Mobile navigation"]) {
      const nav = html.match(new RegExp(`<nav[^>]*aria-label="${label}">([\\s\\S]*?)<\\/nav>`))?.[1] ?? "";
      assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["/our-work", "/#pricing", "/discover-books", "/#about", "/#start"], `${page} ${label}`);
    }
    const footer = html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0] ?? "";
    assert.match(html, /class="quick-pricing" href="\/?#pricing">Pricing</);
    assert.deepEqual([...footer.matchAll(/<strong>([^<]+)<\/strong>/g)].map(m => m[1]), ["Services", "Portfolio", "Studio"]);
    for (const href of ["/#pricing", "/author-websites#website-care", "/#about", "/#start", "/our-work", "/author-websites", "/book-trailers", "/our-work/book-trailers", "/our-work/author-websites", "/discover-books", "/privacy"]) {
      assert.ok(footer.includes(`href="${href}"`), `${page} footer ${href}`);
    }
    assert.match(html, /href="\/astra-chrome\.css"/, page);
    assert.doesNotMatch(html, /GET MY FREE REVIEW|intent=review|as-header-cta/i, page);
  }
});

test("one self-hosted two-font system with sentence-case headings on every page", async () => {
  const chrome = await read("astra-chrome.css");
  // Generic responsive image rules must never squeeze the square logo inside its visible crop.
  assert.match(chrome, /\.site-header \.site-logo img\{[^}]*width:296px;height:296px;max-width:none/);
  assert.match(chrome, /@media \(max-width:760px\)\{[^@]*\.site-header \.site-logo img\{width:240px;height:240px/);
  for (const file of ["newsreader-latin-500.woff2", "manrope-latin.woff2", "OFL-Newsreader.txt", "OFL-Manrope.txt"]) {
    const asset = await readFile(new URL(`../public/fonts/${file}`, import.meta.url));
    assert.ok(asset.length > 1000, file);
  }
  assert.match(chrome, /@font-face\{font-family:"Newsreader";font-style:normal;font-weight:500;[^}]*url\("\/fonts\/newsreader-latin-500\.woff2"\)/);
  assert.equal((chrome.match(/@font-face\{font-family:"Newsreader"/g) ?? []).length, 1);
  assert.match(chrome, /--font-display:var\(--font-body\)/);
  assert.match(chrome, /--weight-display:670;/);
  assert.match(chrome, /@font-face\{font-family:"Manrope"[^}]*url\("\/fonts\/manrope-latin\.woff2"\)/);
  assert.match(chrome, /\.site-header\{[^}]*background:var\(--ink\)/, "opaque header");
  for (const sheet of ["astra-chrome.css", "astra-home.css", "astra-unified.css"]) {
    const css = await read(sheet);
    assert.doesNotMatch(css, /Space Grotesk|Barlow|Instrument Serif|Archivo|Poppins|fonts\.googleapis/, sheet);
    assert.doesNotMatch(css, /font:\d+ [^;}]*var\(--font-display\)/, `${sheet}: headlines use var(--weight-display), the one weight shipped`);
    for (const [, selector, rule] of css.matchAll(/([^{}]*(?:price|amount)[^{}]*)\{([^{}]*)\}/g)) if (!/h2/.test(selector)) assert.doesNotMatch(rule, /--font-display/, `${sheet}: ${selector.trim()} stays in Manrope`);
  }
  for (const page of PAGES) {
    const html = await read(page);
    assert.doesNotMatch(html, /fonts\.googleapis|fonts\.gstatic/, page + " loads no third-party fonts");
    assert.match(html, /rel="preload" href="\/fonts\/manrope-latin\.woff2"/, page);
    assert.doesNotMatch(html, /rel="preload" href="\/fonts\/newsreader/, page);
    for (const [, inner] of html.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g)) {
      const text = inner.replace(/<[^>]+>/g, "");
      const letters = text.replace(/[^A-Za-z]/g, "");
      assert.ok(letters.length < 6 || text !== text.toUpperCase(), `${page}: "${text}" should be sentence case`);
    }
  }
});

test("author benefits are clear across the homepage and service pages", async () => {
  const pricing = section("pricing");
  assert.match(pricing, /One home for your books, biography and purchase links/);
  assert.match(pricing, /Share a cinematic trailer on your website and social channels/);
  assert.match(pricing, /We can add a book to your existing layout, update your biography or photo, change purchase links or post an announcement/);
  assert.match(section("about"), /You approve the scope and price before paid work begins\. You review our drafts and guide the changes\. Your website remains yours/);
  assert.match(await read("author-websites.html"), /One home for your books, biography and buying links/);
  assert.match(await read("book-trailers.html"), /We handle the creative direction, edit, music and sound/);
});

test("contact routes are shareable, support is separate, and offline email guidance is outside the form", async () => {
  const form = section("start");
  assert.match(form, /<option value="care">Hosting &amp; Website Care<\/option>/);
  assert.match(form, /<form[^>]+hidden>/);
  assert.match(form, /<\/form>\s*<p class="contact-direct"[\s\S]*mailto:/);
  assert.match(homepageScript, /if \(key === "care"\) return "support"/);
  assert.match(homepageScript, /message.required = support/);
  for (const route of ["popstate", "pageshow", "history.pushState", "X-Astra-Prepare", "X-Astra-Ticket"]) {
    assert.ok(homepageScript.includes(route));
  }
  const web = await read("author-websites.html");
  assert.match(web, /href="#website-pricing"/);
  assert.match(web, /intent=support&amp;service=care&amp;source=website-care#start/);
  assert.match(web, /intent=quote&amp;service=website&amp;source=website-quote#start/);
});

test("the short path to pricing keeps examples, process and comparisons available", async () => {
  const web = await read("author-websites.html");
  const panels = [...web.matchAll(/<details class="studio-more">([\s\S]*?)<\/details>/g)];
  assert.equal(panels.length, 3);
  assert.match(panels[0][1], /as-compare/);
  assert.match(panels[1][1], /as-website-features/);
  assert.match(panels[2][1], /as-process-grid/);
  const visible = web.replace(/<details[\s\S]*?<\/details>/g, "");
  assert.match(visible, /href="#website-pricing"[\s\S]*?id="proof-title"[\s\S]*?id="website-pricing"[\s\S]*?id="website-care"/);
  assert.doesNotMatch(section("overview"), /class="work-link"/);
});

test("each genre uses details of its own website without extra image downloads or duplicate announcements", async () => {
  const css = await read("astra-home.css");
  const hero = section("overview");
  for (const name of ["rose", "mystery", "illustration"]) {
    const link = hero.split('class="project ' + name + '"')[1].split("</a>")[0];
    const src = link.match(/<img src="([^"]+)"/)[1];
    assert.match(link, /class="lettering" aria-hidden="true"/);
    assert.ok(link.includes("View site"));
    const crop = css.split("." + name + " .lettering{")[1].split("}")[0];
    assert.ok(crop.includes('url("' + src + '")'), name);
  }
  assert.match(css, /@media\(prefers-reduced-motion:no-preference\)\{\s*\.project\.revealed \.art\{animation:/);
  assert.match(css, /\.mystery \.art\.unavailable::before\{display:none\}/);
});

test("the concept path explains the difference between the free draft and paid development before showing either price", async () => {
  const css = await read("astra-home.css");
  assert.match(section("overview"), /homepage draft before deciding on a paid website/);
  assert.match(section("start"), /class="concept-cost">Your concept request is free\.[\s\S]*?id="inquiry-price"/);
  assert.match(css, /\.concept-cost\{display:none\}/);
  assert.match(css, /:has\(#inquiry-choice:not\(\[hidden\]\) input\[value="concept"\]:checked\) \.concept-cost\{display:block/);
});
