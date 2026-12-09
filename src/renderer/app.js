import { h, setupTooltip, resetTips } from './util.js';
import { renderLive } from './views/live.js';
import { renderBuilder } from './views/builder.js';
import { renderChampions, renderTraits, renderItems, renderAugments } from './views/lookup.js';
import { renderMeta } from './views/meta.js';
import { renderHistory } from './views/history.js';
import { renderSettings } from './views/settings.js';

const api = window.tft;
const mode = api.mode;
document.body.classList.add(`mode-${mode}`);

const TABS = [
  { id: 'live', label: 'Trận đấu', render: renderLive, noData: true },
  { id: 'meta', label: 'Đội hình', render: renderMeta },
  { id: 'builder', label: 'Xếp đội', render: renderBuilder },
  { id: 'champions', label: 'Tướng', render: renderChampions },
  { id: 'traits', label: 'Tộc/Hệ', render: renderTraits },
  { id: 'items', label: 'Trang bị', render: renderItems },
  { id: 'augments', label: 'Lõi', render: renderAugments },
  { id: 'history', label: 'Lịch sử', render: renderHistory, main: true },
  { id: 'settings', label: 'Cài đặt', render: renderSettings, main: true, noSearch: true, noData: true },
];

const ctx = {
  api,
  mode,
  data: null,
  set: null,
  settings: null,
  state: null,
  query: '',
  tab: localStorage.getItem(`tab:${mode}`) || 'live',
  cache: {},
  rerender: () => render(),
  setTab: (id) => setTab(id),
  reloadData: (force) => loadData(force),
};

const $ = (id) => document.getElementById(id);

function visibleTabs() {
  return TABS.filter((t) => mode === 'main' || !t.main);
}

function renderTabs() {
  const nav = $('tabs');
  nav.replaceChildren(
    ...visibleTabs().map((t) =>
      h('button', { class: t.id === ctx.tab ? 'tab active' : 'tab', onclick: () => setTab(t.id) }, t.label),
    ),
  );
}

function setTab(id) {
  if (!visibleTabs().some((t) => t.id === id)) id = 'live';
  ctx.tab = id;
  localStorage.setItem(`tab:${mode}`, id);
  renderTabs();
  render();
}

let dismissedUpdate = null;
function renderUpdateBanner(s) {
  const el = $('update-banner');
  const key = s && `${s.state}:${s.latest}`;
  const show = s && ['downloading', 'extracting', 'ready'].includes(s.state) && dismissedUpdate !== key;
  el.classList.toggle('hidden', !show);
  if (!show) return;
  const pct = s.state === 'downloading' ? s.progress : 100;
  const text = {
    downloading: `Có bản mới ${s.latest}, đang tải${pct != null ? ` ${pct}%` : '…'}`,
    extracting: `Đang chuẩn bị bản ${s.latest}…`,
    ready: `Bản ${s.latest} đã sẵn sàng. Khởi động lại để cập nhật.`,
  }[s.state];
  el.replaceChildren(
    h('span', { class: 'grow' }, text),
    s.state === 'ready' ? h('button', { class: 'primary', onclick: () => api.installUpdate() }, 'Khởi động lại') : null,
    s.state === 'ready' ? h('button', { onclick: () => { dismissedUpdate = key; renderUpdateBanner(s); } }, 'Để sau') : null,
    h('div', { class: 'update-progress' }, h('div', { style: { width: `${pct || 0}%` } })),
  );
}

function renderStatus() {
  const el = $('status');
  const s = ctx.state;
  if (!s || !s.connected) {
    el.className = 'status off';
    el.textContent = 'Chưa kết nối Client';
  } else if (s.inGame) {
    el.className = 'status ingame';
    el.textContent = 'Trong trận';
  } else {
    el.className = 'status on';
    el.textContent = s.summoner ? s.summoner.gameName || s.summoner.displayName || 'Đã kết nối' : 'Đã kết nối';
  }
}

