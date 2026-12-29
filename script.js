import { INQUIRY_SOURCES, SERVICES, serviceKey, normalizeWebsite } from "./inquiry-services.js";

document.addEventListener("DOMContentLoaded", () => {
  const commandbar = document.querySelector(".site-header, .commandbar, .as-site-header");
  const pills = Array.from(document.querySelectorAll(".nav-pill[data-target]"));
  const sections = pills
    .map((pill) => document.getElementById(pill.getAttribute("data-target")))
    .filter(Boolean);

  const progressBar = document.getElementById("progress-bar");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const setStickyHeightVar = () => {
    const h = commandbar ? Math.ceil(commandbar.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty("--stickyH", `${h}px`);
  };

  const getOffset = () => {
    // commandbar is sticky with top:10px, add a small breathing room
    const h = commandbar ? commandbar.getBoundingClientRect().height : 0;
    return h + 10 + 14;
  };

  const setActivePill = () => {
    if (!sections.length) return;

    const scrollY = window.scrollY;
    const offset = getOffset();

    const getDocumentTop = (section) =>
      section.getBoundingClientRect().top + window.scrollY;
    const sectionsInPageOrder = [...sections].sort(
      (a, b) => getDocumentTop(a) - getDocumentTop(b)
    );
    let activeSection = sectionsInPageOrder[0];
    for (const section of sectionsInPageOrder) {
      if (scrollY + offset + 4 >= getDocumentTop(section)) activeSection = section;
    }

    const doc = document.documentElement;
    const isAtPageEnd = window.innerHeight + scrollY >= doc.scrollHeight - 4;
    if (isAtPageEnd) activeSection = sectionsInPageOrder.at(-1);

    pills.forEach((pill) => {
      const isActive = pill.getAttribute("data-target") === activeSection.id;
      pill.classList.toggle("is-active", isActive);
      if (isActive) pill.setAttribute("aria-current", "page");
      else pill.removeAttribute("aria-current");
    });
  };

  const setProgress = () => {
    if (!progressBar) return;
    const doc = document.documentElement;
    const height = doc.scrollHeight - doc.clientHeight;
    const pct = height > 0 ? (doc.scrollTop / height) * 100 : 0;
    progressBar.style.width = `${pct}%`;
  };

  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => {
      setActivePill();
      setProgress();
      ticking = false;
    });
  };

  // Smooth scroll for internal anchors + focus management
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const link = e.target.closest('a[href^="#"], a[href^="/#"], a[data-service]');
    if (!link) return;

    // Shared navigation uses /#section; on the homepage treat it as an in-page link.
    const rawHref = link.getAttribute("href");
    if (rawHref.startsWith("/#") && window.location.pathname !== "/") return;
    const href = link.dataset.service ? "#start" : rawHref.startsWith("/#") ? rawHref.slice(1) : rawHref;
    if (!href || href === "#" || href.length < 2) return;

    const target = document.querySelector(href);
    if (!target) return;

    e.preventDefault();

    const offset = href === "#start" ? (commandbar?.offsetHeight || 0) : getOffset();
    const top =
      href === "#top"
        ? 0
        : target.getBoundingClientRect().top + window.scrollY - offset;

    // Keep the form immediately in view while its service-specific fields change.
    const instant = href === "#start" || reduceMotion.matches;
    window.scrollTo({ top, behavior: instant ? "instant" : "smooth" });

    // Focus the section for keyboard/screen reader users (no jump)
    if (href !== "#top") {
      const needsTemporaryTabIndex = !target.hasAttribute("tabindex");
      if (needsTemporaryTabIndex) target.setAttribute("tabindex", "-1");
      window.setTimeout(() => {
        target.focus({ preventScroll: true });
        if (needsTemporaryTabIndex) {
          target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
        }
      }, instant ? 0 : 350);
    }
  });


  setStickyHeightVar();
  // Web fonts can reflow the page after the browser's first jump to a #fragment; settle it once.
  const settleHashTarget = () => {
    if (!location.hash || location.hash.length < 2) return;
    let target = null;
    try { target = document.querySelector(location.hash); } catch { return; }
    target?.scrollIntoView({ block: "start", behavior: "instant" });
  };
  // Wait for load so the font requests exist, then for the fonts themselves; skip if the visitor has scrolled.
  let visitorMoved = false;
  const markMoved = () => { visitorMoved = true; };
  ["wheel", "touchstart", "keydown", "mousedown"].forEach((type) => window.addEventListener(type, markMoved, { once: true, passive: true }));
  const settleIfUntouched = () => { if (!visitorMoved) settleHashTarget(); };
  const afterFonts = () => (document.fonts?.ready || Promise.resolve()).then(settleIfUntouched);
  if (document.readyState === "complete") afterFonts();
  else window.addEventListener("load", afterFonts, { once: true });
  setActivePill();
  setProgress();

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener(
    "resize",
    () => {
      setStickyHeightVar();
      onScroll();
    },
    { passive: true }
  );

  // Author artwork stays still until the visitor chooses another website.
  const folio = document.querySelector(".folio");
  if (folio) {
    const buttons = Array.from(folio.querySelectorAll("button[aria-controls]"));
    function showProject(id) {
      if (!buttons.some(button => button.getAttribute("aria-controls") === id)) return;
      for (const button of buttons) {
        const panel = document.getElementById(button.getAttribute("aria-controls"));
        if (panel.hidden && panel.id === id) panel.classList.add("revealed");
        panel.hidden = panel.id !== id;
        button.setAttribute("aria-pressed", String(!panel.hidden));
      }
    }
    for (const button of buttons) {
      button.addEventListener("click", () => showProject(button.getAttribute("aria-controls")));
    }
    const followProjectLink = () => showProject(location.hash.slice(1));
    followProjectLink();
    window.addEventListener("hashchange", followProjectLink);
    folio.classList.add("interactive");
  }

  // Legacy pages may still render a header action; keep it out of the way on small screens.
  const mobileCta = document.querySelector(".studio-home .as-header-cta");
  const mobileCtaHideTargets = [
    document.getElementById("overview"),
    document.getElementById("start"),
    document.querySelector(".footer"),
  ].filter(Boolean);

  if (mobileCta && mobileCtaHideTargets.length && "IntersectionObserver" in window) {
    const visibleTargets = new Set();
    const mobileCtaObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) visibleTargets.add(entry.target);
          else visibleTargets.delete(entry.target);
        });
        mobileCta.classList.toggle("is-mobile-hidden", visibleTargets.size > 0);
      },
      { threshold: 0, rootMargin: "80px 0px" }
    );

    mobileCtaHideTargets.forEach((target) => mobileCtaObserver.observe(target));
  }

  // =========================
  // Secure project inquiry form
  // =========================
  const contactForm = document.getElementById("contact-form");
  const statusEl = document.getElementById("contact-status");
  if (!contactForm) return;
  const service = document.getElementById("service");
  const choices = contactForm.querySelectorAll('input[name="inquiry_type"]');
  const book = document.getElementById("book_link");
  const address = document.getElementById("author_website");
  const message = document.getElementById("short_blurb");
  const submit = contactForm.querySelector('button[type="submit"]');
  const intro = document.getElementById("inquiry-intro");
  const generalIntro = intro.textContent;
  const prompts = {
    website: "What should readers be able to find or do on your site?",
    trailer: "What is your book about, and what should viewers feel?",
    film: "Which parts of your writing journey or work would you like to highlight?",
    cover: "What genre, mood or cover format do you have in mind?",
    bundle: "What should your website show and your trailer convey?",
    guidance: "What would you like readers to discover?",
    care: "What needs updating or fixing?",
  };
  let inquirySource = "";
  const currentMode = () => {
    const key = service.value;
    if (!key || key === "guidance") return "general";
    if (key === "care") return "support";
    if (key !== "website") return "quote";
    return contactForm.elements.inquiry_type.value === "quote" ? "quote" : "concept";
  };

  function showFields(selector, visible) {
    const group = contactForm.querySelector(selector);
    group.hidden = !visible;
    for (const input of group.querySelectorAll("input")) input.disabled = !visible;
  }

  // Move the same fields so switching requests preserves drafts and validation.
  const extras = contactForm.querySelector(":scope > details.contact-optional");
  const extrasLabel = extras.querySelector("summary");
  const defaultLabel = extrasLabel.textContent;
  const websiteField = document.getElementById("inquiry-website");
  const messageField = message.closest(".field");
  address.addEventListener("invalid", () => {
    if (extras.contains(address)) extras.open = true;
  });

  function renderInquiry() {
    const key = service.value;
    const mode = currentMode();
    const support = mode === "support";
    const concept = mode === "concept";
    if (concept !== extras.contains(websiteField)) {
      if (concept) extrasLabel.after(websiteField, messageField);
      else extras.before(websiteField, messageField);
      extrasLabel.textContent = concept ? "Website, message & more (optional)" : defaultLabel;
    }
    document.getElementById("service-edit").textContent = key ? "Selected service" : "Service";
    showFields("#inquiry-choice", key === "website");
    showFields("#inquiry-website", ["website", "bundle", "care", "guidance"].includes(key));
    showFields("#inquiry-book", !support);
    showFields(":scope > details.contact-optional", !support);
    document.getElementById("care-summary").hidden = !support;
    document.getElementById("inquiry-terms").hidden = key !== "website" && key !== "bundle";
    book.required = mode === "concept";
    document.getElementById("book-optional").hidden = book.required;
    message.required = support;
    document.getElementById("message-note").textContent = support ? "required" : "optional";
    document.getElementById("inquiry-message-hint").textContent = prompts[key] || "What would you like help with?";
    document.getElementById("start-title").textContent = {
      concept: "Your free homepage concept", quote: "Quote for " + SERVICES[key],
      support: "How can we help with your website?", general: "How can we help you?",
    }[mode];
    intro.textContent = {
      concept: "If your project is a fit, we’ll create a first draft at no charge, with no obligation.",
      support: "Tell us what you need help with. Leave out passwords and payment details.",
      quote: "Share your ideas. We’ll discuss scope and pricing before any work begins.",
      general: key ? "Tell us what you’re working on. We’ll suggest where to start." : generalIntro,
    }[mode];
    submit.textContent = {
      concept: "Request My Free Homepage Concept", support: "Send My Website Inquiry",
      quote: "Request a Quote for " + SERVICES[key], general: "Send My Message",
    }[mode];
    if (!isSubmitting) {
      statusEl.classList.remove("error", "ok");
      statusEl.textContent = "";
    }
    validateFields();
  }

  function validateFields() {
    address.setCustomValidity(!address.disabled && normalizeWebsite(address.value) === null
      ? "Enter a website such as yourname.com, or leave this blank." : "");
    for (const input of [contactForm.elements.user_name, book, message]) {
      input.setCustomValidity(input.required && input.value && !input.value.trim()
        ? "Please enter more than spaces." : "");
    }
  }
  contactForm.addEventListener("input", validateFields);

  function selectInquiry(rawService, intent, source) {
    const key = serviceKey(rawService);
    inquirySource = Object.hasOwn(INQUIRY_SOURCES, source) ? source : "";
    // Retired review links map to a real service or guidance without a review promise.
    service.value = key || (intent === "concept" ? "website" : intent === "support" ? "care" : intent ? "guidance" : "");
    choices.forEach(option => { option.checked = option.value === (intent === "quote" ? "quote" : "concept"); });
    renderInquiry();
  }

  function restoreInquiry() {
    const query = new URLSearchParams(location.search);
    selectInquiry(query.get("service"), query.get("intent"), query.get("source"));
  }

  function rememberInquiry() {
    const url = new URL(location.href);
    for (const key of ["service", "intent", "source"]) url.searchParams.delete(key);
    if (service.value) {
      url.searchParams.set("intent", currentMode());
      url.searchParams.set("service", service.value);
    }
    if (inquirySource) url.searchParams.set("source", inquirySource);
    url.hash = "start";
    if (location.href !== url.href) history.pushState(null, "", url);
  }

  const changeRequest = () => {
    renderInquiry();
    rememberInquiry();
  };
  service.addEventListener("change", changeRequest);
  choices.forEach(input => input.addEventListener("change", changeRequest));
  document.querySelectorAll('a[data-service], a[href="#start"], a[href="/#start"]').forEach(link => {
    link.addEventListener("click", event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (link.dataset.service) {
        selectInquiry(link.dataset.service, link.dataset.inquiryIntent, link.dataset.inquirySource);
      } else if (!service.value) {
        // A plain Contact link keeps whatever the visitor has already chosen.
        selectInquiry("", "", link.dataset.inquirySource);
      }
      rememberInquiry();
    });
  });
  window.addEventListener("popstate", () => {
    // Restore after browser-managed form state, including radio buttons.
    setTimeout(restoreInquiry, 0);
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) {
      isSubmitting = false;
      submit.disabled = false;
      restoreInquiry();
    }
  });

  const formStartedAt = Date.now();
  let pendingTicket = "";
  let pendingPayload = "";
  let pendingRequestId = null;
  let pendingSubmittedAt = null;
  let isSubmitting = false;

  const createRequestId = () => {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `req_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
  };

  contactForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const hp = contactForm.querySelector('input[name="bot_field"]');
    if (hp && hp.value.trim() !== "") return;

    isSubmitting = true;

    if (statusEl) {
      statusEl.textContent = "Sending...";
      statusEl.classList.remove("ok", "error");
    }
    submit.disabled = true;

    const formData = new FormData(contactForm);
    const payload = Object.fromEntries(formData.entries());
    payload.inquiry_type = currentMode();
    payload.inquiry_version = "3";
    if (inquirySource) payload.inquiry_source = inquirySource;
    if (payload.author_website) payload.author_website = normalizeWebsite(payload.author_website);
    // A retry reuses the original identity. Edited inquiries get a fresh one.
    const snapshot = JSON.stringify(payload);
    if (snapshot !== pendingPayload) {
      pendingTicket = "";
      pendingPayload = snapshot;
      pendingRequestId = createRequestId();
      pendingSubmittedAt = new Date().toISOString();
    }
    payload.request_id = pendingRequestId;
    payload.form_elapsed_ms = String(Date.now() - formStartedAt);
    payload.submitted_at = pendingSubmittedAt;

    let wasSuccessful = false;
    try {
      // The first request only validates and reserves a retry identity. It sends no email.
      const send = async headers => {
        const response = await fetch("/api/inquiry", {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json", ...headers },
          body: JSON.stringify(payload),
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok && (headers["X-Astra-Prepare"] ? result.ticket : result.ok)) return result;
        // A distinct, rejected inquiry can try the next window. Keep ambiguous retries pinned.
        if (response.status === 429 && result.differentRequest) pendingTicket = "";
        const submissionError = new Error(result.error || "Submission failed");
        submissionError.code = result.code || "";
        submissionError.validationMessage = response.status === 400 ? result.error : "";
        throw submissionError;
      };
      if (!pendingTicket) pendingTicket = (await send({ "X-Astra-Prepare": "1" })).ticket;
      const result = await send({ "X-Astra-Ticket": pendingTicket });

      wasSuccessful = true;
      pendingTicket = "";
      pendingPayload = "";
      pendingRequestId = null;
      pendingSubmittedAt = null;
      if (statusEl) {
        statusEl.textContent = result.confirmationSent === false
          ? "Thanks! Astra received your request successfully."
          : "Thanks! Your request is in. Check your email for confirmation.";
        statusEl.classList.add("ok");
        statusEl.focus({ preventScroll: true });
        statusEl.scrollIntoView({ block: "nearest" });
      }
      const receipt = payload.inquiry_type === "support" ? "support" : payload.inquiry_type === "concept" ? "concept" : payload.service;
      contactForm.reset();
      window.setTimeout(() => {
        window.location.assign("/thank-you?request=" + encodeURIComponent(receipt));
      }, 1200);
    } catch (error) {
      if (statusEl) {
        statusEl.textContent = error?.code === "rate_limited"
          ? "Please wait a few minutes before sending another request."
          : error.validationMessage || "Something went wrong. Please try again or email jc@astraproductions.co.";
        statusEl.classList.add("error");
        statusEl.focus({ preventScroll: true });
        statusEl.scrollIntoView({ block: "nearest" });
      }
    } finally {
      isSubmitting = wasSuccessful;
      if (!wasSuccessful) submit.disabled = false;
    }
  });
  restoreInquiry();
  contactForm.hidden = false;
  // Enable only after the submit handler is attached; avoid native GET data leaks.
  submit.disabled = false;

});
