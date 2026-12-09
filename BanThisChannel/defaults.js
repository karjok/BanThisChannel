const BTC_DEFAULT_SELECTORS = {
  home:
    'yt-content-metadata-view-model a[href^="/@"], yt-content-metadata-view-model a[href^="/channel/"]',
  video:
    '#contents > yt-lockup-view-model > div > div > yt-lockup-metadata-view-model > div.ytLockupMetadataViewModelTextContainer > div > yt-content-metadata-view-model > div:nth-child(1) > span.ytAttributedStringHost.ytContentMetadataViewModelMetadataText.ytContentMetadataViewModelMetadataTextLastPart.ytAttributedStringWhiteSpacePreWrap.ytAttributedStringLinkInheritColor, yt-content-metadata-view-model a[href^="/@"], yt-content-metadata-view-model a[href^="/channel/"]',
  homeOuter: 'ytd-rich-item-renderer',
  videoOuter: 'yt-lockup-view-model',
  search: 'ytd-channel-name a, yt-content-metadata-view-model a[href^="/@"], yt-content-metadata-view-model a[href^="/channel/"]',
  searchOuter: 'ytd-video-renderer, yt-lockup-view-model',
  videowall: '[class="ytp-modern-videowall-still-info-author"]',
  videowallOuter: '[class="ytp-modern-videowall-still ytp-suggestion-set"]',
  homeTitle: 'h3 a',
  videoTitle: 'h3 a',
  searchTitle: '#video-title',
  videowallTitle: '.ytp-modern-videowall-still-info-title'
};

const BTC_LEGACY_DEFAULT_SELECTORS = {
  home: '#content > yt-lockup-view-model > div > div > yt-lockup-metadata-view-model > div.ytLockupMetadataViewModelTextContainer > div > yt-content-metadata-view-model > div > span:nth-child(1) > span > a',
  video: '#contents > yt-lockup-view-model > div > div > yt-lockup-metadata-view-model > div.ytLockupMetadataViewModelTextContainer > div > yt-content-metadata-view-model > div:nth-child(1) > span.ytAttributedStringHost.ytContentMetadataViewModelMetadataText.ytContentMetadataViewModelMetadataTextLastPart.ytAttributedStringWhiteSpacePreWrap.ytAttributedStringLinkInheritColor',
  homeOuter: '[items-per-row="3"]',
  videoOuter: '[class="ytd-item-section-renderer lockup ytLockupViewModelWrapper"]',
  search: 'ytd-channel-name a',
  searchOuter: 'ytd-video-renderer'
};

const BTC_MIX_BADGE_TEXTS = new Set([
  'mix', // en, id, es, fr, pt, tr, nl, ...
  'ミックスリスト', 'ミックス', // ja
  '믹스 재생목록', // ko
  '合辑', // zh-Hans
  'джем', // ru
  'मिक्स', // hi
  'składanka' // pl
]);
function btcIsMixBadgeText(text) {
  return BTC_MIX_BADGE_TEXTS.has(String(text || '').replace(/\s+/g, ' ').trim().toLowerCase());
}

function btcParseRegex(src) {
  const raw = String(src || '').trim();
  if (!raw) return { error: 'Empty pattern' };
  let pat = raw;
  let flags = 'i';
  const m = raw.match(/^\/(.*)\/([a-z]*)$/s);
  if (m) {
    pat = m[1];
    flags = m[2] || 'i';
  }
  flags = flags.replace(/[gy]/g, '');
  try {
    return { regex: new RegExp(pat, flags), pattern: raw };
  } catch (e) {
    return { error: e.message };
  }
}

function btcListToRules(list) {
  const rules = [];
  if (!Array.isArray(list)) return rules;
  for (const item of list) {
    if (typeof item === 'string') {
      const name = btcNormalize(item);
      if (name) rules.push({ kind: 'name', name, key: btcKey(name) });
    } else if (item && typeof item === 'object' && typeof item.pattern === 'string') {
      const target = ['channel', 'title', 'both'].includes(item.target) ? item.target : 'both';
      if (item.regex === false) {
        const name = btcNormalize(item.pattern);
        if (name) rules.push({ kind: 'name', name, key: btcKey(name) });
      } else {
        const parsed = btcParseRegex(item.pattern);
        if (parsed.regex) rules.push({ kind: 'regex', pattern: item.pattern, target, regex: parsed.regex });
      }
    }
  }
  return rules;
}

function btcRegexError(item) {
  if (!item || typeof item !== 'object' || typeof item.pattern !== 'string') return null;
  if (item.regex === false) return null;
  return btcParseRegex(item.pattern).error || null;
}

function btcFold(s) {
  return String(s || '').normalize('NFKC');
}

function btcMatchesRules(rules, channelName, title) {
  const key = btcKey(channelName);
  const foldedChannel = btcFold(channelName);
  const foldedTitle = btcFold(title);
  for (const r of rules) {
    if (r.kind === 'name') {
      if (r.key && (r.key === key || r.key === btcKey(foldedChannel))) return true;
    } else if (r.kind === 'regex') {
      const hitChannel = (r.target === 'channel' || r.target === 'both') && r.regex.test(foldedChannel);
      const hitTitle = (r.target === 'title' || r.target === 'both') && r.regex.test(foldedTitle);
      if (hitChannel || hitTitle) return true;
    }
  }
  return false;
}

function btcNormalize(name) {
  return String(name || '').replace(/\s+/g, ' ').trim();
}
function btcKey(name) {
  return btcNormalize(name).toLowerCase();
}

async function btcLoad() {
  const s = await chrome.storage.local.get(null);
  const user = s.selectors || {};
  const pick = (k) => {
    const v = user[k] && user[k].trim();
    if (v && v !== BTC_LEGACY_DEFAULT_SELECTORS[k]) return v;
    return BTC_DEFAULT_SELECTORS[k];
  };
  return {
    enabled: s.enabled !== false,
    mode: s.mode === 'whitelist' ? 'whitelist' : 'blacklist',
    blacklist: Array.isArray(s.blacklist) ? s.blacklist : [],
    whitelist: Array.isArray(s.whitelist) ? s.whitelist : [],
    blockMix: s.blockMix === true,
    blockCollab: s.blockCollab === true,
    selectors: {
      home: pick('home'),
      video: pick('video'),
      homeOuter: pick('homeOuter'),
      videoOuter: pick('videoOuter'),
      search: pick('search'),
      searchOuter: pick('searchOuter'),
      videowall: pick('videowall'),
      videowallOuter: pick('videowallOuter'),
      homeTitle: pick('homeTitle'),
      videoTitle: pick('videoTitle'),
      searchTitle: pick('searchTitle'),
      videowallTitle: pick('videowallTitle')
    }
  };
}
