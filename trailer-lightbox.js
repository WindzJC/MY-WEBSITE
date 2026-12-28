// Plays Astra trailers in an on-page player instead of sending visitors to YouTube.
// Without JavaScript, or with a modifier key held, links still open YouTube normally.
// No YouTube request is made until a visitor chooses to play a trailer.
const filmTitles = {
  "gLTgp94h170": "The Case of the Stopped Clock & The Case of the Missing Coffee Pot",
  "fNwTSZKmpis": "The Queen of Intelligence",
  "luX6gA05Si4": "Hide and Seek",
  "7IXqTkSNAvM": "A Life Lived Well",
  "3HxP2U8cevY": "Revive the American Dream",
  "96weNjdV0A4": "The Girl with the Black Hair",
  "YJNUH5L8cFc": "The Kovalenko Secret",
  "KiO5WABFP6c": "Black Ink",
  "ipDFxcGCqcY": "More Adventures of Morag and Willow",
  "o0Vr7hwgJsc": "Supplement Your Faith: A Pathway to Integrity",
  "F4SyiYhcBBQ": "Joshua Quentin Hawk — Two Books"
};
export const ASTRA_TRAILERS = new Set(Object.keys(filmTitles));

export function trailerIdFrom(href) {
  try {
    const url = new URL(href);
    if (!/(^|\.)youtube\.com$/.test(url.hostname) || url.pathname !== '/watch') return null;
    const id = url.searchParams.get('v');
    return ASTRA_TRAILERS.has(id) ? id : null;
  } catch { return null; }
}

export function embedUrl(id) {
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`;
}

if (typeof document !== 'undefined' && typeof HTMLDialogElement !== 'undefined') {
  let dialog, stage, heading, opener;

  const build = () => {
    dialog = document.createElement('dialog');
    dialog.className = 'astra-player';
    dialog.setAttribute('aria-labelledby', 'astra-player-title');
    dialog.innerHTML = '<div class="astra-player-inner"><div class="astra-player-bar"><button type="button" class="astra-player-close" aria-label="Close trailer">Close <span aria-hidden="true">✕</span></button></div><div class="astra-player-stage"></div><div class="astra-player-meta"><p class="astra-player-title" id="astra-player-title"></p><p class="astra-player-cta">Want a trailer like this for your book? <a href="/?intent=quote&amp;service=trailer&amp;source=trailer-work#start">Request a trailer quote</a></p></div></div>';
    document.body.append(dialog);
    stage = dialog.querySelector('.astra-player-stage');
    heading = dialog.querySelector('#astra-player-title');
    dialog.querySelector('.astra-player-close').addEventListener('click', () => dialog.close());
    dialog.querySelector('.astra-player-cta a').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    // Closing removes the iframe, which stops playback; focus returns to the link that opened it.
    dialog.addEventListener('close', () => {
      stage.replaceChildren();
      document.dispatchEvent(new CustomEvent('astra:player', { detail: { open: false } }));
      opener?.focus({ preventScroll: true });
    });
  };

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href*="youtube.com/watch"]');
    if (!link || link.classList.contains('cs-video-fallback')) return;
    const id = trailerIdFrom(link.href);
    if (!id) return;
    event.preventDefault();
    if (!dialog) build();
    opener = link;
    const title = filmTitles[id];
    const credit = link.querySelector('.screen-credit')?.textContent;
    const kind = credit?.startsWith('Book teaser') ? 'teaser' : 'trailer';
    heading.textContent = credit ? title + ' — ' + credit : title;
    const frame = document.createElement('iframe');
    frame.title = `${title} — ${kind}`;
    frame.src = embedUrl(id);
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    stage.replaceChildren(frame);
    dialog.showModal();
    document.dispatchEvent(new CustomEvent('astra:player', { detail: { open: true } }));
  });
}
