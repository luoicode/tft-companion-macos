import { h, img, COST_COLORS, activeTraits, traitStyleClass, matches, escapeText } from '../util.js';

const MAX_UNITS = 12;
const keyUnits = (set) => `builder:units:${set.number}`;
const keyComps = (set) => `comps:saved:${set.number}`;

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function getBuilderUnits(set) {
  return load(keyUnits(set), []);
}

export function setBuilderUnits(set, units) {
  save(keyUnits(set), units.slice(0, MAX_UNITS));
}

export function traitList(set, units, { compact = false } = {}) {
  const list = activeTraits(set, units);
  if (!list.length) return h('div', { class: 'muted small' }, 'Chưa có tộc/hệ nào');
  return h('div', { class: compact ? 'traits compact' : 'traits' },
    list.map((t) =>
      h('div', { class: `trait ${t.active ? traitStyleClass(t.style) : 'inactive'}`, tip: `<b>${escapeText(t.def.name)}</b><br>${t.def.desc}` },
        img(t.def.icon, 'trait-icon'),
        h('span', { class: 'count' }, t.count),
        h('span', { class: 'tname' }, t.def.name),
        h('span', { class: 'bps' },
          t.def.effects.map((e) => h('span', { class: t.count >= e.min ? 'bp on' : 'bp' }, e.min)),
        ),
      ),
    ),
  );
}

export function champTip(c, set) {
  const traitNames = c.traits.map((t) => escapeText((set.traits.find((x) => x.apiName === t) || { name: t }).name)).join(', ');
  const values = c.ability && c.ability.values
    ? `<div class="muted small">${c.ability.values.map(([k, v]) => `${escapeText(k)}: ${escapeText(v)}`).join(' · ')}</div>`
    : '';
  const ability = c.ability ? `<div class="tip-ability"><b>${escapeText(c.ability.name)}</b><br>${c.ability.desc}${values}</div>` : '';
  return `<b>${escapeText(c.name)}</b> <span class="muted">· ${c.cost} vàng</span><br><span class="muted">${traitNames}</span>${ability}`;
}

export function champIcon(c, set, opts = {}) {
  return h('div', {
    class: `champ cost-${c.cost} ${opts.selected ? 'selected' : ''} ${opts.cls || ''}`,
    style: { '--cost': COST_COLORS[c.cost] },
    tip: champTip(c, set),
    onclick: opts.onclick,
    oncontextmenu: opts.oncontextmenu,
  },
    img(c.icon, 'champ-img'),
    opts.star ? h('span', { class: 'stars' }, '★'.repeat(opts.star)) : null,
    h('span', { class: 'champ-name' }, c.name),
  );
}

export function renderBuilder(ctx) {
  const set = ctx.set;
  const champs = new Map(set.champions.map((c) => [c.apiName, c]));
  let units = load(keyUnits(set), []).filter((u) => champs.has(u));
  const comps = load(keyComps(set), []);

  const update = (next) => {
    setBuilderUnits(set, next);
    ctx.rerender();
  };
  const toggle = (api) => update(units.includes(api) ? units.filter((u) => u !== api) : [...units, api]);

  const board = h('section', { class: 'card board-card' },
    h('div', { class: 'row' },
      h('h3', { class: 'grow' }, `Đội hình (${units.length}/${MAX_UNITS})`),
      units.length ? h('button', { onclick: () => update([]) }, 'Xóa hết') : null,
    ),
    units.length
      ? h('div', { class: 'board' }, units.map((u) => champIcon(champs.get(u), set, { onclick: () => toggle(u) })))
      : h('div', { class: 'muted small' }, 'Bấm vào tướng bên dưới để thêm vào đội hình. Bấm lần nữa để bỏ ra.'),
    traitList(set, units),
    units.length ? saveForm(set, units, comps, ctx) : null,
  );

  const pool = [1, 2, 3, 4, 5].map((cost) => {
    const list = set.champions.filter((c) => c.cost === cost && matches(ctx.query, c.name, ...c.traits.map((t) => (set.traits.find((x) => x.apiName === t) || {}).name)));
    if (!list.length) return null;
    return h('div', { class: 'pool-row' },
      h('div', { class: 'pool-cost', style: { color: COST_COLORS[cost] } }, `${cost}$`),
      h('div', { class: 'pool' }, list.map((c) => champIcon(c, set, { selected: units.includes(c.apiName), onclick: () => units.length < MAX_UNITS || units.includes(c.apiName) ? toggle(c.apiName) : null }))),
    );
  });

  const saved = comps.length
    ? h('section', { class: 'card' },
        h('h3', {}, 'Đội hình đã lưu'),
        comps.map((comp, i) =>
          h('div', { class: 'saved-comp' },
            h('div', { class: 'grow' },
              h('div', { class: 'name' }, comp.name),
              h('div', { class: 'mini-units' }, comp.units.filter((u) => champs.has(u)).map((u) => img(champs.get(u).icon, `mini cost-${champs.get(u).cost}`))),
            ),
            h('button', { onclick: () => update(comp.units) }, 'Dùng'),
            h('button', { class: 'danger', onclick: () => { comps.splice(i, 1); save(keyComps(set), comps); ctx.rerender(); } }, 'Xóa'),
          ),
        ),
      )
    : null;

  return h('div', { class: 'stack' }, board, h('section', { class: 'card' }, h('h3', {}, 'Chọn tướng'), pool), saved);
}

function saveForm(set, units, comps, ctx) {
  const input = h('input', { type: 'text', placeholder: 'Tên đội hình (vd: Xạ Thủ reroll)' });
  const doSave = () => {
    const name = input.value.trim() || `Đội hình ${comps.length + 1}`;
    comps.unshift({ name, units: [...units], savedAt: Date.now() });
    save(keyComps(set), comps.slice(0, 50));
    ctx.rerender();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && doSave());
  return h('div', { class: 'row save-row' }, input, h('button', { class: 'primary', onclick: doSave }, 'Lưu'));
}
