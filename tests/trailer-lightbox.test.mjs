import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { trailerIdFrom, embedUrl, ASTRA_TRAILERS } from '../trailer-lightbox.js';

test('recognises Astra trailer links', () => {
  assert.equal(trailerIdFrom('https://www.youtube.com/watch?v=fNwTSZKmpis'), 'fNwTSZKmpis');
  assert.equal(trailerIdFrom('https://youtube.com/watch?v=96weNjdV0A4&t=3'), '96weNjdV0A4');
});

test('ignores other videos, sites and malformed links', () => {
  assert.equal(trailerIdFrom('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(trailerIdFrom('https://www.youtube.com/@astraproduction/videos'), null);
  assert.equal(trailerIdFrom('https://evil-youtube.com/watch?v=fNwTSZKmpis'), null);
  assert.equal(trailerIdFrom('not a url'), null);
});

test('embeds use the privacy-enhanced player', () => {
  for (const id of ASTRA_TRAILERS) assert.match(embedUrl(id), /^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}\?autoplay=1/);
});

test('restored Hide and Seek trailer is playable', () => {
  assert.equal(trailerIdFrom('https://www.youtube.com/watch?v=luX6gA05Si4'), 'luX6gA05Si4');
});

test('all eleven Our Work trailer thumbnails open the on-page player, including the Queen trailer', async () => {
  const directory = await readFile(new URL('../our-work.html', import.meta.url), 'utf8');
  assert.ok(directory.includes('id="trailers" href="/our-work/book-trailers"'));
  {
    const path = '../our-work/book-trailers.html';
    const html = await readFile(new URL(path, import.meta.url), 'utf8');
    const cards = [...html.matchAll(/<article class="as-project-card">([\s\S]*?)<\/article>/g)]
      .map((match) => match[1])
      .filter((card) => card.includes('youtube.com/watch?v='));
    assert.equal(cards.length, 11, path + ': expected eleven trailer cards');
    for (const card of cards) {
      const thumbnail = card.match(/<a class="as-video-thumb" href="(https:\/\/www\.youtube\.com\/watch\?v=([\w-]+))"[^>]*aria-label="Play [^"]+"><figure class="as-card-media">([\s\S]*?)<\/figure><\/a>/);
      assert.ok(thumbnail, path + ': every trailer thumbnail should be a labeled video link');
      assert.ok(ASTRA_TRAILERS.has(thumbnail[2]), path + ': video ID must be recognized by player');
      assert.match(thumbnail[3], /<span class="as-video-play" aria-hidden="true">▶<\/span>/);
    }

    const queen = cards.find((card) => card.includes('<h3>The Queen of Intelligence</h3>'));
    assert.ok(queen, path + ': Queen trailer must be present');
    assert.match(queen, /<a class="as-video-thumb" href="https:\/\/www\.youtube\.com\/watch\?v=fNwTSZKmpis"/);
    assert.match(queen, /aria-label="Play The Queen of Intelligence"/);
    assert.match(queen, /href="\/projects\/queen-of-intelligence">Read the case study/);
  }
});
test('player styles live once in the shared stylesheet that every trailer page loads', async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
  const sheets = { '../astra-chrome.css': 0, '../astra-unified.css': 0, '../astra-home.css': 0, '../styles.css': 0 };
  for (const sheet of Object.keys(sheets)) sheets[sheet] = ((await read(sheet)).match(/\.astra-player[\w-]*/g) ?? []).length;
  assert.ok(sheets['../astra-chrome.css'] > 10, 'player styles in astra-chrome.css');
  for (const sheet of ['../astra-unified.css', '../astra-home.css', '../styles.css']) assert.equal(sheets[sheet], 0, sheet + ' must not duplicate player styles');
  const chrome = await read('../astra-chrome.css');
  assert.match(chrome, /\.astra-player-stage\{position:relative;aspect-ratio:16\/9/);
  assert.match(chrome, /\.astra-player::backdrop\{background:rgba\(5,5,6,\.94\)\}/);
  assert.match(chrome, /\.astra-player-close\{[^}]*min-height:44px/);
  assert.match(chrome, /\.astra-player-cta a\{display:inline-flex;align-items:center;min-height:44px/, "the quote link stays together as one touch target");
  for (const page of ['index.html', 'our-work.html', 'our-work/book-trailers.html', 'our-work/author-websites.html', 'book-trailers.html', 'author-websites.html', 'discover-books.html', 'projects/queen-of-intelligence.html', 'projects/hide-and-seek.html']) {
    const html = await read('../' + page);
    if (/trailer-lightbox\.js|case-study-video\.js/.test(html)) assert.match(html, /href="\/astra-chrome\.css"/, page);
  }
});

test('player shows close above the screen, title and quote link below, and announces open and close', async () => {
  const source = await readFile(new URL('../trailer-lightbox.js', import.meta.url), 'utf8');
  const markup = source.match(/dialog\.innerHTML = '([^']+)'/)[1];
  const order = ['astra-player-close', 'astra-player-stage', 'astra-player-title', 'astra-player-cta'].map((cls) => markup.indexOf(cls));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(order.every((index) => index > 0));
  assert.match(markup, /href="\/\?intent=quote&amp;service=trailer&amp;source=trailer-work#start">Request a trailer quote/);
  assert.match(source, /aria-labelledby', 'astra-player-title'/);
  assert.match(source, /stage\.replaceChildren\(\);\s*document\.dispatchEvent\(new CustomEvent\('astra:player', \{ detail: \{ open: false \} \}\)\);\s*opener\?\.focus/);
  assert.match(source, /dialog\.showModal\(\);\s*document\.dispatchEvent\(new CustomEvent\('astra:player', \{ detail: \{ open: true \} \}\)\);/);
  // The teaser and the three supporting films still use the shared player.
  const home = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const programme = home.match(/<div class="programme"[^>]*>[\s\S]*?<\/[ou]l>/)?.[0];
  const opening = home.match(/<section class="opening"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(opening && programme);
  assert.doesNotMatch(opening, /<iframe|<video|autoplay/);
  assert.doesNotMatch(programme, /<iframe|<video|autoplay/);
  const links = [...programme.matchAll(/<a class="film" href="([^"]+)"/g)];
  assert.equal(links.length, 4);
  for (const [, url] of links) assert.ok(trailerIdFrom(url), url);
});
