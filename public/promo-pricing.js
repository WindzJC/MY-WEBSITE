/*
 * December 2026 special pricing.
 * Every discounted price is published with both values: the December price (class "promo-only") and the
 * regular price (class "regular-only"). Structured data carries the December price, its last valid day
 * and the regular price as a ListPrice.
 *
 * Regular pricing returns automatically:
 *  - on fresh Pages requests, even without browser scripts (pricing-response.js);
 *  - in the browser, once December 31, 2026 has ended in the visitor's own time zone. This script loads
 *    in <head>, after the structured data, so the switch happens before the page is drawn;
 *  - at build time, for any build made after December 31 has ended everywhere (vite.config.js).
 * After the promotion, remove this file and the promo markup at a convenient release.
 */
(function (root) {
  var PROMO_LAST_DAY = "2026-12-31";
  var LOCAL_END = new Date(2027, 0, 1); // midnight starting January 1, 2027, visitor's time zone
  var BUILD_CUTOFF = "2027-01-01T12:00:00Z"; // December 31 has ended in every time zone (UTC-12)
  var LIST_PRICE = "https://schema.org/ListPrice";

  // Return regular pricing for one structured-data graph; true when something changed.
  function regularOffers(data) {
    var changed = false;
    (data["@graph"] || []).forEach(function (node) {
      (node.offers || []).forEach(function (offer) {
        var list = (offer.priceSpecification || []).filter(function (spec) { return spec.priceType === LIST_PRICE; })[0];
        if (!list) return;
        offer.price = list.price;
        delete offer.priceValidUntil;
        delete offer.priceSpecification;
        changed = true;
      });
    });
    return changed;
  }

  function endPromotion(doc) {
    doc.documentElement.classList.add("promo-ended");
    var scripts = doc.querySelectorAll('script[type="application/ld+json"]');
    for (var i = 0; i < scripts.length; i++) {
      try {
        var data = JSON.parse(scripts[i].textContent);
        if (regularOffers(data)) scripts[i].textContent = JSON.stringify(data, null, 2);
      } catch (error) { /* leave unreadable data untouched */ }
    }
  }

  // Build-time equivalent for an HTML string.
  function endPromotionInHtml(html) {
    if (/<html[^>]*class="[^"]*promo-ended/.test(html)) return html;
    // Each nested price span is immediately followed by its regular-price sibling.
    var regular = html
      .replace(/<p class="[^"]*\bpromo-only\b[^"]*">[\s\S]*?<\/p>/g, "")
      .replace(/<span class="promo-only">[\s\S]*?<\/span>(?=\s*<span class="regular-only\b)/g, "");
    var out = regular.replace(/<html([^>]*)>/, function (tag, attrs) {
      if (/class="/.test(attrs)) return tag.replace(/class="/, 'class="promo-ended ');
      return "<html" + attrs + ' class="promo-ended">';
    });
    return out.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g, function (all, open, json, close) {
      try {
        var data = JSON.parse(json);
        return regularOffers(data) ? open + "\n" + JSON.stringify(data, null, 2) + "\n" + close : all;
      } catch (error) { return all; }
    });
  }

  var api = {
    PROMO_LAST_DAY: PROMO_LAST_DAY,
    LOCAL_END: LOCAL_END,
    BUILD_CUTOFF: BUILD_CUTOFF,
    isActive: function (now) { return (now ? now.getTime() : Date.now()) < LOCAL_END.getTime(); },
    endPromotion: endPromotion,
    endPromotionInHtml: endPromotionInHtml,
  };
  root.astraPromo = api;
  if (typeof document === "undefined" || !document.documentElement) return;

  // Keep prices, savings and structured data in sync if a tab stays open past midnight.
  function checkExpiry() {
    var remaining = LOCAL_END.getTime() - Date.now();
    if (remaining <= 0) endPromotion(document);
    else root.setTimeout(checkExpiry, Math.min(remaining, 2147483647));
  }
  checkExpiry();
  // Recheck immediately when a frozen or back-forward cached document becomes visible.
  function resume() {
    if (!api.isActive()) endPromotion(document);
  }
  root.addEventListener?.("pageshow", resume);
  document.addEventListener?.("visibilitychange", resume);
})(typeof window !== "undefined" ? window : globalThis);
