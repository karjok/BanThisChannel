const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

const state = { cfg: null, channels: [], page: null, view: 'blacklist' };

// ---------- helpers ----------
async function refreshCfg() {
  state.cfg = await btcLoad();
}

function makeRow(name, buttons) {
  const li = document.createElement('li');
  const span = document.createElement('span');
  span.className = 'name';
  span.textContent = name;
  span.title = name;
  li.appendChild(span);
  buttons.forEach(({ label, cls, title, onClick }) => {
    const b = document.createElement('button');
    b.textContent = label;
    if (cls) b.className = cls;
    if (title) b.title = title;
    b.addEventListener('click', onClick);
    li.appendChild(b);
  });
  return li;
}

async function addTo(listKey, name) {
  const cur = state.cfg[listKey];
  if (cur.some((n) => btcKey(n) === btcKey(name))) return;
  await chrome.storage.local.set({ [listKey]: [...cur, btcNormalize(name)] });
}

async function removeFrom(listKey, name) {
  const next = state.cfg[listKey].filter((n) => btcKey(n) !== btcKey(name));
  await chrome.storage.local.set({ [listKey]: next });
}

// ---------- tabs ----------
$$('.tabs button').forEach((btn) =>
  btn.addEventListener('click', () => {
    $$('.tabs button').forEach((b) => b.classList.toggle('active', b === btn));
    $$('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + btn.dataset.tab));
    if (btn.dataset.tab === 'select') loadChannels();
  })
);

// ---------- Tab 1: Select Channel ----------
async function loadChannels() {
  const status = $('#selectStatus');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !tab.url.startsWith('https://www.youtube.com/')) {
    state.channels = [];
    status.textContent = 'Open a YouTube page (Home or Video) first.';
    renderSelect();
    return;
  }
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'BTC_GET_CHANNELS' });
    state.channels = res.channels || [];
    state.page = res.page;
    if (!res.page) status.textContent = 'This page is not Home or Video. Open the YouTube homepage or a video.';
  } catch (e) {
    state.channels = [];
    status.textContent = 'Not connected to the page. Refresh the YouTube tab and try again.';
  }
  renderSelect();
}

function renderSelect() {
  const cfg = state.cfg;
  const q = btcKey($('#selectSearch').value);
  const taken = new Set([...cfg.blacklist, ...cfg.whitelist].map(btcKey));
  const items = state.channels
    .filter((n) => !taken.has(btcKey(n)) && btcKey(n).includes(q))
    .sort((a, b) => a.localeCompare(b));

  const ul = $('#selectList');
  ul.textContent = '';
  items.forEach((name) =>
    ul.appendChild(
      makeRow(name, [
        { label: '🚫 Ban', cls: 'ban', title: 'Add to blacklist', onClick: () => addTo('blacklist', name) },
        { label: '✓ Allow', title: 'Add to whitelist', onClick: () => addTo('whitelist', name) }
      ])
    )
  );

  if (items.length) {
    $('#selectStatus').textContent = `${items.length} channel${items.length === 1 ? '' : 's'} detected`;
  } else if (state.page) {
    $('#selectStatus').textContent = state.channels.length
      ? 'No results.'
      : 'No channels detected yet. Try scrolling the page or check the selectors in the Config tab.';
  }
}

$('#selectSearch').addEventListener('input', renderSelect);
$('#refreshBtn').addEventListener('click', loadChannels);

// ---------- Tab 2: Lists ----------
$$('.segmented button').forEach((b) =>
  b.addEventListener('click', () => {
    state.view = b.dataset.view;
    renderList();
  })
);

function renderList() {
  const cfg = state.cfg;
  $$('.segmented button').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
  $('#countBlack').textContent = `(${cfg.blacklist.length})`;
  $('#countWhite').textContent = `(${cfg.whitelist.length})`;

  const q = btcKey($('#listSearch').value);
  const items = [...cfg[state.view]].filter((n) => btcKey(n).includes(q)).sort((a, b) => a.localeCompare(b));
  const ul = $('#listItems');
  ul.textContent = '';
  items.forEach((name) =>
    ul.appendChild(makeRow(name, [{ label: 'Remove', title: 'Remove from list', onClick: () => removeFrom(state.view, name) }]))
  );
}

