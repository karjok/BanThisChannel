// Shared by the content script and the popup.
// How to find a selector: right-click the channel name element > Inspect > right-click the node > Copy > Copy selector.
const BTC_DEFAULT_SELECTORS = {
  home:
    '#content > yt-lockup-view-model > div > div > yt-lockup-metadata-view-model > div.ytLockupMetadataViewModelTextContainer > div > yt-content-metadata-view-model > div > span:nth-child(1) > span > a',
  // ":nth-child(1)" on yt-lockup-view-model was removed so every item matches, not only the first.
  video:
    '#contents > yt-lockup-view-model > div > div > yt-lockup-metadata-view-model > div.ytLockupMetadataViewModelTextContainer > div > yt-content-metadata-view-model > div:nth-child(1) > span.ytAttributedStringHost.ytContentMetadataViewModelMetadataText.ytContentMetadataViewModelMetadataTextLastPart.ytAttributedStringWhiteSpacePreWrap.ytAttributedStringLinkInheritColor',
  homeOuter: '[items-per-row="3"]',
  videoOuter: '[class="ytd-item-section-renderer lockup ytLockupViewModelWrapper"]',
  // Suggestions inside the player (end screen / fullscreen when paused or finished)
  videowall: '[class="ytp-modern-videowall-still-info-author"]',
  videowallOuter: '[class="ytp-modern-videowall-still ytp-suggestion-set"]'
};

function btcNormalize(name) {
  return String(name || '').replace(/\s+/g, ' ').trim();
}
function btcKey(name) {
  return btcNormalize(name).toLowerCase();
}

// Reads config from storage; an empty selector falls back to the default.
async function btcLoad() {
  const s = await chrome.storage.local.get(null);
  const user = s.selectors || {};
  const pick = (k) => (user[k] && user[k].trim()) || BTC_DEFAULT_SELECTORS[k];
  return {
    enabled: s.enabled !== false,
    mode: s.mode === 'whitelist' ? 'whitelist' : 'blacklist',
    blacklist: Array.isArray(s.blacklist) ? s.blacklist : [],
    whitelist: Array.isArray(s.whitelist) ? s.whitelist : [],
    selectors: {
      home: pick('home'),
      video: pick('video'),
      homeOuter: pick('homeOuter'),
      videoOuter: pick('videoOuter'),
      videowall: pick('videowall'),
      videowallOuter: pick('videowallOuter')
    }
  };
}
