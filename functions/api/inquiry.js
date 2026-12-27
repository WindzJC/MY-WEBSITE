import { INQUIRY_SOURCES, SERVICES, serviceKey, normalizeWebsite } from "../../inquiry-services.js";

const RESEND_API_URL = "https://api.resend.com/emails";
const INTERNAL_FROM = "Astra Website <website@send.astraproductions.co>";
const CONFIRMATION_FROM = "Astra Productions <website@send.astraproductions.co>";
const INTERNAL_RECIPIENT = "jc@astraproductions.co";
const MAX_BODY_BYTES = 24_000;
const MIN_FORM_AGE_MS = 1_500;
const MAX_FORM_AGE_MS = 2 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 5 * 60 * 1000;

const LIMITS = {
  user_name: 100,
  user_email: 254,
  author_website: 500,
  book_link: 1000,
  service: 160,
  inquiry_type: 16,
  inquiry_version: 8,
  inquiry_source: 64,
  message: 5000,
  deadline: 200,
  company: 200,
  genre: 200,
  extra_notes: 5000,
  bot_field: 200,
  request_id: 100,
  form_elapsed_ms: 16,
  submitted_at: 64,
};

const json = (body, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "X-Astra-Inquiry": "support-v1",
      ...extraHeaders,
    },
  });

const escapeHtml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const emailLooksValid = (value) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const safeSubjectName = (value) => value.replace(/[\r\n]+/g, " ").trim();

function normalizePayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Invalid request" };
  }

  const data = {};
  for (const [key, maxLength] of Object.entries(LIMITS)) {
    const value = body[key];
    if (value == null) {
      data[key] = "";
      continue;
    }
    if (typeof value !== "string") {
      return { error: "Invalid request" };
    }
    const cleaned = value.replace(/\u0000/g, "").trim();
    if (cleaned.length > maxLength) {
      return { error: "One or more fields are too long." };
    }
    data[key] = cleaned;
  }

  return { data };
}

async function sendEmail(apiKey, payload, idempotencyKey) {
  const response = await fetch(RESEND_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": "AstraProductionsWebsite/1.0",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(payload),
  });

  let result = {};
  try {
    result = await response.json();
  } catch {
    result = {};
  }

  if (!response.ok) {
    console.error("Resend email failed", {
      status: response.status,
      kind: idempotencyKey.split("/")[0],
      code: result?.name || result?.code || "",
    });
    const error = new Error("Email delivery failed");
    error.status = response.status;
    error.code = result?.name || result?.code || "";
    throw error;
  }

  return result;
}

async function buildRateLimitKey(request, email, bucket) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  // Keyed by network AND sender, so two authors on the same Wi-Fi are not blocked by each other.
  const material = new TextEncoder().encode(`${ip}|${String(email || "").trim().toLowerCase()}|${bucket}`);
  const digest = await crypto.subtle.digest("SHA-256", material);
  const hash = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `inquiry-window/${hash.slice(0, 40)}`;
}

// Bind a delivery to its original server-side rate window BEFORE the first send.
// A lost response can then be retried even on another edge without choosing a new key.
// No author details are stored, and neither client timestamps nor IDs set the rate limit.
async function deliveryProof(secret, rateKey, issued, data, meta) {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", bytes.encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const material = JSON.stringify(["astra-inquiry-v1", issued, rateKey, inquiryRows(data, meta)]);
  const mac = await crypto.subtle.sign("HMAC", key, bytes.encode(material));
  return btoa(String.fromCharCode(...new Uint8Array(mac)));
}

const REQUEST_TYPES = {
  support: {
    label: "Website support inquiry",
    confirmation: "We received your Hosting & Website Care question. We’ll follow up by email. This message does not order, subscribe to or renew any service.",
  },
  review: {
    label: "Free 3-point review",
    confirmation: "Thanks for requesting a free three-point review. We received your information and will review the book, its online presence and the next steps interested readers can take.",
  },
  concept: {
    label: "Free homepage concept request",
    confirmation: "Thanks for requesting a complimentary homepage concept. We received your information and will review your project to confirm whether it's a fit before creating a concept inspired by your book. There is no charge and no obligation.",
  },
  quote: {
    label: "Project quote request",
    confirmation: "Thanks for requesting a project quote. We received your information and will review the scope to discuss what would be involved before giving you a price and schedule.",
  },
  general: {
    label: "General inquiry (guidance requested)",
    confirmation: "Thanks for getting in touch. We received your message and will reply with our thoughts on where to start. There is no charge and no obligation.",
  },
};

