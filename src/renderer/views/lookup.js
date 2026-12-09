import { h, img, COST_COLORS, matches, escapeText } from '../util.js';
import { champIcon, champTip } from './builder.js';

const ROLE_VI = {
  ADCarry: 'Sát thương vật lý (xa)', ADFighter: 'Đấu sĩ vật lý', ADTank: 'Đỡ đòn vật lý', ADAssassin: 'Sát thủ vật lý',
  ADCaster: 'Phép (vật lý)', APCarry: 'Sát thương phép', APCaster: 'Pháp sư', APFighter: 'Đấu sĩ phép', APTank: 'Đỡ đòn phép',
  APAssassin: 'Sát thủ phép', HFighter: 'Đấu sĩ', HTank: 'Đỡ đòn', ADSpecialist: 'Chuyên gia vật lý', APSpecialist: 'Chuyên gia phép',
};

function traitName(set, api) {
  return (set.traits.find((t) => t.apiName === api) || { name: api }).name;
}

function filterChips(options, current, onChange) {
  return h('div', { class: 'chips' },
    options.map(([value, label]) =>
      h('button', { class: current === value ? 'chip active' : 'chip', onclick: () => onChange(current === value ? null : value) }, label),
    ),
  );
}

export function renderChampions(ctx) {
  const set = ctx.set;
  const f = (ctx.cache.champFilter = ctx.cache.champFilter || { cost: null, selected: null });
  const list = set.champions.filter(
    (c) => (!f.cost || c.cost === f.cost) && matches(ctx.query, c.name, ...c.traits.map((t) => traitName(set, t))),
  );
  const selected = set.champions.find((c) => c.apiName === f.selected);

  const detail = selected
    ? h('section', { class: 'card detail', style: { '--cost': COST_COLORS[selected.cost] } },
        h('div', { class: 'row' },
          img(selected.icon, 'detail-img'),
          h('div', { class: 'grow' },
            h('h2', {}, selected.name),
            h('div', { class: 'muted' }, `${selected.cost} vàng · ${ROLE_VI[selected.role] || selected.role || ''}`),
            h('div', { class: 'tags' }, selected.traits.map((t) => h('span', { class: 'tag' }, traitName(set, t)))),
          ),
          h('button', { onclick: () => { f.selected = null; ctx.rerender(); } }, '✕'),
        ),
        selected.ability
          ? h('div', { class: 'ability' },
              h('div', { class: 'row' }, img(selected.ability.icon, 'ability-icon'), h('b', {}, selected.ability.name)),
              h('p', { html: selected.ability.desc }),
              selected.ability.values
                ? h('div', { class: 'muted small' }, selected.ability.values.map(([k, v]) => `${k}: ${v}`).join(' · '))
                : null,
            )
          : null,
        statsTable(selected.stats),
      )
    : null;

  return h('div', { class: 'stack' },
    filterChips([1, 2, 3, 4, 5].map((c) => [c, `${c} vàng`]), f.cost, (v) => { f.cost = v; ctx.rerender(); }),
    detail,
    h('div', { class: 'grid champs-grid' },
      list.map((c) => champIcon(c, set, { selected: c.apiName === f.selected, onclick: () => { f.selected = c.apiName; ctx.rerender(); } })),
    ),
    list.length ? null : h('div', { class: 'empty' }, 'Không tìm thấy tướng'),
  );
}

function statsTable(st) {
  if (!st) return null;
  const rows = [
    ['Máu', st.hp], ['Năng lượng', st.initialMana !== undefined ? `${st.initialMana}/${st.mana}` : st.mana],
    ['Giáp', st.armor], ['Kháng phép', st.magicResist], ['Sát thương', st.damage],
    ['Tốc độ đánh', st.attackSpeed && Math.round(st.attackSpeed * 100) / 100], ['Tầm đánh', st.range],
  ].filter(([, v]) => v !== undefined && v !== null);
  return h('div', { class: 'stats' }, rows.map(([k, v]) => h('div', { class: 'stat' }, h('b', {}, v), h('span', {}, k))));
}

export function renderTraits(ctx) {
  const set = ctx.set;
  const champsByTrait = new Map();
  for (const c of set.champions) for (const t of c.traits) champsByTrait.set(t, [...(champsByTrait.get(t) || []), c]);
  const list = set.traits
    .filter((t) => matches(ctx.query, t.name, ...(champsByTrait.get(t.apiName) || []).map((c) => c.name)))
    .sort((a, b) => (champsByTrait.get(b.apiName) || []).length - (champsByTrait.get(a.apiName) || []).length || a.name.localeCompare(b.name));
  return h('div', { class: 'stack' },
    list.map((t) =>
      h('section', { class: 'card trait-card' },
        h('div', { class: 'row' },
          img(t.icon, 'trait-icon big'),
          h('h3', { class: 'grow' }, t.name),
          h('span', { class: 'bps' }, t.effects.map((e) => h('span', { class: 'bp on' }, e.min))),
        ),
        h('p', { class: 'desc', html: t.desc }),
        h('div', { class: 'mini-units' },
          (champsByTrait.get(t.apiName) || []).sort((a, b) => a.cost - b.cost).map((c) => h('span', { tip: champTip(c, set) }, img(c.icon, `mini cost-${c.cost}`))),
        ),
      ),
    ),
    list.length ? null : h('div', { class: 'empty' }, 'Không tìm thấy tộc/hệ'),
  );
}

