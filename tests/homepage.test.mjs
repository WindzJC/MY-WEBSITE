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
  assert.deepEqual(ids, ["overview", "work", "pricing", "process", "about", "faq", "start"]);
  const headings = [...main.matchAll(/<h2 id="[^"]+">([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(headings, [
    "Author websites",
    "What each service includes",
    "From first idea to launch, and after",
    "A studio built around authors",
    "Questions authors ask",
    "How can we help you?",
  ]);
  assert.equal((homepage.match(/<h1[ >]/g) ?? []).length, 1);
});

test("the hero leads with value and offers one primary action", () => {
  const hero = section("overview");
  assert.match(hero, /Creative studio for authors/);
  assert.match(hero, /No two stories <span>are alike[.]<\/span>/);
  assert.match(hero, /Bring readers closer with custom author websites, cinematic trailers, author films and illustrated covers/);
  assert.match(hero, /class="deck"/);
  assert.ok(hero.indexOf('class="deck"') < hero.indexOf('class="cta"'), "the benefit sentence precedes the action");
  assert.equal((hero.match(/class="cta"/g) ?? []).length, 1, "one primary call to action");
  assert.match(hero, /<a class="cta" href="\/\?intent=concept&amp;service=website&amp;source=home-concept#start" data-service="website" data-inquiry-intent="concept" data-inquiry-source="home-concept"[^>]*>Request a Free Homepage Concept/);
  assert.match(hero, /No charge[.] No obligation[.]/);
  assert.match(hero, /Eligible authors see a first homepage draft before deciding on a full website/);
  assert.doesNotMatch(hero, /<iframe|autoplay|data-reel-controls|data-frame-step/);
});

test("each opening concept links to its own portfolio entry and retains its credit", () => {
  const hero = section("overview");
  const work = section("work");
  const links = [...hero.matchAll(/<a href="#([^"]+)" class="sample [^"]+">([\s\S]*?)<\/a>/g)];
  assert.deepEqual(links.map(m => m[1]), ["maiden", "graham"]);
  for (const [, id, content] of links) {
    const name = id === "maiden" ? "Robert S. Maiden" : "David Graham";
    const entry = work.match(new RegExp('<article [^>]*id="' + id + '"[^>]*>[\\s\\S]*?</article>'))?.[0];
    assert.ok(entry?.includes("<h3>" + name + "</h3>"));
    assert.ok(content.includes("<strong>" + name + "</strong><small>Homepage concept</small>"));
    assert.match(content, /<img [^>]*alt="[^"]+" fetchpriority="high"/);
    assert.ok(content.includes(id + "-author-website.webp"));
  }
  assert.doesNotMatch(homepage, /rel="preload" as="image" href="\/cinema\/hero/);
});

test("the featured teaser plays from a real YouTube link with a deferred still", () => {
  const teaser = section("work").match(/<a class="featured-teaser" href="([^"]+)"[\s\S]*?<\/a>/);
  assert.ok(teaser);
  assert.equal(trailerIdFrom(teaser[1]), "96weNjdV0A4");
  assert.match(teaser[0], /The Girl with the Black Hair/);
  assert.match(teaser[0], /Frank Roberts/);
  assert.match(teaser[0], /girl-wide.webp" loading="lazy"/);
  assert.doesNotMatch(teaser[0], /<iframe|autoplay/);
});

