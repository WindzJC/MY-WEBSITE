// Shared by the homepage, service pages and portfolio. Native details still works without scripts.
const menu = document.querySelector("details.site-menu");
if (menu) {
  const closeOutside = event => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  };
  document.addEventListener("pointerdown", closeOutside);
  document.addEventListener("focusin", closeOutside);
  document.addEventListener("keydown", event => {
    if (menu.open && event.key === "Escape") {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
  menu.addEventListener("click", event => {
    if (event.target.closest("a")) menu.open = false;
  });
  // The initial pageshow can arrive after a visitor has already opened the menu.
  window.addEventListener("pageshow", event => {
    if (event.persisted) menu.open = false;
  });
}

// Browser tabbing can leave the focused target behind the sticky masthead.
const masthead = document.querySelector(".site-header");
if (masthead && "ResizeObserver" in window) {
  // A second header row at larger text sizes must not cover anchor destinations.
  const trackHeight = () => document.documentElement.style.setProperty("--stickyH", masthead.offsetHeight + "px");
  trackHeight();
  new ResizeObserver(trackHeight).observe(masthead);
}
document.addEventListener("focusin", event => {
  const item = event.target;
  if (!masthead || item.closest(".site-header, dialog, .skip-link") || !item.matches(":focus-visible")) return;
  const offset = masthead.getBoundingClientRect().bottom + 10;
  const rect = item.getBoundingClientRect();
  if (rect.height > innerHeight - offset - 10) return;
  const delta = rect.top < offset ? rect.top - offset : Math.max(0, rect.bottom + 10 - innerHeight);
  if (delta) window.scrollBy({ top: delta, behavior: "instant" });
});