$('#listSearch').addEventListener('input', renderList);
$('#manualAdd').addEventListener('click', addManual);
$('#manualName').addEventListener('keydown', (e) => e.key === 'Enter' && addManual());
async function addManual() {
  const v = btcNormalize($('#manualName').value);
  if (!v) return;
  await addTo(state.view, v);
  $('#manualName').value = '';
}

// ---------- Export / Import ----------
function ioFlash(msg, isErr) {
  const el = $('#ioStatus');
  el.textContent = msg;
  el.style.color = isErr ? 'var(--accent)' : 'var(--muted)';
}

function exportLists() {
  const data = {
    app: 'BanThisChannel',
    version: 1,
    exportedAt: new Date().toISOString(),
    blacklist: state.cfg.blacklist,
    whitelist: state.cfg.whitelist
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
  ioFlash(`Export: ${data.blacklist.length} blacklist, ${data.whitelist.length} whitelist`);
}

// Accepts: exported JSON, a JSON array of names, or text (one name per line).
// Plain arrays / text go into the currently open list (Blacklist/Whitelist).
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
    data = text.split(/\r?\n/).map(btcNormalize).filter(Boolean);
  }
  if (Array.isArray(data)) return { [state.view]: data };
  const out = {};
  ['blacklist', 'whitelist'].forEach((k) => {
    if (Array.isArray(data[k])) out[k] = data[k];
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
      const incoming = raw.filter((n) => typeof n === 'string').map(btcNormalize).filter(Boolean);
      const map = new Map();
      (replace ? [] : state.cfg[key]).forEach((n) => map.set(btcKey(n), n));
      const before = map.size;
      incoming.forEach((n) => { if (!map.has(btcKey(n))) map.set(btcKey(n), n); });
      update[key] = Array.from(map.values());
      report.push(replace ? `${key}: ${map.size} item(s)` : `${key}: +${map.size - before} new`);
    }
    await chrome.storage.local.set(update);
    ioFlash('Import successful — ' + report.join(', '));
  } catch (e) {
    ioFlash('Import failed: ' + e.message, true);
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

// ---------- Tab 3: Config ----------
async function renderConfig() {
  const s = await chrome.storage.local.get(['selectors']);
  const user = s.selectors || {};
  $('#cfgEnabled').checked = state.cfg.enabled;
  $$('input[name=mode]').forEach((r) => (r.checked = r.value === state.cfg.mode));
  [
    ['selHome', 'home'], ['selVideo', 'video'], ['selHomeOuter', 'homeOuter'], ['selVideoOuter', 'videoOuter'],
    ['selVideowall', 'videowall'], ['selVideowallOuter', 'videowallOuter']
  ].forEach(
    ([id, k]) => {
      const el = $('#' + id);
      el.value = user[k] || '';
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
  el.style.color = isErr ? 'var(--accent)' : 'var(--muted)';
  setTimeout(() => (el.textContent = ''), 2500);
}

$('#saveCfg').addEventListener('click', async () => {
  const selectors = {
    home: $('#selHome').value.trim(),
    video: $('#selVideo').value.trim(),
    homeOuter: $('#selHomeOuter').value.trim(),
    videoOuter: $('#selVideoOuter').value.trim(),
    videowall: $('#selVideowall').value.trim(),
    videowallOuter: $('#selVideowallOuter').value.trim()
  };
  for (const [k, v] of Object.entries(selectors)) {
    if (!v) continue;
    try { document.createDocumentFragment().querySelector(v); }
    catch (e) { return flash(`Invalid selector: "${k}"`, true); }
  }
  await chrome.storage.local.set({
    enabled: $('#cfgEnabled').checked,
    mode: $('input[name=mode]:checked').value,
    selectors
  });
  flash('Saved ✓');
});

$('#resetCfg').addEventListener('click', async () => {
  await chrome.storage.local.set({ selectors: {} });
  flash('Selectors reset to default');
});

// ---------- render semua ----------
function renderBadge() {
  $('#modeBadge').textContent = state.cfg.enabled ? state.cfg.mode : 'disabled';
}
async function renderAll() {
  await refreshCfg();
  renderBadge();
  renderSelect();
  renderList();
  updateWarn();
}

chrome.storage.onChanged.addListener(async () => {
  await renderAll();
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
