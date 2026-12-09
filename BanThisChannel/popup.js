const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

const state = { cfg: null, channels: [], page: null, view: 'blacklist' };

async function refreshCfg() {
  state.cfg = await btcLoad();
}

function entryLabel(item) {
  if (item && typeof item === 'object') {
    return { text: item.pattern || '', isRegex: item.regex !== false, error: btcRegexError(item) };
  }
  return { text: String(item || ''), isRegex: false, error: null };
}

function entryKey(item) {
  if (item && typeof item === 'object') return 'rx:' + (item.pattern || '') + ':' + (item.target || 'both');
  return 'name:' + btcKey(item);
}

function makeRow(display, buttons, item) {
  const { text, isRegex, error } = entryLabel(display);
  const li = document.createElement('li');
  const span = document.createElement('span');
  span.className = 'name' + (isRegex ? ' regex-entry' : '');
  span.textContent = capEntryText(text);
  span.title = text;
  li.appendChild(span);
  if (isRegex) {
    const badge = document.createElement('span');
    badge.className = 'badge-regex';
    badge.textContent = 'regex';
    badge.title = 'Matches: ' + ((item && item.target) || 'both');
    li.appendChild(badge);
  }
  if (error) {
    const badge = document.createElement('span');
    badge.className = 'badge-invalid';
    badge.textContent = 'invalid';
    badge.title = error;
    li.appendChild(badge);
  }
  buttons.forEach(({ label, cls, title, ariaLabel, onClick }) => {
    const b = document.createElement('button');
    b.textContent = label;
    if (cls) b.className = cls;
    if (title) b.title = title;
    if (ariaLabel) b.setAttribute('aria-label', ariaLabel);
    b.addEventListener('click', onClick);
    li.appendChild(b);
  });
  return li;
}

function emptyRow(text) {
  const li = document.createElement('li');
  li.className = 'empty';
  li.textContent = text;
  return li;
}

function capEntryText(text, max = 300) {
  const s = String(text || '');
  return s.length > max ? s.slice(0, max) + '…' : s;
}

async function addTo(listKey, name) {
  const cur = state.cfg[listKey];
  const entry = btcNormalize(name);
  if (!entry) return;
  if (cur.some((n) => entryKey(n) === entryKey(entry))) return;
  await chrome.storage.local.set({ [listKey]: [...cur, entry] });
}

async function addRegexTo(listKey, pattern, target) {
  const p = String(pattern || '').trim();
  if (!p) return;
  const parsed = btcParseRegex(p);
  if (parsed.error) throw new Error('Invalid regex: ' + parsed.error);
  const cur = state.cfg[listKey];
  const entry = { pattern: p, regex: true, target: target || 'both' };
  if (cur.some((n) => entryKey(n) === entryKey(entry))) return;
  await chrome.storage.local.set({ [listKey]: [...cur, entry] });
}

async function removeFrom(listKey, item) {
  const k = entryKey(item);
  const next = state.cfg[listKey].filter((n) => entryKey(n) !== k);
  await chrome.storage.local.set({ [listKey]: next });
}

function activateTab(btn, focus) {
  $$('.tabs button').forEach((b) => {
    const on = b === btn;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  $$('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + btn.dataset.tab));
  if (btn.dataset.tab === 'select') loadChannels();
  if (focus) btn.focus();
}
$$('.tabs button').forEach((btn) => btn.addEventListener('click', () => activateTab(btn, false)));
$('.tabs').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
  const btns = [...$$('.tabs button')];
  const i = btns.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  const next =
    e.key === 'Home' ? btns[0]
    : e.key === 'End' ? btns[btns.length - 1]
    : btns[(i + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length];
  activateTab(next, true);
});

async function loadChannels() {
  const status = $('#selectStatus');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !tab.url.startsWith('https://www.youtube.com/')) {
    state.channels = [];
    state.page = null;
    setStatus(status, 'Open a YouTube page (Home, Video, or Search) first.');
    renderSelect();
    return;
  }
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'BTC_GET_CHANNELS' });
    state.channels = res.channels || [];
    state.page = res.page;
    if (!res.page) setStatus(status, 'This page is not Home, Video, or Search. Open the YouTube homepage, a video, or search results.');
  } catch (e) {
    state.channels = [];
    state.page = null;
    setStatus(status, 'Not connected to the page. Refresh the YouTube tab and try again.');
  }
  renderSelect();
}