const ITEM_CATS = [
  ['completed', 'Trang bị'],
  ['emblem', 'Ấn'],
  ['artifact', 'Tạo tác'],
  ['radiant', 'Ánh Sáng'],
];

function itemTip(i, byApi) {
  const recipe = i.composition.length
    ? `<div class="muted small">${i.composition.map((c) => escapeText((byApi.get(c) || { name: c }).name)).join(' + ')}</div>`
    : '';
  return `<b>${escapeText(i.name)}</b>${recipe}<div>${i.desc}</div>`;
}

export function itemIcon(i, byApi, cls = 'item') {
  return h('span', { class: cls, tip: itemTip(i, byApi) }, img(i.icon, 'item-img'));
}

export function renderItems(ctx) {
  const set = ctx.set;
  const byApi = new Map(set.items.map((i) => [i.apiName, i]));
  const f = (ctx.cache.itemFilter = ctx.cache.itemFilter || { cat: 'completed', component: null });
  const components = set.items.filter((i) => i.category === 'component');

  const recipeOf = new Map();
  for (const i of set.items) {
    if (i.composition.length === 2 && (i.category === 'completed' || i.category === 'emblem')) {
      recipeOf.set([...i.composition].sort().join('|'), i);
    }
  }

  const compRow = h('section', { class: 'card' },
    h('h3', {}, 'Bảng ghép trang bị'),
    h('p', { class: 'muted small' }, 'Bấm một mảnh để xem nó ghép được gì.'),
    h('div', { class: 'components' },
      components.map((c) =>
        h('span', { class: f.component === c.apiName ? 'item selected' : 'item', tip: itemTip(c, byApi), onclick: () => { f.component = f.component === c.apiName ? null : c.apiName; ctx.rerender(); } }, img(c.icon, 'item-img')),
      ),
    ),
    f.component
      ? h('div', { class: 'recipes' },
          components.map((c) => {
            const out = recipeOf.get([f.component, c.apiName].sort().join('|'));
            if (!out) return null;
            return h('div', { class: 'recipe' },
              img(byApi.get(f.component).icon, 'item-img sm'), h('span', {}, '+'), img(c.icon, 'item-img sm'), h('span', {}, '='),
              itemIcon(out, byApi), h('span', { class: 'recipe-name' }, out.name),
            );
          }),
        )
      : recipeGrid(components, recipeOf, byApi),
  );

  const list = set.items.filter(
    (i) => i.category === f.cat && matches(ctx.query, i.name, ...i.composition.map((c) => (byApi.get(c) || {}).name)),
  );
  return h('div', { class: 'stack' },
    ctx.query ? null : compRow,
    filterChips(ITEM_CATS, f.cat, (v) => { f.cat = v || 'completed'; ctx.rerender(); }),
    h('div', { class: 'list' },
      list.map((i) =>
        h('div', { class: 'list-item' },
          itemIcon(i, byApi),
          h('div', { class: 'grow' },
            h('div', { class: 'name' }, i.name),
            i.composition.length === 2
              ? h('div', { class: 'recipe-inline' }, i.composition.map((c) => byApi.get(c)).filter(Boolean).map((c) => img(c.icon, 'item-img xs')))
              : null,
            h('div', { class: 'desc small', html: i.desc }),
          ),
        ),
      ),
    ),
    list.length ? null : h('div', { class: 'empty' }, 'Không tìm thấy trang bị'),
  );
}

function recipeGrid(components, recipeOf, byApi) {
  return h('table', { class: 'recipe-grid' },
    h('thead', {}, h('tr', {}, h('th'), components.map((c) => h('th', {}, img(c.icon, 'item-img xs'))))),
    h('tbody', {},
      components.map((r) =>
        h('tr', {},
          h('th', {}, img(r.icon, 'item-img xs')),
          components.map((c) => {
            const out = recipeOf.get([r.apiName, c.apiName].sort().join('|'));
            return h('td', {}, out ? itemIcon(out, byApi, 'item cell') : null);
          }),
        ),
      ),
    ),
  );
}

const AUG_TIERS = [
  [1, 'Bạc'],
  [2, 'Vàng'],
  [3, 'Kim Cương'],
];

export function renderAugments(ctx) {
  const set = ctx.set;
  const f = (ctx.cache.augFilter = ctx.cache.augFilter || { tier: null });
  const list = set.augments
    .filter((a) => (!f.tier || a.tier === f.tier) && matches(ctx.query, a.name, a.desc.replace(/<[^>]+>/g, '')))
    .sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
  return h('div', { class: 'stack' },
    filterChips(AUG_TIERS, f.tier, (v) => { f.tier = v; ctx.rerender(); }),
    h('div', { class: 'muted small' }, `${list.length} lõi nâng cấp`),
    h('div', { class: 'list' },
      list.map((a) =>
        h('div', { class: `list-item aug tier-${a.tier}` },
          img(a.icon, 'aug-img'),
          h('div', { class: 'grow' }, h('div', { class: 'name' }, a.name), h('div', { class: 'desc small', html: a.desc })),
        ),
      ),
    ),
    list.length ? null : h('div', { class: 'empty' }, 'Không tìm thấy lõi'),
  );
}
