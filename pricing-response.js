// Serve the same pricing and JSON-LD to readers and crawlers, including without JS.
import "./public/promo-pricing.js";

function promotionEnded(now, zone) {
  const promo = globalThis.astraPromo;
  if (now >= Date.parse(promo.BUILD_CUTOFF)) return true;
  if (now < Date.parse("2026-12-31T10:00:00Z")) return false;
  // Only the 26 hours around New Year depend on the visitor's local time.
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: zone || "UTC", year: "numeric" })
      .format(now) !== "2026";
  } catch {
    return now >= Date.parse("2027-01-01T00:00:00Z");
  }
}

export async function pricingResponse({ request, next }) {
  // A conditional hit on the old static asset must not revive an expired promotion.
  const asset = new Request(request);
  for (const key of ["if-none-match", "if-modified-since", "range"]) asset.headers.delete(key);
  const response = await next(asset);
  if (response.status !== 200 || !response.headers.get("content-type")?.includes("text/html")) return response;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  for (const key of ["etag", "last-modified", "content-length", "content-encoding"]) headers.delete(key);
  const ended = promotionEnded(Date.now(), request.cf?.timezone);
  const body = ended ? globalThis.astraPromo.endPromotionInHtml(await response.text()) : response.body;
  return new Response(body, { headers });
}
