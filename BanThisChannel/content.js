(() => {
  let cfg = null;
  let blackSet = new Set();
  let whiteSet = new Set();
  const seen = new Map(); // key -> original name (channels detected on this page)
  let timer = null;

  function getPageType() {
    const p = location.pathname;
    if (p === '/') return 'home';
    if (p === '/watch') return 'video';
    return null;
  }

  // Scan targets per page: channel-name selector + outer element selector (the one that gets removed)
  function getTargets(page) {
    const s = cfg.selectors;
    if (page === 'home') {
      return [{ sel: s.home, outer: s.homeOuter, fallback: 'ytd-rich-item-renderer, yt-lockup-view-model' }];
    }
    return [
      { sel: s.video, outer: s.videoOuter, fallback: 'yt-lockup-view-model' },
      // Suggestions inside the player (end screen / fullscreen). Text is usually "Channel Name • 1.2M views"
      { sel: s.videowall, outer: s.videowallOuter, fallback: '.ytp-modern-videowall-still, .ytp-videowall-still', splitMeta: true }
    ];
  }

  function extractName(el, splitMeta) {
    let name = btcNormalize(el.textContent);
    if (splitMeta) name = name.split(/\s[•·]\s/)[0].trim();
    return name;
  }

  function findOuter(el, target) {
    let outer = null;
    try {
      outer = el.closest(target.outer);
    } catch (e) { /* invalid selector */ }
    return outer || el.closest(target.fallback);
  }

  function shouldRemove(k) {
    return cfg.mode === 'whitelist' ? !whiteSet.has(k) : blackSet.has(k);
  }

  function scan() {
    timer = null;
    if (!cfg) return;
    const page = getPageType();
    if (!page) return;

    getTargets(page).forEach((target) => {
      let els;
      try {
        els = document.querySelectorAll(target.sel);
      } catch (e) {
        return; // invalid selector
      }
      els.forEach((el) => {
        const name = extractName(el, target.splitMeta);
        if (!name) return; // name not rendered yet
        const k = name.toLowerCase();
        seen.set(k, name);
        if (!cfg.enabled) return;
        if (shouldRemove(k)) {
          const outer = findOuter(el, target);
          if (outer) outer.remove();
        }
      });
    });
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(scan, 150);
  }

  async function reload() {
    cfg = await btcLoad();
    blackSet = new Set(cfg.blacklist.map(btcKey));
    whiteSet = new Set(cfg.whitelist.map(btcKey));
    scan();
  }

  chrome.storage.onChanged.addListener(reload);

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'BTC_GET_CHANNELS') {
      scan();
      sendResponse({ page: getPageType(), channels: Array.from(seen.values()) });
    }
  });

  // YouTube is an SPA: reset the detected list on navigation
  window.addEventListener('yt-navigate-finish', () => {
    seen.clear();
    schedule();
  });

  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });

  reload();
})();