function renderSetSelect() {
  const sel = $('set-select');
  if (!ctx.data) return;
  sel.replaceChildren(
    ...ctx.data.sets.map((s) =>
      h('option', { value: s.number, selected: s.number === ctx.set.number }, `Mùa ${s.number}${s.name !== `Set${s.number}` ? ` (${s.name})` : ''}`),
    ),
  );
}

function pickSet() {
  const wanted = ctx.settings.setNumber || ctx.data.defaultSet;
  ctx.set = ctx.data.sets.find((s) => s.number === wanted) || ctx.data.sets[0];
}

function render() {
  const view = $('view');
  const tab = TABS.find((t) => t.id === ctx.tab) || TABS[0];
  document.querySelector('.searchbar').classList.toggle('hidden', !!tab.noSearch);
  const dataErrorBox = () =>
    h('div', { class: 'empty error' }, `Không tải được dữ liệu từ Community Dragon: ${ctx.dataError.message}`, h('br'),
      h('button', { onclick: () => loadData(true) }, 'Thử lại'));
  if (!ctx.data && !tab.noData) {
    if (ctx.dataError) view.replaceChildren(dataErrorBox());
    return;
  }
  resetTips();
  const scroll = view.scrollTop;
  const sameTab = view.dataset.tab === tab.id;
  view.dataset.tab = tab.id;
  try {
    view.replaceChildren(tab.render(ctx));
  } catch (err) {
    console.error(err);
    view.replaceChildren(h('div', { class: 'empty error' }, `Lỗi hiển thị: ${err.message}`));
  }
  if (ctx.dataError && !tab.noData) view.prepend(dataErrorBox());
  if (sameTab) view.scrollTop = scroll;
}

async function loadData(force = false) {
  try {
    ctx.data = await api.getData({ force });
    ctx.dataError = null;
    ctx.cache = {};
    pickSet();
    renderSetSelect();
    render();
  } catch (err) {
    ctx.dataError = err;
    render();
  }
}

async function init() {
  setupTooltip($('tooltip'));
  ctx.settings = await api.getSettings();
  ctx.state = await api.getState();
  renderTabs();
  renderStatus();
  api.getUpdateStatus().then(renderUpdateBanner);
  api.onUpdateStatus(renderUpdateBanner);

  $('set-select').addEventListener('change', async (e) => {
    ctx.settings = await api.setSettings({ setNumber: Number(e.target.value) });
  });
  let t;
  $('search').addEventListener('input', (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      ctx.query = e.target.value.trim();
      render();
    }, 120);
  });
  $('opacity').value = ctx.settings.overlayOpacity;
  $('opacity').addEventListener('input', (e) => api.setSettings({ overlayOpacity: Number(e.target.value) }));
  $('btn-overlay').addEventListener('click', () => api.toggleOverlay());
  $('btn-main').addEventListener('click', () => api.openMain());
  $('btn-hide').addEventListener('click', () => api.hideSelf());

  api.onState((s) => {
    const wasInGame = ctx.state && ctx.state.inGame;
    ctx.state = s;
    renderStatus();
    if (s.inGame && !wasInGame && mode === 'overlay') return setTab('live');
    if (ctx.tab === 'live') render();
  });
  api.onSettings(async (s) => {
    const langChanged = s.lang !== ctx.settings.lang;
    ctx.settings = s;
    $('opacity').value = s.overlayOpacity;
    if (langChanged) return loadData();
    if (ctx.data) {
      pickSet();
      renderSetSelect();
      render();
    }
  });
  api.onHistoryChanged(() => {
    delete ctx.cache.history;
    if (ctx.tab === 'history') render();
  });
  window.addEventListener('storage', (e) => {
    if (e.key && (e.key.startsWith('builder:') || e.key.startsWith('comps:')) && ctx.tab === 'builder') render();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'f') {
      e.preventDefault();
      $('search').focus();
    }
    if (e.key === 'Escape' && mode === 'overlay') api.hideSelf();
  });

  render();
  await loadData();
}

init();