test("Our Work shows commissioned work, labelled concepts and published trailers with one portfolio link", () => {
  const work = section("work");
  assert.equal((work.match(/Commissioned author website/g) ?? []).length, 1);
  assert.match(work, /href="https:\/\/www\.jefferysealing\.com\/"/);
  assert.match(work, /25 books\. Two author names\. One clear home/);
  const concepts = [...work.matchAll(/<p class="label is-concept">Homepage concept<\/p>\s*<h3>([^<]+)<\/h3>/g)].map((m) => m[1]);
  assert.deepEqual(concepts, ["Robert S. Maiden", "David Graham"]);
  assert.ok(work.indexOf("Commissioned author website") < work.indexOf("Homepage concept"));
  const trailers = [...work.matchAll(/<a class="film" href="([^"]+)"[^>]*aria-label="Watch [^"]+"/g)].map((m) => trailerIdFrom(m[1]));
  assert.deepEqual(trailers, ["luX6gA05Si4", "fNwTSZKmpis", "YJNUH5L8cFc"], "a short, three-film preview");
  const rows = [...work.matchAll(/<a class="film" [^>]*aria-label="Watch ([^"]+)" aria-describedby="([^"]+)">([\s\S]*?)<\/a>/g)];
  assert.equal(rows.length, trailers.length);
  for (const [, title, credit, row] of rows) {
    assert.ok(row.includes('<img ') && row.includes('<h4>' + title + '</h4>'), title);
    assert.ok(row.includes('<p id="' + credit + '">'), "the linked title retains its credit");
  }
  assert.equal((work.match(/<article class="site /g) ?? []).length, 3, "three websites");
  assert.equal((work.match(/href="\/our-work[^"]*"/g) ?? []).length, 1, "one full-portfolio destination");
  assert.match(work, /href="\/our-work"[^>]*>View full portfolio/);
  assert.doesNotMatch(homepage, /See what your author website could become|CLIENT WEBSITE/);
  assert.doesNotMatch(work, /tony-abruzzo|One Sky|gilbride|ongkeko/i);
});

test("phone and tablet showcases use individual details and the work header links directly to trailers", async () => {
  const work = section("work");
  for (const author of ["jeffery-sealing", "robert-maiden", "david-graham"]) {
    assert.ok(work.includes(`<source media="(max-width: 980px)" srcset="/case-studies/${author}-detail.webp" /><img src="/case-studies/${author}-author-website.webp"`), author);
    const asset = await readFile(new URL(`../public/case-studies/${author}-detail.webp`, import.meta.url));
    assert.equal(asset.toString("ascii", 8, 12), "WEBP");
  }
  assert.match(work, /href="#programme-title">Watch trailers /);
  assert.match(work, /id="programme-title">Cinematic book trailers/);
});

test("Jeffery Sealing’s website and trailer lead together with his own words, shown once", () => {
  const work = section("work");
  const feature = work.match(/<article class="site is-commissioned[\s\S]*?<\/blockquote>\s*<figcaption>[\s\S]*?<\/figure>\s*<\/article>/)?.[0] ?? "";
  assert.match(feature, /class="case-site"[\s\S]*?www\.jefferysealing\.com[\s\S]*?<article class="feature"/);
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
  for (const page of ["our-work.html", "our-work/book-trailers.html"]) {
    const html = await read(page);
    const ids = [...html.matchAll(/<a class="as-video-thumb" href="([^"]+)"/g)].map((m) => trailerIdFrom(m[1]));
    assert.equal(ids[0], "gLTgp94h170", page);
    const counts = [...html.matchAll(/(\d+) published (?:Astra Productions |cinematic |book )*trailers/g)].map((m) => Number(m[1]));
    assert.ok(counts.length > 0, page);
    for (const count of counts) assert.equal(count, ids.length, page);
  }
  for (const page of PAGES) assert.doesNotMatch(await read(page), /jeffery-sealing-website\.pages\.dev/, page);
});

test("each author website has its own world, and the background change never moves the scroll", async () => {
  const work = section("work");
  assert.deepEqual([...work.matchAll(/<article class="site [^"]*" data-world="([^"]+)"/g)].map((m) => m[1]), ["paper", "rose", "sun"]);
  const css = await read("astra-home.css");
  for (const world of ["paper", "rose", "sun"]) assert.match(css, new RegExp(`\\.world-${world}[,{]`), `${world} is painted without JavaScript`);
  const script = await read("script.js");
  const block = script.slice(script.indexOf("// Author websites: the background"), script.indexOf("// Legacy pages may still render"));
  assert.match(block, /toggle\("is-live", !reduceMotion\.matches\)/);
  assert.doesNotMatch(block, /scrollTo|scrollBy|preventDefault|"wheel"|"scroll"/);
  assert.match(block, /rootMargin: "100000px 0px -45% 0px"/, "scenes skipped by a jump still count, so scrolling back up shows the right world");
});

test("the website shortcut and bundle lead directly to costs, before the detailed terms", () => {
  assert.match(section("work"), /href="#website-pricing">Website pricing/);
  const pricing = section("pricing");
  assert.equal(pricing.split('id="website-pricing"').length, 2);
  const bundle = pricing.match(/<article class="bundle"[\s\S]*?<\/article>/)?.[0] ?? "";
  assert.match(bundle, /id="bundle-title">[^]*?<\/h3>\s*<\/div>\s*<div class="bundle-offer">\s*<p class="bundle-price">/);
  assert.match(bundle, /class="bundle-compare promo-only"[^]*?class="bundle-compare regular-only"[^]*?class="bundle-hosting"[^]*?class="bundle-cta"/);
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

test("the free review, Lantern Keeper example, reader journey and spotlight leave the homepage", () => {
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
  assert.match(section("work"), /class="spotlight-teaser"[\s\S]*?href="\/discover-books"/);
  for (const [id, url] of [["jeffery-sealing", "https://www.jefferysealing.com/"], ["frosty-wooldridge", "https://liveaspectacularlife.com/"]]) {
    const feature = books.split(`<section id="${id}"`)[1]?.split("</section>")[0];
    assert.ok(books.includes(`href="#${id}"`), id);
    assert.ok(section("work").includes(`class="spotlight-teaser-author" href="/discover-books#${id}"`), id);
    assert.ok(feature?.includes(`href="${url}"`), id);
  }
});

test("how it works has four steps, explains the concept honestly and keeps a not-sure route", () => {
  const process = section("process");
  const steps = [...process.matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]);
  assert.deepEqual(steps, ["Tell us about your project", "Review your proposal", "Start your project", "We stay with you"]);
  assert.deepEqual([...process.matchAll(/class="step-num" aria-hidden="true">(\d)</g)].map((m) => m[1]), ["1", "2", "3", "4"]);
  assert.ok(process.includes("<p>We help launch your website and handle the domain, hosting and technical maintenance for the first year. We confirm any cost before adding your next book.</p>"));
  assert.match(process, /one first-draft direction, not a complete website/);
  assert.match(process, /Paid work starts with your approval\./);
  assert.match(process, /href="\/\?intent=general&amp;service=guidance&amp;source=home-guidance#start" data-service="guidance" data-inquiry-source="home-guidance"/);
});

test("about names the founder and makes no unverified claims", () => {
  const about = section("about");
  assert.match(about, /Astra Productions was founded by Windelle JC, who has spent more than six years creating trailers, websites and launch visuals for authors\./);
  assert.match(about, /<p class="personal">You work directly with Windelle, from the first idea to launch and beyond\.<\/p>/);
  assert.match(about, /We don’t promise bestsellers\./);
  assert.match(about, /https:\/\/www\.youtube\.com\/@astraproduction/);
  assert.doesNotMatch(about, /testimonial|★|\d+\+ (clients|authors|projects)|award/i);
});

test("FAQ keeps every material disclosure in seven questions, matching its structured data", () => {
  const faq = section("faq");
  const questions = [...faq.matchAll(/<summary>([^<]+)<\/summary>/g)].map((m) => m[1].replaceAll("’", "'"));
  assert.equal(questions.length, 7);
  const schema = [...homepage.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .flatMap((m) => JSON.parse(m[1])["@graph"] ?? []).find((e) => e["@type"] === "FAQPage");
  assert.deepEqual(schema.mainEntity.map((q) => q.name), questions);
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
  assert.match(form, /<option value="guidance">Help me choose<\/option>/);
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

test("script routes services, retired review links and plain contact links honestly", () => {
  assert.match(homepageScript, /payload\.inquiry_type = currentMode\(\);/);
  assert.match(homepageScript, /if \(!key \|\| key === "guidance"\) return "general";/);
  assert.match(homepageScript, /if \(key !== "website"\) return "quote";/);
  assert.match(homepageScript, /service\.value = key \|\| \(intent === "concept" \? "website" : intent === "support" \? "care" : intent \? "guidance" : ""\);/);
  assert.match(homepageScript, /A plain Contact link keeps whatever the visitor has already chosen/);
  assert.match(homepageScript, /selectInquiry\(link\.dataset\.service, link\.dataset\.inquiryIntent, link\.dataset\.inquirySource\)/);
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
      assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["/our-work", "/discover-books", "/#pricing", "/#about", "/#start"], `${page} ${label}`);
    }
    const footer = html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0] ?? "";
    for (const href of ["/author-websites", "/book-trailers", "/our-work/book-trailers", "/our-work/author-websites", "/discover-books", "/privacy"]) {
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
  assert.equal((chrome.match(/@font-face\{font-family:"Newsreader"/g) ?? []).length, 1, "only the headline weight in use is loaded");
  assert.match(chrome, /--font-display:"Newsreader",/);
  assert.match(chrome, /--weight-display:500;/);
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
    assert.match(html, /rel="preload" href="\/fonts\/newsreader-latin-500\.woff2"/, page);
    for (const [, inner] of html.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g)) {
      const text = inner.replace(/<[^>]+>/g, "");
      const letters = text.replace(/[^A-Za-z]/g, "");
      assert.ok(letters.length < 6 || text !== text.toUpperCase(), `${page}: "${text}" should be sentence case`);
    }
  }
});

test("author benefits are clear across the homepage and service pages", async () => {
  const pricing = section("pricing");
  assert.match(pricing, /We handle the design, development and setup so you can focus on writing/);
  assert.match(pricing, /a cinematic trailer you can share on your website and social channels/);
  assert.match(pricing, /We can add a book to your existing layout, update your biography or photo, change purchase links or post an announcement/);
  assert.match(section("about"), /you stay in control of how your writing is presented/);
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
