(() => {
  let cfg = null;
  let blackRules = [];
  let whiteRules = [];
  const seen = new Map(); // key -> original name (channels detected on this page)
  let timer = null;

  function getPageType() {
    const p = location.pathname;
    if (p === '/') return 'home';
    if (p === '/watch') return 'video';
    if (p === '/results') return 'search';
    return null;
  }

  const HIDDEN_CLASS = 'btc-hidden';
  let styleEl = null;

  function ensureHideStyle() {
    if (styleEl && document.contains(styleEl)) return;
    styleEl = document.createElement('style');
    styleEl.id = 'btc-hide-style';
    styleEl.textContent = '.' + HIDDEN_CLASS + '{display:none !important;}';
    (document.head || document.documentElement).appendChild(styleEl);
  }

  function getTargets(page) {
    const s = cfg.selectors;
    if (page === 'home') {
      return [{ sel: s.home, outer: s.homeOuter, title: s.homeTitle, fallback: 'ytd-rich-item-renderer, yt-lockup-view-model' }];
    }
    if (page === 'search') {
      return [{ sel: s.search, outer: s.searchOuter, title: s.searchTitle, fallback: 'ytd-video-renderer, yt-lockup-view-model' }];
    }
    return [
      { sel: s.video, outer: s.videoOuter, title: s.videoTitle, fallback: 'yt-lockup-view-model' },
      { sel: s.videowall, outer: s.videowallOuter, title: s.videowallTitle, fallback: '.ytp-modern-videowall-still, .ytp-videowall-still', splitMeta: true }
    ];
  }

  function extractName(el, splitMeta) {
    let name = btcNormalize(el.textContent);
    if (splitMeta) name = name.split(/\s[•·]\s/)[0].trim();
    return name;
  }

  function extractTitle(scopeEl, titleSel) {
    let el = null;
    try {
      el = scopeEl.querySelector(titleSel);
    } catch (e) {  }
    if (!el) {
      el = scopeEl.querySelector('#video-title');
    }
    if (!el) {
      const h3 = scopeEl.querySelector('h3');
      el = (h3 && h3.querySelector('a')) || h3;
    }
    if (!el) return '';
    const attr = el.getAttribute('title');
    if (attr && attr.trim()) return btcNormalize(attr);
    const heading = el.closest('h3');
    const headingAttr = heading && heading.getAttribute('title');
    if (headingAttr && headingAttr.trim()) return btcNormalize(headingAttr);
    const span = el.querySelector('yt-formatted-string, span');
    return btcNormalize((span || el).textContent);
  }

  function findOuter(el, target) {
    let outer = null;
    try {
      outer = el.closest(target.outer);
    } catch (e) {  }
    return outer || el.closest(target.fallback);
  }

  function isMixCard(card) {
    if (!card) return false;
    if (card.dataset && card.dataset.isMix) return card.dataset.isMix === 'true';
    if (card.matches && card.matches('ytd-playlist-renderer')) return true;
    const link = card.querySelector('a[href*="/watch"], a[href*="list="]');
    const href = link ? link.getAttribute('href') || '' : '';
    if (/(?:[?&]list=RD[^&]*|[?&]start_radio=1(?:&|$))/.test(href)) return true;
    if (card.querySelector('yt-collection-thumbnail-view-model, yt-collections-stack')) return true;
    const badge = card.querySelector('yt-thumbnail-overlay-badge-view-model .ytBadgeShapeText, yt-thumbnail-overlay-badge-view-model badge-shape');
    return !!(badge && btcIsMixBadgeText(badge.textContent));
  }

  function isCollaborativeCard(card, channelEl) {
    if (!card || !channelEl) return false;
    const meta = card.querySelector('yt-content-metadata-view-model');
    if (meta) {
      const row = meta.querySelector(':scope > div');
      if (row) {
        const spans = row.querySelectorAll('span.ytAttributedStringHost');
        if (spans.length > 3) return true;
      }
      return false;
    }
    const channelLinks = card.querySelectorAll('a[href^="/channel/"], a[href^="/@"], a[href*="/channel/"]');
    if (channelLinks.length > 1) {
      const hrefs = new Set();
      channelLinks.forEach((a) => hrefs.add(a.getAttribute('href')));
      if (hrefs.size > 1) return true;
    }
    return false;
  }

  function matchesList(rules, channelName, title) {
    return btcMatchesRules(rules, channelName, title);
  }

  function shouldRemove(channelName, title) {
    return cfg.mode === 'whitelist' ? !matchesList(whiteRules, channelName, title) : matchesList(blackRules, channelName, title);
  }

  function unhideAll() {
    document.querySelectorAll('.' + HIDDEN_CLASS).forEach((el) => {
      el.classList.remove(HIDDEN_CLASS);
      el.removeAttribute('data-btc-hidden');
    });
  }

  let userScrolled = false;
  let scrollTimer = null;
  let observer = null;

  function onUserScroll() {
    userScrolled = true;
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      userScrolled = false;
      scrollTimer = null;
    }, 400);
    schedule(true);
  }

  function nearViewportRect(r) {
    if (!r || r.height === 0) return false;
    const vh = window.innerHeight || 0;
    return r.bottom > -vh && r.top < vh * 2;
  }

  let needsReconcile = false;

  function scan() {
    timer = null;
    if (!cfg) return;
    const page = getPageType();
    if (!page) return;
    ensureHideStyle();
    if (!cfg.enabled) {
      unhideAll();
      needsReconcile = false;
      return;
    }

    const activeRules = cfg.mode === 'whitelist' ? whiteRules : blackRules;
    if (cfg.mode === 'blacklist' && activeRules.length === 0 && !cfg.blockMix && !cfg.blockCollab) {
      return;
    }

    const titleCanMatch = activeRules.some((r) => r.kind === 'regex' && (r.target === 'title' || r.target === 'both'))
      || cfg.blockMix || cfg.blockCollab;
    const mustSkipEmptyName = !titleCanMatch;

    const reconcile = needsReconcile;
    needsReconcile = false;

    const hiddenOuters = new Set();
    const toHide = [];
    const toUnhide = [];

    getTargets(page).forEach((target) => {
      let els;
      try {
        els = document.querySelectorAll(target.sel);
      } catch (e) {
        return; // invalid selector
      }
      const entries = [];
      els.forEach((el) => {
        if (!el.isConnected) return;
        const outer = findOuter(el, target);
        const rectEl = outer || el;
        entries.push({ el, outer, rect: rectEl.getBoundingClientRect() });
      });

      const evaluate = (el, outer, rect, nameOverride) => {
        const name = nameOverride !== undefined ? nameOverride : extractName(el, target.splitMeta);
        if (!name && mustSkipEmptyName) return;
        if (name) {
          const k = name.toLowerCase();
          seen.set(k, name);
        }
        if (!cfg.enabled) return;

        const card = outer || el.closest('yt-lockup-view-model, ytd-rich-item-renderer, ytd-video-renderer, ytd-playlist-renderer, .ytp-modern-videowall-still, .ytp-videowall-still') || el;
        const hideEl = outer || card;
        const alreadyHidden = hideEl.classList.contains(HIDDEN_CLASS);

        if (!nearViewportRect(rect)) {
          return;
        }

        let match = false;
        if (cfg.blockMix && isMixCard(card)) match = true;
        else if (cfg.blockCollab && isCollaborativeCard(card, el)) match = true;
        else {
          const title = extractTitle(card, target.title);
          match = shouldRemove(name, title);
        }

        if (match && !alreadyHidden && !hiddenOuters.has(hideEl)) {
          hiddenOuters.add(hideEl);
          toHide.push(hideEl);
        } else if (!match && alreadyHidden && reconcile) {
          toUnhide.push(hideEl);
        }
      };

      entries.forEach(({ el, outer, rect }) => evaluate(el, outer, rect));

      const covered = new Set(entries.map((e) => e.outer || e.el));
      const cardSel = page === 'search' ? 'ytd-video-renderer, yt-lockup-view-model' : 'yt-lockup-view-model';
      const lockups = [...document.querySelectorAll(cardSel)];
      const lockupRects = lockups.map((l) => l.getBoundingClientRect());
      lockups.forEach((lockup, i) => {
        const outer = lockup.closest(cfg.selectors.homeOuter) || lockup.closest(cfg.selectors.videoOuter) || lockup.closest(cfg.selectors.searchOuter) || lockup;
        if (covered.has(outer) || covered.has(lockup)) return;
        if (!nearViewportRect(lockupRects[i])) return;
        const titleEl = lockup.querySelector(target.title) || lockup.querySelector('#video-title') || lockup.querySelector('h3');
        const titleText = titleEl ? (titleEl.getAttribute('title') || titleEl.textContent || '').trim() : '';
        if (!titleText) return;
        let fallbackName = '';
        if (page === 'search') {
          const ch = lockup.querySelector('ytd-channel-name a, yt-avatar-stack-view-model a[href^="/@"], yt-avatar-stack-view-model a[href^="/channel/"], yt-content-metadata-view-model a[href^="/@"], yt-content-metadata-view-model a[href^="/channel/"]');
          fallbackName = ch ? btcNormalize(ch.textContent) : '';
        } else {
          const meta = lockup.querySelector('yt-content-metadata-view-model');
          const row1 = meta ? meta.querySelector(':scope > div') : null;
          const firstSpan = row1 ? row1.querySelector('span.ytAttributedStringHost') : null;
          fallbackName = firstSpan ? btcNormalize(firstSpan.textContent) : '';
        }
        if (!fallbackName) {
          const stackLink = lockup.querySelector('yt-avatar-stack-view-model a[href^="/@"], yt-avatar-stack-view-model a[href^="/channel/"]');
          if (stackLink) fallbackName = btcNormalize(stackLink.textContent);
        }
        evaluate(lockup, outer, lockupRects[i], fallbackName || ' ');
      });
    });

    if (cfg.blockMix) {
      const lockups = [...document.querySelectorAll('yt-lockup-view-model, ytd-video-renderer, ytd-playlist-renderer')];
      const lockupRects = lockups.map((l) => l.getBoundingClientRect());
      lockups.forEach((lockup, i) => {
        if (!isMixCard(lockup)) return;
        const outer = lockup.closest(cfg.selectors.homeOuter) || lockup.closest(cfg.selectors.videoOuter) || lockup;
        if (outer.classList.contains(HIDDEN_CLASS) || hiddenOuters.has(outer)) return;
        if (!nearViewportRect(lockupRects[i])) return;
        hiddenOuters.add(outer);
        toHide.push(outer);
      });
    }

    {
      const shelves = [...document.querySelectorAll(
        'ytd-structured-description-content-renderer ytd-horizontal-card-list-renderer, ytd-expandable-video-description-body-renderer ytd-horizontal-card-list-renderer'
      )];
      const shelfRects = shelves.map((s) => s.getBoundingClientRect());
      shelves.forEach((shelf, si) => {
        if (!nearViewportRect(shelfRects[si])) return;
        if (cfg.blockMix) {
          if (!shelf.classList.contains(HIDDEN_CLASS) && !hiddenOuters.has(shelf)) {
            hiddenOuters.add(shelf);
            toHide.push(shelf);
          }
          return;
        }
        if (reconcile && shelf.classList.contains(HIDDEN_CLASS)) toUnhide.push(shelf);
        const tracks = [...shelf.querySelectorAll('yt-video-attribute-view-model')];
        const trackRects = tracks.map((t) => t.getBoundingClientRect());
        tracks.forEach((track, ti) => {
          if (!nearViewportRect(trackRects[ti])) return;
          const titleEl = track.querySelector('.ytVideoAttributeViewModelTitle');
          const subEl = track.querySelector('.ytVideoAttributeViewModelSubtitle span') || track.querySelector('.ytVideoAttributeViewModelSubtitle');
          const name = subEl ? btcNormalize(subEl.textContent) : '';
          const title = titleEl ? btcNormalize(titleEl.textContent) : '';
          if (!name && !title) return;
          if (!name && mustSkipEmptyName) return;
          const alreadyHidden = track.classList.contains(HIDDEN_CLASS);
          if (shouldRemove(name, title)) {
            if (!alreadyHidden && !hiddenOuters.has(track)) {
              hiddenOuters.add(track);
              toHide.push(track);
            }
          } else if (alreadyHidden && reconcile) {
            toUnhide.push(track);
          }
        });
      });
    }

    toHide.forEach((el) => {
      el.classList.add(HIDDEN_CLASS);
      el.setAttribute('data-btc-hidden', '1');
    });
    toUnhide.forEach((el) => {
      el.classList.remove(HIDDEN_CLASS);
      el.removeAttribute('data-btc-hidden');
    });

  }

  function schedule(force) {
    if (timer) {
      if (!force) return;
      clearTimeout(timer);
    }
    timer = setTimeout(scan, force ? 0 : 150);
  }

  async function reload() {
    cfg = await btcLoad();
    blackRules = btcListToRules(cfg.blacklist);
    whiteRules = btcListToRules(cfg.whitelist);
    needsReconcile = true;
    scan();
  }

  chrome.storage.onChanged.addListener(reload);

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'BTC_GET_CHANNELS') {
      scan();
      sendResponse({ page: getPageType(), channels: Array.from(seen.values()) });
    }
  });

  window.addEventListener('yt-navigate-finish', () => {
    seen.clear();
    schedule(true);
  });

  window.addEventListener('wheel', onUserScroll, { passive: true });
  window.addEventListener('touchmove', onUserScroll, { passive: true });
  window.addEventListener('keydown', (e) => {
    if (['PageDown', 'PageUp', 'End', 'Home', 'ArrowDown', 'ArrowUp', ' '].includes(e.key)) onUserScroll();
  });
  window.addEventListener('scroll', () => {
    if (userScrolled) return;
    onUserScroll();
  }, { passive: true });

  observer = new MutationObserver(() => {
    if (userScrolled) schedule(false);
    else if (getPageType() === 'video') {
      const vw = document.querySelector('.ytp-modern-videowall-still, .ytp-videowall-still');
      if (vw) schedule(true);
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  reload();
})();
