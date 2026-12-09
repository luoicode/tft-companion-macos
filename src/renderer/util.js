export const COST_COLORS = { 1: '#9aa4af', 2: '#14b88f', 3: '#2f8fe0', 4: '#c65ae0', 5: '#ffb93b' };

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'tip') el.dataset.tip = registerTip(v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const tips = new Map();
let tipSeq = 0;

export function registerTip(html) {
  const id = `t${++tipSeq}`;
  tips.set(id, html);
  return id;
}

export function resetTips() {
  tips.clear();
}

export function setupTooltip(el) {
  let current = null;
  document.addEventListener('mouseover', (e) => {
    const target = e.target.closest('[data-tip]');
    if (target === current) return;
    current = target;
    if (!target || !tips.has(target.dataset.tip)) return el.classList.add('hidden');
    el.innerHTML = tips.get(target.dataset.tip);
    el.classList.remove('hidden');
  });
  document.addEventListener('mousemove', (e) => {
    if (el.classList.contains('hidden')) return;
    const pad = 14;
    const r = el.getBoundingClientRect();
    let x = e.clientX + pad;
    let y = e.clientY + pad;
    if (x + r.width > window.innerWidth - 4) x = Math.max(4, e.clientX - r.width - pad);
    if (y + r.height > window.innerHeight - 4) y = Math.max(4, e.clientY - r.height - pad);
    el.style.transform = `translate(${x}px, ${y}px)`;
  });
  document.addEventListener('mouseleave', () => el.classList.add('hidden'));
}

export function img(src, cls = 'icon', alt = '') {
  if (!src) return h('span', { class: `${cls} noimg` });
  return h('img', { src, class: cls, alt, loading: 'lazy', draggable: 'false', onerror: (e) => e.target.classList.add('broken') });
}

export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export function matches(query, ...fields) {
  if (!query) return true;
  const q = norm(query);
  return fields.some((f) => norm(f).includes(q));
}

export function escapeText(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

const TRAIT_STYLE_CLASS = { 1: 'bronze', 2: 'silver', 3: 'silver', 4: 'unique', 5: 'gold', 6: 'prismatic' };
export const traitStyleClass = (cdragonStyle) => TRAIT_STYLE_CLASS[cdragonStyle] || 'inactive';

const MATCH_STYLE_CLASS = { 1: 'bronze', 2: 'silver', 3: 'gold', 4: 'prismatic' };
export const matchStyleClass = (style) => MATCH_STYLE_CLASS[style] || 'inactive';

export function activeTraits(set, unitApiNames) {
  const traitDefs = new Map(set.traits.map((t) => [t.apiName, t]));
  const champs = new Map(set.champions.map((c) => [c.apiName, c]));
  const counts = new Map();
  for (const api of new Set(unitApiNames)) {
    const c = champs.get(api);
    if (!c) continue;
    for (const t of c.traits) counts.set(t, (counts.get(t) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([api, n]) => {
      const def = traitDefs.get(api);
      if (!def) return null;
      const reached = def.effects.filter((e) => n >= e.min);
      const active = reached[reached.length - 1] || null;
      const next = def.effects.find((e) => n < e.min) || null;
      return { def, count: n, active, next, style: active ? active.style : 0 };
    })
    .filter(Boolean)
    .sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || b.style - a.style || b.count - a.count);
}

export function timeAgo(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 3600) return `${Math.round(s / 60)} phút trước`;
  if (s < 86400) return `${Math.round(s / 3600)} giờ trước`;
  return `${Math.round(s / 86400)} ngày trước`;
}

export function duration(sec) {
  if (!sec && sec !== 0) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const TIER_VI = {
  IRON: 'Sắt', BRONZE: 'Đồng', SILVER: 'Bạc', GOLD: 'Vàng', PLATINUM: 'Bạch Kim', EMERALD: 'Lục Bảo',
  DIAMOND: 'Kim Cương', MASTER: 'Cao Thủ', GRANDMASTER: 'Đại Cao Thủ', CHALLENGER: 'Thách Đấu',
  GRAY: 'Xám', GREEN: 'Xanh Lá', BLUE: 'Xanh Dương', PURPLE: 'Tím', ORANGE: 'Cam',
};

export function rankText(r) {
  if (!r) return 'Chưa xếp hạng';
  const tier = TIER_VI[r.tier] || r.tier;
  if (r.rating !== undefined) return `${tier} · ${r.rating}`;
  const div = ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(r.tier) ? '' : ` ${r.division || ''}`;
  return r.lp === undefined ? `${tier}${div}` : `${tier}${div} · ${r.lp} LP`;
}

export function rankClass(r) {
  return r ? `rank-${String(r.tier).toLowerCase()}` : 'rank-none';
}
