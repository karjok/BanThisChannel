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
    if (msg && msg.type === 'BTC_PICK_ELEMENT') {
      startElementPicker(msg.field);
      sendResponse({ ok: true });
    }
  });

  let picker = null;

  const PICKER_CSS_ID = 'btc-picker-style';
  const PICKER_OVERLAY_ID = 'btc-picker-overlay';
  const PICKER_TOOLTIP_ID = 'btc-picker-tooltip';

  function pickerCss() {
    return [
      '#' + PICKER_OVERLAY_ID + '{display:none;position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #d93025;background:rgba(217,48,37,.12);box-sizing:border-box;}',
      '#' + PICKER_TOOLTIP_ID + '{display:none;position:fixed;pointer-events:none;z-index:2147483647;background:#202124;color:#e8eaed;font:12px/1.35 system-ui,sans-serif;padding:4px 8px;border-radius:4px;max-width:80vw;white-space:normal;overflow-wrap:anywhere;}',
      '#' + PICKER_TOOLTIP_ID + '.btc-warn{background:#f9ab00;color:#202124;font-weight:600;}',
      'html.btc-picking,html.btc-picking *{cursor:crosshair !important;}'
    ].join('\n');
  }

  function cssEscapeIdent(s) {
    if (typeof CSS !== 'undefined' && CSS.escape) return CSS.escape(s);
    return String(s).replace(/([^a-zA-Z0-9_-])/g, '\\$1');
  }

  function segmentFor(node) {
    let seg = node.tagName.toLowerCase();
    if (node.id) seg += '#' + cssEscapeIdent(node.id);
    const cls = typeof node.className === 'string' ? node.className : '';
    const classes = cls.split(/\s+/).filter(Boolean).filter((c) => !c.startsWith('btc-'));
    if (!node.id && classes.length) seg += '.' + classes.map(cssEscapeIdent).slice(0, 3).join('.');
    return seg;
  }

  function matchesCount(sel) {
    try { return document.querySelectorAll(sel).length; } catch (e) { return -1; }
  }

  function buildUniqueSelector(target) {
    if (!target || target === document.body || target === document.documentElement) return null;
    let builds = [];
    let node = target;
    let path = [];
    while (node && node !== document.body && node !== document.documentElement) {
      path.unshift(node);
      node = node.parentElement;
    }
    for (let depth = 1; depth <= path.length; depth++) {
      const chain = path.slice(path.length - depth);
      const sel = chain.map((n) => {
        let s = segmentFor(n);
        let count = matchesCount(s);
        if (count > 1 || count === -1) {
          const parent = n.parentElement;
          let idx = 1;
          if (parent) {
            const tag = n.tagName.toLowerCase();
            idx = [...parent.children].filter((c) => c.tagName.toLowerCase() === tag).indexOf(n) + 1;
          }
          s += ':nth-of-type(' + idx + ')';
        }
        return s;
      }).join(' > ');
      builds.push(sel);
      if (matchesCount(sel) === 1) return sel;
    }
    if (builds.length) return builds[builds.length - 1];
    return segmentFor(target);
  }

  function pickerFieldKind(field) {
    const f = String(field || '');
    if (f.endsWith('Outer')) return 'outer';
    if (f.endsWith('Title')) return 'title';
    return 'channel';
  }

  function pickerWarning(el, field) {
    if (!el) return '';
    const kind = pickerFieldKind(field);
    const text = btcNormalize(el.textContent || '');
    const hasH3 = !!(el.querySelector && el.querySelector('h3'));
    const viewsLike = /\d/.test(text) && /(view|penayangan|ditonton|•|·)/i.test(text);
    if (kind === 'channel') {
      if (hasH3) return 'Contains a video title — pick just the channel name element.';
      if (text.length > 80) return 'Text is long — pick just the channel name element.';
      if (viewsLike) return 'Looks like title/views text — pick just the channel name.';
      return '';
    }
    if (kind === 'title') {
      if (!hasH3 && el.tagName !== 'H3' && !(el.getAttribute && el.getAttribute('title'))) return 'No title here — pick the video title element.';
      if (kind === 'title' && text.length > 200) return 'Text is very long — pick the title element, not the whole card.';
      return '';
    }
    if (text.length > 400) return 'Very large element — pick the card that gets removed, not the whole feed.';
    return '';
  }

  function startElementPicker(field) {
    stopElementPicker(false);
    let styleEl2 = document.getElementById(PICKER_CSS_ID);
    if (!styleEl2) {
      styleEl2 = document.createElement('style');
      styleEl2.id = PICKER_CSS_ID;
      styleEl2.textContent = pickerCss();
      (document.head || document.documentElement).appendChild(styleEl2);
    }
    const overlay = document.createElement('div');
    overlay.id = PICKER_OVERLAY_ID;
    const tooltip = document.createElement('div');
    tooltip.id = PICKER_TOOLTIP_ID;
    document.documentElement.appendChild(overlay);
    document.documentElement.appendChild(tooltip);
    document.documentElement.classList.add('btc-picking');

    let current = null;
    let currentSelector = '';

    function onMove(e) {
      const t = e.composedPath ? e.composedPath()[0] : e.target;
      if (!t || t === overlay || t === tooltip || t === document.documentElement || t === document.body) {
        overlay.style.display = 'none';
        tooltip.style.display = 'none';
        tooltip.classList.remove('btc-warn');
        current = null;
        currentSelector = '';
        return;
      }
      current = t;
      const r = t.getBoundingClientRect();
      overlay.style.display = 'block';
      overlay.style.left = r.left + 'px';
      overlay.style.top = r.top + 'px';
      overlay.style.width = r.width + 'px';
      overlay.style.height = r.height + 'px';
      currentSelector = buildUniqueSelector(t) || '';
      const warn = pickerWarning(t, field);
      tooltip.classList.toggle('btc-warn', !!warn);
      tooltip.textContent = warn ? '⚠ ' + warn : (currentSelector || t.tagName.toLowerCase());
      tooltip.style.display = 'block';
      const tw = tooltip.offsetWidth;
      const th = tooltip.offsetHeight;
      let left = r.left;
      let top = r.top - th - 6;
      if (top < 4) top = r.bottom + 6;
      if (left + tw > window.innerWidth - 4) left = window.innerWidth - tw - 4;
      if (left < 4) left = 4;
      tooltip.style.left = left + 'px';
      tooltip.style.top = top + 'px';
    }

    function onClick(e) {
      e.preventDefault();
      e.stopPropagation();
      const t = e.composedPath ? e.composedPath()[0] : e.target;
      const el = (t && t !== overlay && t !== tooltip) ? t : current;
      if (!el) return;
      const warn = pickerWarning(el, field);
      if (warn) {
        tooltip.classList.add('btc-warn');
        tooltip.textContent = '⚠ ' + warn;
        return;
      }
      const sel = buildUniqueSelector(el) || '';
      finish(sel);
    }

    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(null);
      }
    }

    async function finish(sel) {
      stopElementPicker(false);
      if (sel) {
        const cur = await chrome.storage.local.get(['selectors']);
        const selectors = { ...(cur.selectors || {}), [field]: sel };
        await chrome.storage.local.set({ selectors });
      }
      try { window.close(); } catch (e) {  }
    }

    function cleanup() {
      window.removeEventListener('mousemove', onMove, true);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', onKey, true);
      document.documentElement.removeEventListener('scroll', onMove, true);
      document.documentElement.classList.remove('btc-picking');
      overlay.remove();
      tooltip.remove();
    }

    picker = { cleanup, field };
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKey, true);
    document.documentElement.addEventListener('scroll', onMove, true);
  }

  function stopElementPicker() {
    if (!picker) return;
    try { picker.cleanup(); } catch (e) {  }
    picker = null;
  }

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
