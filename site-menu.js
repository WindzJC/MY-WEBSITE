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
  window.addEventListener("pageshow", () => { menu.open = false; });
}

// Browser tabbing can leave the focused target behind the sticky masthead.
const masthead = document.querySelector(".site-header");
document.addEventListener("focusin", event => {
  const item = event.target;
  if (!masthead || item.closest(".site-header, dialog, .skip-link") || !item.matches(":focus-visible")) return;
  const offset = masthead.getBoundingClientRect().bottom + 10;
  const rect = item.getBoundingClientRect();
  if (rect.height > innerHeight - offset - 10) return;
  const delta = rect.top < offset ? rect.top - offset : Math.max(0, rect.bottom + 10 - innerHeight);
  if (delta) window.scrollBy({ top: delta, behavior: "instant" });
});