function sameItems(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function renderSelect() {
  const cfg = state.cfg;
  const q = btcKey($('#selectSearch').value);
  const taken = new Set([...cfg.blacklist, ...cfg.whitelist].map((n) => btcKey(entryLabel(n).text)));
  const items = state.channels
    .filter((n) => !taken.has(btcKey(n)) && btcKey(n).includes(q))
    .sort((a, b) => a.localeCompare(b));

  if (state._selectItemsCache && sameItems(state._selectItemsCache, items)) {
    if (items.length) {
      setStatus($('#selectStatus'), `${new Intl.NumberFormat().format(items.length)} channel${items.length === 1 ? '' : 's'} detected`);
    }
    return;
  }
  state._selectItemsCache = items;

  const ul = $('#selectList');
  const prevY = ul.scrollTop;
  const prevFocus = document.activeElement && ul.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
  ul.textContent = '';
  items.forEach((name) =>
    ul.appendChild(
      makeRow(name, [
        { label: '🚫 Ban', cls: 'ban', title: 'Add to blacklist', ariaLabel: `Ban ${name}`, onClick: () => addTo('blacklist', name) },
        { label: '✓ Allow', cls: 'allow', title: 'Add to whitelist', ariaLabel: `Allow ${name}`, onClick: () => addTo('whitelist', name) }
      ])
    )
  );
  if (!items.length && state.page && state.channels.length) ul.appendChild(emptyRow('No channels match your search.'));
  else if (!items.length && state.page) ul.appendChild(emptyRow('No channels detected yet. Scroll the page, then refresh.'));
  ul.scrollTop = prevY;
  if (prevFocus) {
    const btn = ul.querySelector(`button[aria-label="${CSS.escape(prevFocus)}"]`);
    if (btn) btn.focus({ preventScroll: true });
  }

  if (items.length) {
    setStatus($('#selectStatus'), `${new Intl.NumberFormat().format(items.length)} channel${items.length === 1 ? '' : 's'} detected`);
  } else if (state.page) {
    setStatus($('#selectStatus'), state.channels.length
      ? 'No channels match your search.'
      : 'No channels detected yet. Try scrolling the page or check the selectors in the Config tab.');
  }
}

$('#selectSearch').addEventListener('input', renderSelect);
$('#refreshBtn').addEventListener('click', loadChannels);

$$('.segmented button').forEach((b) =>
  b.addEventListener('click', () => {
    state.view = b.dataset.view;
    renderList();
  })
);

function renderList() {
  const cfg = state.cfg;
  $$('.segmented button').forEach((b) => {
    const on = b.dataset.view === state.view;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  $('#countBlack').textContent = `(${new Intl.NumberFormat().format(cfg.blacklist.length)})`;
  $('#countWhite').textContent = `(${new Intl.NumberFormat().format(cfg.whitelist.length)})`;

  const q = btcKey($('#listSearch').value);
  const items = [...cfg[state.view]]
    .filter((n) => btcKey(entryLabel(n).text).includes(q))
    .sort((a, b) => entryLabel(a).text.localeCompare(entryLabel(b).text));
  const ul = $('#listItems');
  const cacheKey = state.view + '|' + q + '|' + items.map(entryKey).join('\n');
  if (state._listCacheKey === cacheKey) return;
  state._listCacheKey = cacheKey;
  const prevY = ul.scrollTop;
  const prevFocus = document.activeElement && ul.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
  ul.textContent = '';
  items.forEach((item) =>
    ul.appendChild(makeRow(item, [{ label: 'Remove', title: 'Remove from list', ariaLabel: `Remove ${entryLabel(item).text} from ${state.view}`, onClick: () => removeFrom(state.view, item) }], item))
  );
  if (!items.length) {
    ul.appendChild(emptyRow(q ? 'No entries match your search.' : (state.view === 'whitelist' ? 'Whitelist is empty. Nothing is allowed through yet.' : 'Nothing banned yet. Add a channel above, or use Select Channel.')));
  }
  ul.scrollTop = prevY;
  if (prevFocus) {
    const btn = ul.querySelector(`button[aria-label="${CSS.escape(prevFocus)}"]`);
    if (btn) btn.focus({ preventScroll: true });
  }
}

$('#listSearch').addEventListener('input', renderList);
$('#manualRegex').addEventListener('change', (e) => {
  $('#manualTarget').disabled = !e.target.checked;
});
$('#manualAdd').addEventListener('click', addManual);
$('#manualName').addEventListener('keydown', (e) => e.key === 'Enter' && addManual());
async function addManual() {
  const v = $('#manualName').value.trim();
  if (!v) return;
  try {
    if ($('#manualRegex').checked) {
      await addRegexTo(state.view, v, $('#manualTarget').value);
    } else {
      await addTo(state.view, v);
    }
    $('#manualName').value = '';
  } catch (e) {
    ioFlash(e.message + ' Check the pattern and try again.', true);
  }
}

function ioFlash(msg, isErr) {
  const el = $('#ioStatus');
  el.textContent = msg;
  el.classList.toggle('is-error', !!isErr);
}

function exportLists() {
  const data = {
    app: 'BanThisChannel',
    version: 1,
    exportedAt: new Date().toISOString(),
    blacklist: state.cfg.blacklist,
    whitelist: state.cfg.whitelist,
    blockMix: state.cfg.blockMix,
    blockCollab: state.cfg.blockCollab
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `banthischannel-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  ioFlash(`Exported ${new Intl.NumberFormat().format(data.blacklist.length)} blacklist and ${new Intl.NumberFormat().format(data.whitelist.length)} whitelist entr${data.blacklist.length + data.whitelist.length === 1 ? 'y' : 'ies'}.`);
}

function normalizeImportEntry(item) {
  if (typeof item === 'string') {
    const s = btcNormalize(item);
    if (!s) return null;
    if (/^\/.+\/[a-z]*$/s.test(s)) {
      const p = btcParseRegex(s);
      return p.error ? s : { pattern: s, regex: true, target: 'both' };
    }
    return s;
  }
  if (item && typeof item === 'object' && typeof item.pattern === 'string' && item.pattern.trim()) {
    return { pattern: item.pattern.trim(), regex: item.regex !== false, target: ['channel', 'title', 'both'].includes(item.target) ? item.target : 'both' };
  }
  return null;
}

function parseImport(text) {
  text = String(text || '').trim();
  if (!text) throw new Error('Empty data');
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    data = null;
  }
  if (data === null || typeof data !== 'object') {
    data = text.split(/\r?\n/).map(normalizeImportEntry).filter(Boolean);
  }
  if (Array.isArray(data)) return { [state.view]: data.map(normalizeImportEntry).filter(Boolean) };
  const out = {};
  ['blacklist', 'whitelist'].forEach((k) => {
    if (Array.isArray(data[k])) out[k] = data[k].map(normalizeImportEntry).filter(Boolean);
  });
  if (!Object.keys(out).length) throw new Error('Unrecognized format (no blacklist/whitelist found)');
  return out;
}

async function applyImport(text) {
  try {
    const parsed = parseImport(text);
    const replace = $('#importReplace').checked;
    const update = {};
    const report = [];
    for (const [key, raw] of Object.entries(parsed)) {
      const incoming = raw.map(normalizeImportEntry).filter(Boolean);
      const map = new Map();
      (replace ? [] : state.cfg[key]).forEach((n) => map.set(entryKey(n), n));
      const before = map.size;
      incoming.forEach((n) => { if (!map.has(entryKey(n))) map.set(entryKey(n), n); });
      update[key] = Array.from(map.values());
      report.push(replace ? `${key}: ${new Intl.NumberFormat().format(map.size)} entries` : `${key}: +${new Intl.NumberFormat().format(map.size - before)} new`);
    }
    await chrome.storage.local.set(update);
    ioFlash('Import complete: ' + report.join(', ') + '.');
  } catch (e) {
    ioFlash('Import failed: ' + e.message + '. Nothing was changed.', true);
  }
}

$('#exportBtn').addEventListener('click', exportLists);
$('#importBtn').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  applyImport(await file.text());
});
$('#importTextBtn').addEventListener('click', async () => {
  await applyImport($('#importText').value);
  $('#importText').value = '';
});

async function renderConfig() {
  const s = await chrome.storage.local.get(['selectors']);
  const user = s.selectors || {};
  $('#cfgEnabled').checked = state.cfg.enabled;
  $('#cfgBlockMix').checked = state.cfg.blockMix === true;
  $('#cfgBlockCollab').checked = state.cfg.blockCollab === true;
  $$('input[name=mode]').forEach((r) => (r.checked = r.value === state.cfg.mode));
  [
    ['selHome', 'home'], ['selVideo', 'video'], ['selHomeOuter', 'homeOuter'], ['selVideoOuter', 'videoOuter'],
    ['selVideowall', 'videowall'], ['selVideowallOuter', 'videowallOuter'],
    ['selSearch', 'search'], ['selSearchOuter', 'searchOuter']
  ].forEach(
    ([id, k]) => {
      const el = $('#' + id);
      el.value = user[k] && user[k] !== BTC_LEGACY_DEFAULT_SELECTORS[k] ? user[k] : '';
      el.placeholder = BTC_DEFAULT_SELECTORS[k];
    }
  );
  updateWarn();
}

function updateWarn() {
  const mode = ($('input[name=mode]:checked') || {}).value;
  $('#whitelistWarn').hidden = !(mode === 'whitelist' && state.cfg.whitelist.length === 0);
}
$$('input[name=mode]').forEach((r) => r.addEventListener('change', updateWarn));

function flash(msg, isErr) {
  const el = $('#cfgStatus');
  el.textContent = msg;
  el.classList.toggle('is-error', !!isErr);
  clearTimeout(flash._t);
  flash._t = setTimeout(() => (el.textContent = ''), 2500);
}

$('#saveCfg').addEventListener('click', async () => {
  const selectors = {
    home: $('#selHome').value.trim(),
    video: $('#selVideo').value.trim(),
    homeOuter: $('#selHomeOuter').value.trim(),
    videoOuter: $('#selVideoOuter').value.trim(),
    videowall: $('#selVideowall').value.trim(),
    videowallOuter: $('#selVideowallOuter').value.trim(),
    search: $('#selSearch').value.trim(),
    searchOuter: $('#selSearchOuter').value.trim()
  };
  for (const [k, v] of Object.entries(selectors)) {
    if (!v) continue;
    try { document.createDocumentFragment().querySelector(v); }
    catch (e) { flash(`Invalid selector: "${k}". Check it and try again.`, true); return; }
  }
  await chrome.storage.local.set({
    enabled: $('#cfgEnabled').checked,
    mode: $('input[name=mode]:checked')?.value || state.cfg.mode,
    blockMix: $('#cfgBlockMix').checked,
    blockCollab: $('#cfgBlockCollab').checked,
    selectors
  });
  await renderConfig();
  flash('Saved ✓');
});

$('#resetCfg').addEventListener('click', async () => {
  await chrome.storage.local.set({ selectors: {} });
  await renderConfig();
  flash('Selectors reset to default');
});

function renderBadge() {
  const badge = $('#modeBadge');
  const mode = state.cfg.enabled ? state.cfg.mode : 'disabled';
  badge.textContent = mode;
  badge.className = 'badge mode-' + mode;
}

function setStatus(el, text) {
  if (el.textContent !== text) el.textContent = text;
}
function configDirty() {
  if (!$('#tab-config').classList.contains('active')) return false;
  if (document.activeElement && $('#tab-config').contains(document.activeElement)) return true;
  const s = configSnapshot();
  return s.enabled !== state.cfg.enabled || s.mode !== state.cfg.mode || s.blockMix !== state.cfg.blockMix || s.blockCollab !== state.cfg.blockCollab;
}
function configSnapshot() {
  return {
    enabled: $('#cfgEnabled').checked,
    mode: ($('input[name=mode]:checked') || {}).value || state.cfg.mode,
    blockMix: $('#cfgBlockMix').checked,
    blockCollab: $('#cfgBlockCollab').checked
  };
}
chrome.storage.onChanged.addListener(async () => {
  await refreshCfg();
  renderBadge();
  renderSelect();
  renderList();
  if (!configDirty()) await renderConfig();
  else updateWarn();
});

(async () => {
  await refreshCfg();
  state.view = state.cfg.mode;
  renderBadge();
  renderList();
  await renderConfig();
  await loadChannels();
  setInterval(() => {
    if ($('#tab-select').classList.contains('active')) loadChannels();
  }, 2500);
})();
