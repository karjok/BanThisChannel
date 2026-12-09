# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

General public audience: individual YouTube viewers on desktop Chrome/Edge who want to trim their own feed. The user installs the extension for themselves, manages their own blacklist/whitelist, and does the job in the popup while browsing YouTube — typically from the homepage or a watch page — in seconds, without typing channel names by hand when the channels are already visible on the page.

## Product Purpose

BanThisChannel filters out YouTube videos from channels the user does not want to see, directly on the YouTube homepage and in watch-page/end-screen suggestions. It gives the user two ways to control the feed:

- **Blacklist** — show everything except the channels on the ban list.
- **Whitelist** — show only the channels on the allow list.

Success means a calmer, more curated watch experience: channels the user dislikes stop appearing in home/suggestion surfaces, without the user having to manually skip them every session. Turning filtering off (the master enable/disable toggle) must never destroy the user's lists.

## Positioning

A local-only, no-account content filter for YouTube, built as a small Manifest V3 extension with no build step and no backend. Its meaningfully different mechanism is the combination of:

- One-click channel detection from the currently visible page (Select Channel tab), so listing a channel needs no typing or copying.
- Two opposite list modes (blacklist and whitelist) plus regex entries matched against channel name and/or video title.
- Storage entirely in `chrome.storage.local`: no server, no telemetry, no account, and only the `storage` permission plus `https://www.youtube.com/*` host access.
- Language-independent structural detection for auto-generated Mix radio playlists, playlist collection cards, playlist results, and multi-channel collaborative videos (radio link, stacked/collection thumbnail, multiple channel spans), so it works in any YouTube UI language. The description track shelf is hidden wholesale by the same toggle, or filtered per-track by list rules when the toggle is off.
- User-overridable CSS selectors in the Config tab, so a YouTube DOM change does not require waiting for an extension update.

## Operating Context

- Installed unpacked from source: clone the repo, enable Developer mode in `chrome://extensions` (or `edge://extensions`), Load unpacked on the `BanThisChannel` folder containing `manifest.json`. No build step, no npm install.
- Used alongside an open YouTube tab: the popup's Select Channel tab reads channels visible on the active homepage or watch page, auto-refreshing every 2.5 seconds while open. Other YouTube pages are not supported by that tab.
- Filtering runs in a content script on `https://www.youtube.com/*` at `document_idle`, rescanning on YouTube SPA navigation (`yt-navigate-finish`) and DOM mutations (`MutationObserver`, debounced).
- Already-open YouTube tabs must be refreshed after install for the content script to load.
- Lists persist across sessions in local browser storage and can be backed up/restored via JSON/TXT export-import (merge by default, optional replace).

## Capabilities and Constraints

Confirmed capabilities:

- Select Channel tab: detects channels visible on the current homepage/watch page; one-click Ban (🚫) / Allow (✓); search box and refresh; channels already on either list are hidden from the view to prevent duplicates.
- Lists tab: blacklist/whitelist segmented switch with live counts; search within the open list; manual add by name (whitespace-normalized, case-insensitive matching); regex add (regular-expression toggle, target channel/title/both, `pattern`, `/pattern/`, `/pattern/flags` accepted; `g`/`y` flags dropped); remove entries; export to `banthischannel-YYYY-MM-DD.json`; import from JSON file, TXT file, or pasted text (merge or replace).
- Config tab: Enable extension master switch; mode (blacklist/whitelist) with an empty-whitelist warning; Auto-remove toggles for Mix radio playlists/playlist cards and collaborative videos; six optional custom CSS selector overrides (channel name and outer/removable element for Home, video-page suggestions, and fullscreen/end-screen suggestions) with validation on save and a reset-to-defaults button.
- Filtering surfaces: homepage feed, watch-page sidebar suggestions, and in-player end-screen/fullscreen videowall.
- Popup chrome: mode badge (`blacklist` / `whitelist` / `disabled`), system-following dark mode.

Confirmed constraints (decisions and limits future work must preserve):

- Matching is by displayed channel name, not channel ID: two different channels with the same display name cannot be told apart, and a renamed channel will not match old entries.
- Not on the Web Store: distribution is load-unpacked from source; no public listing, account, sync service, telemetry, or monetization exists or is committed to.
- Selector-dependent: if YouTube changes its markup, filtering can stop until built-in defaults or user overrides are updated.
- Home and watch pages only: search results, channel pages, and Shorts are not filtered explicitly.
- Whitelist mode with an empty whitelist removes every video (the UI warns about this).

## Brand Commitments

- Product name: **BanThisChannel** (Chrome/Edge Manifest V3 extension, version 1.1.0 in `BanThisChannel/manifest.json`).
- Assets of record: `BanThisChannel/icons/banner.png` (popup header/README banner) and `icon16/32/48/128.png`.
- Author credit in the popup footer and README: "Developed by Me (github.com/karjok), assisted by Claude."
- No other brand, voice, logo, or pricing/licensing commitments are established; do not invent them.

## Evidence on Hand

- `README.md` at the repo root: features, install/usage, export format, pros/cons — the canonical product description.
- Source of truth for behavior: `BanThisChannel/manifest.json`, `popup.html`, `popup.css`, `popup.js`, `content.js`, `defaults.js`.
- Absences future work must not fabricate: no testimonials, customers, benchmarks, press, Web Store listing, analytics, accounts, or usage statistics exist.

## Product Principles

1. **Private by default.** Lists live only in the user's browser; never add a server, account, or telemetry requirement to use the filter.
2. **Fast to curate.** Prefer one-click detection from the visible page over manual typing; banning/allowing a channel should take one click in context.
3. **User stays in control.** Two modes, a master off-switch that preserves lists, regex entries, and selector overrides — the user can always trim, widen, or undo.
4. **Resilient to YouTube changes.** Structural, language-independent detection and user-overridable selectors over fragile text/DOM assumptions.
5. **Small and dependency-free.** Plain HTML/CSS/JS with no build step; keep install-from-source simple.