function inquiryRows(data, meta) {
  return [
    ["Service", data.service],
    ["Name", data.user_name],
    ["Email", data.user_email],
    ["Request type", REQUEST_TYPES[data.inquiry_type].label],
    ["Book title / official link", data.book_link],
    ["Author website", data.author_website],
    ["Timeline", data.deadline],
    ["Company", data.company],
    ["Genre", data.genre],
    ["Message", data.message],
    ["Additional notes", data.extra_notes],
    ["Inquiry source (website CTA)", data.inquiry_source],
    ["Request ID", meta.requestId],
    ["Submitted", meta.submittedAt],
  ].filter(([, value]) => value);
}

function buildInternalText(data, meta) {
  return inquiryRows(data, meta)
    .map(([label, value]) => `${label}:\n${value}`)
    .join("\n\n");
}

function buildInternalHtml(data, meta) {
  const rows = inquiryRows(data, meta)
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 12px 8px 0;font-weight:700;vertical-align:top;width:180px">${escapeHtml(label)}</td><td style="padding:8px 0;white-space:pre-wrap">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#111827;line-height:1.5"><h2>New Astra inquiry</h2><table style="border-collapse:collapse;width:100%;max-width:760px">${rows}</table></body></html>`;
}

function buildConfirmationText(data) {
  const description = REQUEST_TYPES[data.inquiry_type].confirmation;
  return "Hi " + data.user_name + "\n\n" + description + (data.book_link ? "\n\nBook / project: " + data.book_link : "")
    + "\n\nIf we need more details, we'll reply to this email. Nothing is charged through the form."
    + "\n\nAstra Productions\nCinematic book trailers and author websites\nhttps://astraproductions.co/";
}

function buildConfirmationHtml(data) {
  const description = REQUEST_TYPES[data.inquiry_type].confirmation;
  return '<!doctype html><html><body style="font-family:Arial,sans-serif;color:#111827;line-height:1.6"><p>Hi ' + escapeHtml(data.user_name)
    + '</p><p>' + description + '</p>'
    + (data.book_link ? '<p><strong>Book / project:</strong> ' + escapeHtml(data.book_link) + '</p>' : '')
    + '<p>If we need more details, we will reply to this email. Nothing is charged through the form.</p>'
    + '<p><strong>Astra Productions</strong><br>Cinematic book trailers and author websites<br>'
    + '<a href="https://astraproductions.co/">astraproductions.co</a></p></body></html>';
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405, { Allow: "POST" });
  }

  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return json({ ok: false, error: "Invalid request" }, 403);
  }

  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (fetchSite && fetchSite !== "same-origin") {
    return json({ ok: false, error: "Invalid request" }, 403);
  }

  if (!env.RESEND_API_KEY) {
    console.error("RESEND_API_KEY is not configured");
    return json({ ok: false, error: "Submission service unavailable" }, 503);
  }

  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return json({ ok: false, error: "Invalid request" }, 415);
  }

  let rawBody;
  try {
    rawBody = await request.text();
  } catch {
    return json({ ok: false, error: "Invalid request" }, 400);
  }

  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return json({ ok: false, error: "Request is too large" }, 413);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return json({ ok: false, error: "Invalid request" }, 400);
  }

  const normalized = normalizePayload(body);
  if (normalized.error) {
    return json({ ok: false, error: normalized.error }, 400);
  }
  const data = normalized.data;

  if (data.bot_field) {
    return json({ ok: false, error: "Invalid request" }, 400);
  }

  if (data.inquiry_type && !Object.hasOwn(REQUEST_TYPES, data.inquiry_type)) {
    return json({ ok: false, error: "Invalid request type." }, 400);
  }
  // Older forms without this field keep their original free review route; current forms send "general" instead.
  data.inquiry_type ||= "review";

  const selectedService = serviceKey(data.service);
  const currentForm = data.inquiry_version === "2" || data.inquiry_version === "3";
  if (!data.user_name || !data.user_email || !data.service) {
    return json({ ok: false, error: "Please enter your name and email and choose a service." }, 400);
  }
  if (currentForm && !selectedService) {
    return json({ ok: false, error: "Please choose a service from the list." }, 400);
  }
  if (currentForm && data.inquiry_type === "concept" && selectedService !== "website") {
    return json({ ok: false, error: "The complimentary homepage concept is available for Author Website inquiries." }, 400);
  }
  if ((selectedService === "care") !== (data.inquiry_type === "support")) {
    return json({ ok: false, error: "Choose Hosting & Website Care for a website support inquiry." }, 400);
  }
  if (selectedService === "care") {
    if (!data.message) return json({ ok: false, error: "Please tell us how we can help with your website." }, 400);
    for (const field of ["book_link", "genre", "company", "extra_notes", "deadline"]) data[field] = "";
  } else if ((!currentForm || data.inquiry_type === "concept") && !data.book_link) {
    return json({ ok: false, error: "Please share a book title or link." }, 400);
  }
  data.service = SERVICES[selectedService] || data.service;
  data.inquiry_source = Object.hasOwn(INQUIRY_SOURCES, data.inquiry_source) ? INQUIRY_SOURCES[data.inquiry_source] : "";

  if (!emailLooksValid(data.user_email)) {
    return json({ ok: false, error: "Please enter a valid email address." }, 400);
  }

  data.author_website = normalizeWebsite(data.author_website);
  if (data.author_website === null) {
    return json({ ok: false, error: "Please enter a valid website URL." }, 400);
  }

  const formElapsedMs = Number(data.form_elapsed_ms);
  if (!Number.isFinite(formElapsedMs) || formElapsedMs < MIN_FORM_AGE_MS || formElapsedMs > MAX_FORM_AGE_MS) {
    return json({ ok: false, error: "Please reload the page and try again." }, 400);
  }

  const submittedAtMs = Date.parse(data.submitted_at);
  if (!Number.isFinite(submittedAtMs)) {
    return json({ ok: false, error: "Please reload the page and try again." }, 400);
  }

  const requestId = /^[A-Za-z0-9_-]{8,100}$/.test(data.request_id)
    ? data.request_id
    : crypto.randomUUID();
  const meta = {
    requestId,
    submittedAt: new Date(submittedAtMs).toISOString(),
  };
  const now = Date.now();
  let rateLimitKey = await buildRateLimitKey(request, data.user_email, Math.floor(now / RATE_WINDOW_MS));
  if (data.inquiry_version === "3") {
    if (requestId !== data.request_id) return json({ ok: false, error: "Invalid request ID." }, 400);
    if (request.headers.get("X-Astra-Prepare") === "1") {
      const proof = await deliveryProof(env.RESEND_API_KEY, rateLimitKey, now, data, meta);
      return json({ ticket: [now, rateLimitKey, proof].join(".") });
    }
    const [stamp, originalKey, proof] = (request.headers.get("X-Astra-Ticket") || "").split(".");
    const issued = Number(stamp);
    if (!Number.isSafeInteger(issued) || issued > now || now - issued > MAX_FORM_AGE_MS ||
        !/^inquiry-window\/[a-f0-9]{40}$/.test(originalKey) ||
        proof !== await deliveryProof(env.RESEND_API_KEY, originalKey, issued, data, meta)) {
      return json({ ok: false, error: "Please reload the page and try again." }, 400);
    }
    rateLimitKey = originalKey;
  }

  try {
    await sendEmail(
      env.RESEND_API_KEY,
      {
        from: INTERNAL_FROM,
        to: [INTERNAL_RECIPIENT],
        reply_to: data.user_email,
        subject: "New Astra inquiry — " + safeSubjectName(data.service) + " — " + safeSubjectName(data.user_name),
        text: buildInternalText(data, meta),
        html: buildInternalHtml(data, meta),
      },
      rateLimitKey
    );
  } catch (error) {
    if (
      error?.status === 409 &&
      ["invalid_idempotent_request", "concurrent_idempotent_requests"].includes(error?.code)
    ) {
      return json(
        {
          ok: false,
          code: "rate_limited",
          differentRequest: error.code === "invalid_idempotent_request",
          error: "Please wait a few minutes before sending another request.",
        },
        429,
        { "Retry-After": "300" }
      );
    }
    return json({ ok: false, error: "We could not send your request. Please try again." }, 502);
  }

  let confirmationSent = true;
  try {
    await sendEmail(
      env.RESEND_API_KEY,
      {
        from: CONFIRMATION_FROM,
        to: [data.user_email],
        reply_to: INTERNAL_RECIPIENT,
        subject: data.inquiry_type === "support" ? "We received your Hosting & Website Care inquiry" : "We received your Astra inquiry",
        text: buildConfirmationText(data),
        html: buildConfirmationHtml(data),
      },
      `confirmation/${requestId}`
    );
  } catch {
    confirmationSent = false;
    console.error("Author confirmation email was not sent", { requestId });
  }

  return json({ ok: true, confirmationSent });
}
