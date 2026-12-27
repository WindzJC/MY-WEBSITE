import { INQUIRY_SOURCES, SERVICES, serviceKey } from "./inquiry-services.js";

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
    const link = e.target.closest('a[href^="#"], a[href^="/#"]');
    if (!link) return;

    // Shared navigation uses /#section; on the homepage treat it as an in-page link.
    const rawHref = link.getAttribute("href");
    if (rawHref.startsWith("/#") && window.location.pathname !== "/") return;
    const href = rawHref.startsWith("/#") ? rawHref.slice(1) : rawHref;
    if (!href || href === "#" || href.length < 2) return;

    const target = document.querySelector(href);
    if (!target) return;

    e.preventDefault();

    const top =
      href === "#top"
        ? 0
        : target.getBoundingClientRect().top + window.scrollY - getOffset();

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

  // Close the mobile menu once a destination is chosen.
  document.querySelectorAll(".site-menu").forEach((menu) => {
    menu.addEventListener("click", (event) => {
      if (event.target.closest("a")) menu.removeAttribute("open");
    });
  });

  // Hero screen: slowly changing stills from published trailers, with a pause control.
  const shots = [...document.querySelectorAll(".screen .shot")];
  const reelToggle = document.querySelector("[data-reel-toggle]");
  if (shots.length > 1 && reelToggle) {
    const creditTitle = document.querySelector("[data-credit-title]");
    const creditMeta = document.querySelector("[data-credit-meta]");
    const creditLink = document.querySelector("[data-credit-link]");
    const label = reelToggle.querySelector(".reel-toggle-label");
    const icon = reelToggle.querySelector("svg");
    const controls = document.querySelector("[data-reel-controls]");
    const frame = controls?.querySelector("[data-frame]");
    let current = 0;
    let timer = null;
    const show = (index) => {
      shots[current].classList.remove("is-on");
      current = (index + shots.length) % shots.length;
      if (frame) frame.textContent = String(current + 1).padStart(2, "0");
      const shot = shots[current];
      shot.querySelector("img")?.setAttribute("loading", "eager");
      shot.classList.add("is-on");
      creditTitle.textContent = shot.dataset.title;
      creditMeta.textContent = shot.dataset.meta;
      creditLink.href = shot.dataset.href;
      creditLink.setAttribute("aria-label", "Watch " + shot.dataset.title);
    };
    const setPaused = (paused) => {
      reelToggle.setAttribute("aria-pressed", String(paused));
      label.textContent = paused ? "Resume" : "Pause";
      reelToggle.setAttribute("aria-label", label.textContent + " trailer stills");
      icon.innerHTML = paused
        ? '<path d="M2 1l9 5-9 5z"/>'
        : '<rect x="2" y="1" width="3" height="10"/><rect x="7" y="1" width="3" height="10"/>';
    };
    const play = () => {
      window.clearInterval(timer);
      timer = window.setInterval(() => show(current + 1), 6500);
      setPaused(false);
    };
    const pause = () => {
      window.clearInterval(timer);
      timer = null;
      setPaused(true);
    };
    reelToggle.hidden = false;
    if (controls) {
      controls.hidden = false;
      controls.querySelectorAll("[data-frame-step]").forEach((button) => {
        button.addEventListener("click", () => {
          pause();
          show(current + Number(button.dataset.frameStep));
        });
      });
    }
    // Keep the chosen film steady while the visitor reaches its play button.
    creditLink.addEventListener("focus", pause);
    creditLink.addEventListener("pointerenter", pause);
    reduceMotion.addEventListener("change", (event) => { if (event.matches) pause(); });
    // Hold the stills while a trailer plays; resume only if they were running.
    let heldByPlayer = false;
    document.addEventListener("astra:player", (event) => {
      if (event.detail?.open && timer) {
        window.clearInterval(timer);
        timer = null;
        heldByPlayer = true;
      } else if (!event.detail?.open && heldByPlayer) {
        heldByPlayer = false;
        play();
      }
    });
    reelToggle.addEventListener("click", () => (timer ? pause() : play()));
    if (reduceMotion.matches) pause();
    else play();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && timer) {
        window.clearInterval(timer);
        timer = "hidden";
      } else if (!document.hidden && timer === "hidden") {
        play();
      }
    });
  }

  // Author websites: the background becomes each author's world as their scene passes the middle of the window.
  // This only reads position. Without it, or with reduced motion, each scene keeps its own painted background.
  const worlds = document.querySelector(".sites");
  if (worlds && "IntersectionObserver" in window) {
    const setLive = () => worlds.classList.toggle("is-live", !reduceMotion.matches);
    const scenes = [...worlds.querySelectorAll(".site")];
    const reached = new Set();
    worlds.dataset.world = scenes[0].dataset.world;
    // The watched area reaches far above the window, so scenes skipped by a jump down the page still count as reached.
    const worldObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => reached[entry.isIntersecting ? "add" : "delete"](entry.target));
      worlds.dataset.world = (scenes.findLast((scene) => reached.has(scene)) ?? scenes[0]).dataset.world;
    }, { rootMargin: "100000px 0px -45% 0px" });
    scenes.forEach((scene) => worldObserver.observe(scene));
    setLive();
    reduceMotion.addEventListener("change", setLive);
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
  // One service-first form. Author websites choose between a free homepage concept and a quote;
  // other services request a quote; "Not sure yet" sends a general inquiry. Selection sends nothing.
  const inquiryIntro = document.getElementById("inquiry-intro");
  const inquiryChoice = contactForm?.querySelectorAll('input[name="inquiry_type"]') || [];
  const service = document.getElementById("service");
  const choiceSet = document.getElementById("inquiry-choice");
  const websiteField = document.getElementById("inquiry-website");
  const bookField = document.getElementById("book_link");
  const prompts = {
    website: "What should readers be able to find or do on your site?",
    trailer: "What is your book about, and what should viewers feel?",
    film: "Which parts of your writing journey or body of work would you like to highlight?",
    cover: "What genre, mood or cover format do you have in mind?",
    bundle: "What should readers discover on your website, and what should the trailer convey?",
    guidance: "What would you most like to improve about how readers discover your books?",
  };
  let inquirySource = "";
  const inquiryIntros = {
    concept: "Request a complimentary homepage concept inspired by your book’s cover and story. We’ll review your project and confirm whether it’s a fit before creating the concept.",
    general: "Not sure yet? Tell us about your book and what you’d like readers to feel or find. We’ll suggest where to start. There’s no obligation.",
  };
  // The mode follows the chosen service; only author websites offer a choice.
  const currentMode = () => {
    const key = service?.value;
    if (!key || key === "guidance") return "general";
    if (key !== "website") return "quote";
    return [...inquiryChoice].find((option) => option.checked)?.value === "quote" ? "quote" : "concept";
  };
  const setInquiryMode = (mode) => {
    if (!contactForm) return;
    const key = service.value;
    const isWebsite = key === "website";
    choiceSet.hidden = !isWebsite;
    inquiryChoice.forEach((option) => {
      option.disabled = !isWebsite;
      if (isWebsite && (mode === "concept" || mode === "quote")) option.checked = option.value === mode;
    });
    const nextMode = currentMode();
    websiteField.hidden = !["website", "bundle", "guidance"].includes(key);
    websiteField.querySelector("input").disabled = websiteField.hidden;
    bookField.required = nextMode === "concept";
    document.getElementById("book-optional").hidden = bookField.required;
    document.getElementById("start-title").textContent = nextMode === "concept" ? "Request a homepage concept"
      : nextMode === "general" ? "Tell us about your book" : SERVICES[key];
    document.getElementById("inquiry-message-hint").textContent = prompts[key] || prompts.guidance;
    inquiryIntro.textContent = nextMode === "quote"
      ? `Tell us what you have in mind for your ${SERVICES[key].toLowerCase()}. We’ll follow up to discuss scope and pricing before any work begins.`
      : inquiryIntros[nextMode];
    if (isWebsite && nextMode === "quote") inquiryIntro.textContent += " Prefer to see a direction first? Choose the free homepage concept above.";
    if (isWebsite || key === "bundle") {
      inquiryIntro.textContent += " The paid website fee includes standard domain registration, hosting, SSL, DNS management and technical maintenance for the first 12 months, plus 30 days of post-launch bug fixes. We quote first-year content updates separately unless your agreement includes them. From year two, choose Essential Hosting at $249/year or Website Care at $64/month. Both include hosting and standard domain renewal.";
    }
    const submit = contactForm.querySelector('button[type="submit"]');
    if (submit) submit.textContent = nextMode === "concept" ? "Request My Free Homepage Concept"
      : nextMode === "quote" ? `Request a Quote for ${SERVICES[key]}` : "Send My Message";
  };
  inquiryChoice.forEach((option) => option.addEventListener("change", () => {
    if (option.checked) setInquiryMode(option.value);
  }));
  if (contactForm) {
    service.addEventListener("change", () => setInquiryMode(currentMode()));
    // Retired "free review" links (intent=review) open an honest general or service inquiry.
    const selectInquiry = (rawService, intent, source) => {
      const key = serviceKey(rawService);
      if (!key && !intent) {
        // A plain Contact link keeps whatever the visitor has already chosen.
        if (Object.hasOwn(INQUIRY_SOURCES, source) && !service.value) inquirySource = source;
        setInquiryMode(currentMode());
        return;
      }
      inquirySource = Object.hasOwn(INQUIRY_SOURCES, source) ? source : "";
      service.value = key || (intent === "concept" ? "website" : "guidance");
      setInquiryMode(intent === "quote" ? "quote" : "concept");
    };
    document.querySelectorAll('a[href="#start"], a[href="/#start"]').forEach(link => {
      link.addEventListener("click", event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        selectInquiry(link.dataset.service, link.dataset.inquiryIntent, link.dataset.inquirySource);
      });
    });
    const query = new URLSearchParams(window.location.search);
    selectInquiry(query.get("service"), query.get("intent"), query.get("source"));
  }

  const formStartedAt = Date.now();
  let pendingRequestId = null;
  let pendingSubmittedAt = null;
  let isSubmitting = false;

  const createRequestId = () => {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `req_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
  };

  if (contactForm) {
    contactForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (isSubmitting) return;

      const submitBtn = contactForm.querySelector('button[type="submit"]');
      const hp = contactForm.querySelector('input[name="bot_field"]');
      if (hp && hp.value.trim() !== "") return;

      isSubmitting = true;
      pendingRequestId ||= createRequestId();
      pendingSubmittedAt ||= new Date().toISOString();

      if (statusEl) {
        statusEl.textContent = "Sending...";
        statusEl.classList.remove("ok", "error");
      }
      if (submitBtn) submitBtn.disabled = true;

      const formData = new FormData(contactForm);
      const payload = Object.fromEntries(formData.entries());
      payload.inquiry_type = currentMode();
      payload.inquiry_version = "2";
      if (inquirySource) payload.inquiry_source = inquirySource;
      payload.request_id = pendingRequestId;
      payload.form_elapsed_ms = String(Date.now() - formStartedAt);
      payload.submitted_at = pendingSubmittedAt;

      let wasSuccessful = false;
      try {
        const response = await fetch("/api/inquiry", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });

        let result = {};
        try {
          result = await response.json();
        } catch {
          result = {};
        }

        if (!response.ok || !result.ok) {
          const submissionError = new Error(result.error || "Submission failed");
          submissionError.code = result.code || "";
          submissionError.validationMessage = response.status === 400 ? result.error : "";
          throw submissionError;
        }

        wasSuccessful = true;
        pendingRequestId = null;
        pendingSubmittedAt = null;
        if (statusEl) {
          statusEl.textContent = result.confirmationSent === false
            ? "Thanks! Astra received your request successfully."
            : "Thanks! Your request is in. Check your email for confirmation.";
          statusEl.classList.add("ok");
          statusEl.focus({ preventScroll: true });
        }
        contactForm.reset();
        setInquiryMode(currentMode());
        window.setTimeout(() => {
          window.location.assign("/thank-you");
        }, 1200);
      } catch (error) {
        console.error("Inquiry submission failed", error);
        if (statusEl) {
          statusEl.textContent = error?.code === "rate_limited"
            ? "Please wait a few minutes before sending another request."
            : error.validationMessage || "Something went wrong. Please try again or email jc@astraproductions.co.";
          statusEl.classList.add("error");
          statusEl.focus({ preventScroll: true });
        }
      } finally {
        isSubmitting = wasSuccessful;
        if (submitBtn && !wasSuccessful) submitBtn.disabled = false;
      }
    });
    // Enable only after the submit handler is attached; avoid native GET data leaks.
    contactForm.querySelector('button[type="submit"]').disabled = false;
  }

});
