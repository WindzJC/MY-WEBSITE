import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/inquiry.js';

// No native fetch reference is retained: every provider request is synthetic.
globalThis.fetch = async () => { throw new Error('Unexpected network request blocked'); };
const origin = 'https://preview.example.test';
const fixture = () => ({ user_name: 'Test <Reader> & "Writer"', user_email: 'owner@example.test',
  book_link: 'Book <script>alert(1)</script>', service: 'Book promotion / trailer',
  author_website: 'https://author.example.test', message: '<img src=x onerror=alert(1)>',
  bot_field: '', request_id: 'fixture-request-001', form_elapsed_ms: '2000', submitted_at: '2026-10-15T00:00:00.000Z' });

test('inquiry contract with network fully mocked', async t => {
  t.mock.method(Date, 'now', () => 1792022400000);
  t.mock.method(console, 'error', () => {});
  let calls = [], replies = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer dummy-not-a-secret');
    calls.push({ ...options, payload: JSON.parse(options.body) });
    const next = replies.shift() || { status: 200, body: { id: 'mock-provider-id' } };
    if (next.throw) throw new Error('Synthetic network failure');
    return Response.json(next.body || {}, { status: next.status });
  };
  async function submit({ body = fixture(), headers = {}, method = 'POST', env = { RESEND_API_KEY: 'dummy-not-a-secret' }, raw } = {}) {
    const request = new Request(origin + '/api/inquiry', { method,
      headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1', ...headers },
      ...(method === 'GET' ? {} : { body: raw ?? JSON.stringify(body) }) });
    return onRequest({ request, env });
  }
  const care = { ...fixture(), user_name: "Sample Author", service: "care", inquiry_type: "support",
    inquiry_source: "website-care", inquiry_version: "3", author_website: "author.example.test",
    book_link: "", message: "How do I update my website?" };
  async function prepare(body) {
    const response = await submit({ body, headers: { 'X-Astra-Prepare': '1' } });
    assert.equal(response.status, 200);
    return (await response.json()).ticket;
  }
  const deliver = (body, ticket) => submit({ body, headers: { 'X-Astra-Ticket': ticket } });

  await t.test('support asks for a message, never creates an order or sends creative fields', async () => {
    calls = [];
    const body = { ...care, book_link: "irrelevant", genre: "irrelevant", deadline: "irrelevant" };
    const ticket = await prepare(body);
    assert.equal(calls.length, 0);
    assert.equal((await deliver(body, ticket)).status, 200);
    const [notification, confirmation] = calls.map(c => c.payload);
    assert.equal(notification.subject, 'New Astra inquiry — Hosting & Website Care — Sample Author');
    assert.match(notification.text, /Website support inquiry/);
    assert.ok(notification.text.includes('https://author.example.test/'));
    assert.ok(notification.text.includes(care.message));
    assert.ok(notification.text.includes('Author Websites page · Hosting & Website Care'));
    assert.doesNotMatch(notification.text + notification.html, /irrelevant|Book title|Genre|Timeline/);
    assert.match(confirmation.subject, /Hosting & Website Care/);
    for (const text of [confirmation.text, confirmation.html]) {
      assert.match(text, /does not order, subscribe to or renew/);
      assert.doesNotMatch(text, /free three-point|project quote|Book \/ project/);
    }
  });

  await t.test('both provider identities survive a lost response over a rate boundary', async () => {
    calls = [];
    let now = Date.UTC(2026, 11, 28, 3, 4, 59);
    const clock = t.mock.method(Date, 'now', () => now);
    const ticket = await prepare(care);
    assert.equal((await deliver(care, ticket)).status, 200);
    now += 2000;
    assert.equal((await deliver({ ...care, form_elapsed_ms: '4000' }, ticket)).status, 200);
    assert.equal(calls.length, 4);
    assert.deepEqual(calls.slice(0, 2), calls.slice(2));
    for (const override of [{ message: 'changed' }, { request_id: 'another-request' }, { user_email: 'another@example.test' }]) {
      assert.equal((await deliver({ ...care, ...override }, ticket)).status, 400);
    }
    assert.equal((await deliver(care, ticket + 'x')).status, 400);
    now += 7200000;
    assert.equal((await deliver(care, ticket)).status, 400);
    assert.equal(calls.length, 4);
    clock.mock.restore();
  });

  await t.test('edited requests keep the rate guard but use their own confirmation identity', async () => {
    calls = [];
    for (const body of [care, { ...care, message: 'Another message', request_id: 'second-request' }]) {
      assert.equal((await deliver(body, await prepare(body))).status, 200);
    }
    assert.equal(calls[0].headers['Idempotency-Key'], calls[2].headers['Idempotency-Key']);
    assert.notEqual(calls[1].headers['Idempotency-Key'], calls[3].headers['Idempotency-Key']);
  });
  const cases = [
    ...[{ message: '   ' }, { inquiry_type: 'quote' }, { service: 'cover' },
      { author_website: 'https://oneword' }, { author_website: 'somebody@example.test' },
      { author_website: 'https://user:pass@example.test' }, { author_website: 'bad address' }]
      .map(change => ['support rejects ' + Object.keys(change)[0], {
        body: { ...care, ...change }, headers: { 'X-Astra-Prepare': '1' },
      }, 400]),
    ['missing delivery ticket', { body: care }, 400],
    ['GET', { method: 'GET' }, 405], ['cross origin', { headers: { Origin: 'https://other.example.test' } }, 403],
    ['missing origin', { headers: { Origin: '' } }, 403], ['cross site', { headers: { 'Sec-Fetch-Site': 'cross-site' } }, 403],
    ['missing key', { env: {} }, 503],
    ['invalid inquiry mode', { body: { ...fixture(), inquiry_type: 'unknown' } }, 400], ['content type', { headers: { 'Content-Type': 'text/plain' } }, 415],
    ['malformed JSON', { raw: '{' }, 400], ['array', { body: [] }, 400], ['null', { body: null }, 400],
    ['honeypot', { body: { ...fixture(), bot_field: 'bot' } }, 400],
    ...['user_name', 'user_email', 'book_link', 'service'].map(key => ['required ' + key, { body: { ...fixture(), [key]: '' } }, 400]),
    ...Object.entries({ user_email: 'invalid', author_website: 'javascript:alert(1)', form_elapsed_ms: 'NaN', submitted_at: 'invalid', message: 42 }).map(([key,value]) => ['invalid ' + key, { body: { ...fixture(), [key]: value } }, 400]),
    ...['1499', '7200001', ''].map(value => ['timing ' + value, { body: { ...fixture(), form_elapsed_ms: value } }, 400]),
    ['field limit', { body: { ...fixture(), message: 'x'.repeat(5001) } }, 400],
    ['byte limit', { raw: JSON.stringify({ extra: 'é'.repeat(12001) }) }, 413],
  ];
  for (const [name, options, status] of cases) await t.test(name, async () => {
    calls = []; const res = await submit(options); assert.equal(res.status, status); assert.equal(calls.length, 0);
    assert.equal(res.headers.get('cache-control'), 'no-store'); assert.equal((await res.json()).ok, false);
    if (status === 405) assert.equal(res.headers.get('allow'), 'POST');
  });
  await t.test('two ordered calls, escaping, reply addresses and stable idempotency', async () => {
    calls = []; const res = await submit(); assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, confirmationSent: true }); assert.equal(calls.length, 2);
    const [internal, confirmation] = calls;
    assert.deepEqual(internal.payload.to, ['jc@astraproductions.co']);
    assert.equal(internal.payload.reply_to, fixture().user_email);
    assert.deepEqual(confirmation.payload.to, [fixture().user_email]);
    assert.equal(confirmation.payload.reply_to, 'jc@astraproductions.co');
    for (const call of calls) { assert.ok(call.payload.html.includes('&lt;script&gt;')); assert.ok(!call.payload.html.includes('<script>')); assert.ok(call.payload.html.includes('&amp;')); }
    assert.ok(internal.payload.html.includes('&lt;img')); assert.ok(internal.payload.html.includes('&quot;'));
    assert.match(internal.headers['Idempotency-Key'], /^inquiry-window\/[a-f0-9]{40}$/);
    assert.equal(confirmation.headers['Idempotency-Key'], 'confirmation/fixture-request-001');
    await submit(); assert.equal(calls[2].headers['Idempotency-Key'], internal.headers['Idempotency-Key']);
    assert.equal(calls[3].headers['Idempotency-Key'], confirmation.headers['Idempotency-Key']);
  });
  await t.test('different authors on one shared IP use independent internal keys', async () => {
    calls = [];
    const first = await submit({ body: { ...fixture(), user_email: 'author-one@example.test', request_id: 'first-author-001' } });
    const second = await submit({ body: { ...fixture(), user_email: 'author-two@example.test', request_id: 'second-author-002' } });
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(calls.length, 4);
    assert.notEqual(calls[0].headers['Idempotency-Key'], calls[2].headers['Idempotency-Key']);
    assert.deepEqual(calls[0].payload.to, ['jc@astraproductions.co']);
    assert.deepEqual(calls[2].payload.to, ['jc@astraproductions.co']);
  });
  await t.test('explicit quote inquiry reaches Astra and receives a quote-specific confirmation', async () => {
    calls = [];
    replies = [];
    const res = await submit({ body: { ...fixture(), inquiry_type: 'quote', request_id: 'quote-example-123' } });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, confirmationSent: true });
    assert.equal(calls.length, 2);
    assert.match(calls[0].payload.subject, /^New Astra inquiry — Cinematic Book Trailer — /);
    assert.match(calls[0].payload.text, /Request type:\nProject quote request/);
    assert.match(calls[1].payload.text, /Thanks for requesting a project quote/);
    assert.doesNotMatch(calls[1].payload.text, /Thanks for requesting a free three-point review/);
    assert.ok(calls[1].payload.text.includes('\n\n'));
  });
  await t.test('explicit free review inquiry is labeled accurately', async () => {
    calls = [];
    replies = [];
    const res = await submit({ body: { ...fixture(), inquiry_type: 'review', request_id: 'review-example-123' } });
    assert.equal(res.status, 200);
    assert.match(calls[0].payload.subject, /^New Astra inquiry — Cinematic Book Trailer — /);
    assert.match(calls[0].payload.text, /Free 3-point review/);
    assert.match(calls[1].payload.text, /free three-point review/);
  });
  await t.test('general guidance inquiry is labeled honestly without a review promise', async () => {
    calls = [];
    replies = [];
    const res = await submit({ body: { ...fixture(), inquiry_version: '2', service: 'guidance', inquiry_type: 'general',
      inquiry_source: 'home-guidance', book_link: '', request_id: 'general-example-123' } });
    assert.equal(res.status, 200);
    assert.equal(calls.length, 2);
    assert.match(calls[0].payload.subject, /^New Astra inquiry — Not sure yet — I’d like your guidance — /);
    assert.match(calls[0].payload.text, /Request type:\nGeneral inquiry \(guidance requested\)/);
    assert.match(calls[0].payload.text, /Inquiry source \(website CTA\):\nHomepage · Not sure yet/);
    assert.match(calls[1].payload.text, /Thanks for getting in touch/);
    assert.doesNotMatch(calls[1].payload.text, /three-point review|homepage concept|project quote/);
  });
  await t.test('legacy guidance label from older pages still maps to the guidance service', async () => {
    calls = [];
    const res = await submit({ body: { ...fixture(), inquiry_version: '2', service: 'Not sure — I’d like your guidance',
      inquiry_type: 'general', book_link: '', request_id: 'legacy-guidance-123' } });
    assert.equal(res.status, 200);
    assert.match(calls[0].payload.subject, /Not sure yet — I’d like your guidance/);
  });
  await t.test('explicit homepage concept inquiry is labeled distinctly', async () => {
    calls = [];
    replies = [];
    const res = await submit({ body: { ...fixture(), inquiry_type: 'concept', request_id: 'concept-example-123' } });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, confirmationSent: true });
    assert.equal(calls.length, 2);
    assert.match(calls[0].payload.subject, /^New Astra inquiry — Cinematic Book Trailer — /);
    assert.match(calls[0].payload.text, /Request type:\nFree homepage concept request/);
    assert.match(calls[1].payload.text, /complimentary homepage concept/);
    assert.match(calls[1].payload.text, /confirm whether it's a fit/);
    assert.doesNotMatch(calls[1].payload.text, /free three-point review|project quote/);
  });
  await t.test('current service inquiries omit empty details and allow only known CTA labels', async () => {
    const services = {
      website: 'Author Website', trailer: 'Cinematic Book Trailer', film: 'Cinematic Author Film',
      cover: 'Original Illustrated Book Cover', bundle: 'Author Website + Book Trailer',
      guidance: 'Not sure yet — I’d like your guidance',
    };
    for (const [service, label] of Object.entries(services)) {
      calls = [];
      const inquiry_source = service === 'guidance' ? 'untrusted campaign' : 'home-contact';
      const res = await submit({ body: { ...fixture(), inquiry_version: '2', service, inquiry_source,
        inquiry_type: 'quote', book_link: '', author_website: '', message: '' } });
      assert.equal(res.status, 200);
      assert.equal(calls[0].payload.subject, 'New Astra inquiry — ' + label + ' — ' + fixture().user_name);
      assert.ok(calls[0].payload.text.startsWith('Service:\n' + label + '\n\n'));
      assert.doesNotMatch(calls[0].payload.text, /Not provided|Book title|Message:|untrusted campaign/);
      assert.equal(calls[0].payload.text.includes('Inquiry source (website CTA)'), service !== 'guidance');
      assert.doesNotMatch(calls[1].payload.text, /Book \/ project:/);
    }
  });
  await t.test('current concept eligibility and book requirement are validated server-side', async () => {
    for (const [service, book_link, status] of [['website', '', 400], ['trailer', 'Example', 400], ['unknown', 'Example', 400], ['website', 'Example', 200]]) {
      calls = [];
      const res = await submit({ body: { ...fixture(), inquiry_version: '2', service, book_link, inquiry_type: 'concept' } });
      assert.equal(res.status, status);
      assert.equal(calls.length, status === 200 ? 2 : 0);
    }
  });
  for (const failure of [{ status: 500 }, { throw: true }]) await t.test('internal failure ' + JSON.stringify(failure), async () => {
    calls = []; replies = [failure]; const res = await submit(); assert.equal(res.status, 502); assert.equal(calls.length, 1);
    assert.deepEqual(await res.json(), { ok: false, error: 'We could not send your request. Please try again.' });
  });
  await t.test('confirmation failure preserves accepted inquiry', async () => {
    calls = []; replies = [{ status: 200 }, { status: 500 }]; const res = await submit();
    assert.equal(res.status, 200); assert.deepEqual(await res.json(), { ok: true, confirmationSent: false }); assert.equal(calls.length, 2);
  });
  for (const name of ['invalid_idempotent_request', 'concurrent_idempotent_requests']) await t.test('simulated rate limit ' + name, async () => {
    calls = []; replies = [{ status: 409, body: { name } }]; const res = await submit();
    assert.equal(res.status, 429); assert.equal(res.headers.get('retry-after'), '300'); assert.equal((await res.json()).code, 'rate_limited'); assert.equal(calls.length, 1);
  });
});
