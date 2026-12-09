<div align="center">

<img src="BanThisChannel/icons/banner.png" alt="BanThisChannel" width="480">

# BanThisChannel

**Filter out YouTube channels you don't want to see — right from the homepage and the suggestions.**

![Manifest](https://img.shields.io/badge/Manifest-V3-d93025?style=flat-square)
![Chrome](https://img.shields.io/badge/Chrome-Extension-4285F4?style=flat-square&logo=googlechrome&logoColor=white)
![Version](https://img.shields.io/badge/version-1.0.0-blue?style=flat-square)

</div>

---

## What is this?

**BanThisChannel** is a browser extension (Chrome/Edge, Manifest V3) that hides videos from channels you don't care about on YouTube. It reads the channel name on each video card and removes the whole card from the page.

There are two ways to use it:

- **Blacklist** — show everything except the channels on your ban list.
- **Whitelist** — show *only* the channels on your allow list.

Everything is stored locally in your browser (`chrome.storage.local`). Nothing gets sent anywhere — no server, no telemetry, no account.

## Features

| Feature | What it does |
| --- | --- |
| **Select Channel tab** | Detects the channels currently visible on the active page so you can ban/allow them with one click. No typing needed. |
| **Blacklist & Whitelist** | Two separate lists, each with search and a manual "add by name" box. |
| **Regex filters** | Tick **Regular expression**, choose channel / title / both, and enter a pattern like `/shorts|#shorts/i`. Works in both lists. |
| **Hide Mix & collaborations** | Optionally hides auto-generated Mix radio playlists and multi-channel (collaborative) videos (off by default). Detection is structural, so it works in any UI language. |
| **Homepage filtering** | Removes videos from listed channels on the YouTube homepage feed. |
| **Search results** | Removes listed channels / regex-matched titles from `ytd-video-renderer` search cards. |
| **Video page suggestions** | Removes listed channels from the sidebar recommendations on a watch page. |
| **End screen / fullscreen suggestions** | Removes listed channels from the in-player videowall (the grid shown when a video ends or is paused). |
| **SPA aware** | Rescans automatically on YouTube navigation (`yt-navigate-finish`) and on DOM changes (`MutationObserver`), with a small debounce so it doesn't thrash. |
| **Custom CSS selectors** | If YouTube changes its DOM, you can override the selectors in the Config tab instead of waiting for an update. |
| **Export / Import** | Back up both lists to JSON, or import from a JSON file, a TXT file, or pasted text. Merge or replace. |
| **Manual add** | Add a channel by name if it isn't on the current page. |
| **Enable / disable toggle** | Turn filtering off without deleting your lists. |
| **Dark mode** | The popup follows your system theme automatically. |
| **Local-only** | Uses only the `storage` permission plus access to `https://www.youtube.com/*`. |

## Install

### From source (unpacked)

There's no build step — the extension runs straight from the source files.

1. Clone the repo:
   ```bash
   git clone https://github.com/karjok/BanThisChannel.git
   ```
2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and pick the `BanThisChannel` folder inside the cloned folder — the one that contains `manifest.json`.
5. Open YouTube, click the extension icon, and start adding channels.

> After installing, refresh any YouTube tab that was already open so the content script can load.

## Usage

The popup has three tabs: **Select Channel**, **Lists**, and **Config**. The badge in the top-right shows the current mode (`blacklist`, `whitelist`, or `disabled`).

### 1. Select Channel

This is the fast way to build your lists.

1. Open the YouTube homepage or a watch page.
2. Open the popup and go to **Select Channel**.
3. It shows the channels it can see on that page, with a search box and a refresh button.
4. Hit **🚫 Ban** to add a channel to the blacklist, or **✓ Allow** to add it to the whitelist.
5. Channels that are already on either list are hidden from this view, so you won't add duplicates.

Notes:

- It only works on the homepage and watch pages. Other pages show a message telling you to open one of those.
- If it says "Not connected to the page", just refresh the YouTube tab.
- The tab auto-refreshes its channel list every 2.5 seconds while it's open, so scrolling the page then reopening/keeping the popup open will pick up more channels.

### 2. Lists

Here's where you manage what's actually blocked or allowed.

- **Segmented switch** at the top toggles between **Blacklist** and **Whitelist**, with a live count for each.
- **Search** filters the currently open list.
- **Manual add** takes a channel name and adds it to the currently open list. Press Enter or click **Add**. Names are whitespace-normalized and matched case-insensitively, so `Some  Channel` and `some channel` are the same entry.
- **Regex add** — tick **Regular expression**, pick what it matches (channel name, video title, or both) and enter a pattern. `pattern`, `/pattern/` and `/pattern/flags` are accepted; bare patterns are case-insensitive, `/…/flags` uses the given flags (`g`/`y` are dropped). Examples: `/shorts|#shorts/i`, `^AURA.*(music|song)$`, `playlist`. In blacklist mode a match hides the video; in whitelist mode only matching videos/channel names are kept. Invalid patterns are flagged in the list and skipped while filtering.
- **Remove** deletes an entry from the currently open list.

Matching is by displayed channel name, not by channel ID. Two different channels with the same display name can't be told apart.

### 3. Config

This tab controls how the extension behaves and where it looks.

- **Enable extension** — the master switch. When off, nothing is removed but your lists stay intact.
- **Mode**
  - **Blacklist** — show everything except channels in the blacklist.
  - **Whitelist** — show only channels in the whitelist.
  - There's a warning if you pick whitelist with an empty whitelist, because that means *every* video gets removed.

#### Auto-remove

- **Hide "Mix" radio playlists and playlist cards** — removes auto-generated Mix cards and playlist cards everywhere (home feed, watch suggestions, search results). Detection is structural and so language-independent: a radio link (`list=RD…` / `start_radio=1`), a stacked/collection thumbnail (`yt-collection-thumbnail-view-model`), or `data-is-mix` on end-screen stills. The localized Mix badge word is only a fallback. It also hides the music track shelf shown in a watch page's description by default; with this toggle off, individual tracks there are still filtered by your blacklist/whitelist (track title + artist name).
- **Hide collaborative videos** — removes videos credited to more than one channel (detected by counting channel spans in the card's first metadata row, so the localized "and …" wording doesn't matter).

#### Selectors

YouTube's DOM changes from time to time, so the extension lets you point it at the right elements yourself. Each field is optional — leave it empty and the built-in default is used.

| Field | Purpose |
| --- | --- |
| **Channel name — Home** | Selector for the channel-name text on homepage cards. |
| **Channel name — Video page suggestions** | Selector for the channel-name text on sidebar suggestions. |
| **Outer element (removed) — Home** | The card element that gets removed from the homepage. |
| **Outer element (removed) — Video page suggestions** | The card element that gets removed from the sidebar. |
| **Channel name — Fullscreen suggestions (end screen)** | Selector for the channel name in the in-player videowall. |
| **Outer element (removed) — Fullscreen suggestions** | The videowall element that gets removed. |

How to find a selector:

1. Right-click the channel name on YouTube → **Inspect**.
2. In DevTools, right-click the highlighted node → **Copy** → **Copy selector**.
3. Paste it into the matching field.

The video-page and end-screen name selectors also strip the extra metadata (like `• 1.2M views`) before matching, so you only need the part that contains the channel name.

Buttons:

- **Save** — validates the selectors first and refuses to save an invalid one, then applies the settings.
- **Reset selectors** — clears your overrides and goes back to the defaults.

## Export & Import

Both lists can be backed up and restored from the **Lists** tab.

### Export

Click **⬇ Export**. It downloads a JSON file named `banthischannel-YYYY-MM-DD.json` containing:

```json
{
  "app": "BanThisChannel",
  "version": 1,
  "exportedAt": "2026-10-19T00:00:00.000Z",
  "blacklist": ["Channel A", "Channel B"],
  "whitelist": ["Channel C"]
}
```

A status line confirms how many entries were exported from each list.

### Import

Click **⬆ Import** to pick a `.json` or `.txt` file, or use **Import from text (paste)** to paste data directly. Accepted formats:

- The exported JSON object above (reads `blacklist` and `whitelist`).
- A plain JSON array of names — goes into the currently open list.
- Plain text, one channel name per line — also goes into the currently open list.

Behavior:

- **Merge** (default) — adds only entries that aren't already there, case-insensitively. The status line reports how many new items were added per list.
- **Replace existing lists** (checkbox) — wipes the target lists and uses the imported data instead.
- Blank lines and duplicate names are cleaned up automatically.
- If the format isn't recognized, you get an error message instead of a silent failure.

## Pros & Cons

### ✅ Pros

- **Lightweight, zero dependencies** — plain HTML/CSS/JS, no build tools, no npm install.
- **Private by design** — lists live in local storage; no accounts, no tracking.
- **Two modes** — blacklist for trimming your feed, whitelist for a strictly curated one.
- **One-click channel detection** — no need to copy names by hand.
- **Resilient to DOM changes** — selectors are user-configurable, so a YouTube redesign doesn't necessarily break you.
- **Easy backups** — JSON export/import with merge or replace.
- **Clean popup** — tabs, search, counts, dark mode.

### ⚠️ Cons

- **Selector-dependent** — if YouTube changes its markup, filtering can stop working until the selectors are updated.
- **Name-based matching** — same-name channels can't be distinguished, and renamed channels won't match old entries.
- **Home, watch, and search pages only** — channel pages and Shorts aren't filtered explicitly.
- **Needs a refresh** — already-open YouTube tabs must be reloaded after install.
- **Not on the Web Store** — you have to load it as an unpacked extension.
- **Empty whitelist removes everything** — the UI warns you, but it's still worth knowing.

## Contributing

Contributions are welcome — bug reports, selector fixes, and new features alike.

1. Fork the repo.
2. Create a branch: `git checkout -b feat/your-feature`.
3. Commit your changes: `git commit -m "feat: short description"`.
4. Push: `git push origin feat/your-feature`.
5. Open a Pull Request with a short explanation and screenshots if relevant.

When reporting a bug, please include:

- browser and version,
- steps to reproduce,
- which YouTube page is affected,
- a screenshot of the popup / DevTools if you have one.

## Acknowledge

Built by [**Me**](https://github.com/karjok), with **Claude** (Anthropic) helping out on the design, code, and docs.

Thanks also to the open-source community and the Chrome extension ecosystem for making projects like this easy to put together.

---

<div align="center">
<sub>Made for a calmer watch experience. 🚫📺</sub>
</div>
