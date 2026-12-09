import { h, img, escapeText, matches, activeTraits, traitStyleClass } from '../util.js';
import { champTip, setBuilderUnits, getBuilderUnits } from './builder.js';

const RANKS = [['SILVER', 'Bạc+'], ['GOLD', 'Vàng+'], ['PLATINUM', 'Bạch Kim+'], ['EMERALD', 'Lục Bảo+'], ['DIAMOND', 'Kim Cương+'], ['MASTER', 'Cao Thủ+']];
const DAYS = [[1, '1 ngày'], [3, '3 ngày'], [7, '7 ngày']];
const SORTS = [['avg', 'Hạng TB'], ['pick', 'Tỷ lệ chọn'], ['top4', 'Top 4'], ['win', 'Thắng']];
const DIFFICULTY = { easy: 'Dễ', medium: 'Trung bình', hard: 'Khó' };
const FILTER_KEY = 'meta:filters';
const MAX_AGE = 30 * 60 * 1000;

function levelLabel(l) {
  const m = /^lvl (\d+)/.exec(l || '');
  if (m) return `Reroll cấp ${m[1]}`;
  return l === 'Standard' ? 'Tiêu chuẩn' : l;
}

function loadFilters() {
  try {
    return { rank: 'EMERALD', days: 3, sort: 'avg', ...JSON.parse(localStorage.getItem(FILTER_KEY)) };
  } catch {
    return { rank: 'EMERALD', days: 3, sort: 'avg' };
  }
}

const pct = (v) => `${(v * 100).toFixed(1)}%`;
const errText = (e) => String(e && e.message ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

function resolver(ctx) {
  const set = ctx.set;
  const lookup = ctx.data.lookup;
  const champs = new Map(set.champions.map((c) => [c.apiName, c]));
  return {
    set,
    champ: (api) => champs.get(api) || lookup.champions[api] || { apiName: api, name: api, cost: 1 },
    inSet: (api) => champs.has(api),
    item: (api) => lookup.items[api] || { name: api },
    trait: (api) => lookup.traits[api] || (set.traits.find((t) => t.apiName === api)) || { name: api },
  };
}

function compName(comp, r) {
  const parts = [...comp.name.filter((n) => n.type === 'unit'), ...comp.name.filter((n) => n.type !== 'unit')];
  return parts
    .map((n) => (n.type === 'unit' ? r.champ(n.apiName).name : n.type === 'trait' ? r.trait(n.apiName).name : r.item(n.apiName).name))
    .join(' ');
}

function unitTile(api, r, { items = [], star = false, small = false } = {}) {
  const c = r.champ(api);
  const cost = Math.min(5, Math.max(1, c.cost || 1));
  return h('div', { class: `hunit cost-${cost}${small ? ' sm' : ''}`, tip: r.inSet(api) ? champTip(c, r.set) : `<b>${escapeText(c.name)}</b>` },
    star ? h('span', { class: 'stars' }, '★★★') : null,
    img(c.icon, 'champ-img'),
    small ? null : h('div', { class: 'hitems' },
      items.map((i) => {
        const it = r.item(i);
        return h('span', { tip: `<b>${escapeText(it.name)}</b>` }, img(it.icon, 'item-img xxs'));
      }),
    ),
    small ? null : h('div', { class: 'hunit-name' }, c.name),
  );
}

function traitIcons(units, r) {
  return activeTraits(r.set, units)
    .filter((t) => t.active)
    .map((t) => h('span', { class: `htrait ${traitStyleClass(t.style)}`, tip: `<b>${escapeText(t.def.name)}</b> (${t.count})` },
      img(t.def.icon, 'trait-icon xs'), h('span', { class: 'htrait-count' }, t.count)));
}

function stat(value, label, cls = '') {
  return h('div', { class: `mstat ${cls}` }, h('b', {}, value), h('span', {}, label));
}

function detailView(ctx, comp, r) {
  const store = (ctx.cache.metaDetail = ctx.cache.metaDetail || {});
  const d = store[comp.id];
  if (!d) {
    store[comp.id] = { loading: true };
    ctx.api.getMetaComp(comp.id)
      .then((res) => (store[comp.id] = res))
      .catch((err) => (store[comp.id] = { error: errText(err) }))
      .finally(() => ctx.tab === 'meta' && ctx.rerender());
  }
  const carries = comp.units.filter((u) => comp.builds[u]).sort((a, b) => comp.builds[b].count - comp.builds[a].count);
  const openBuilder = () => {
    const units = comp.units.filter((u) => r.inSet(u));
    const draft = getBuilderUnits(r.set);
    if (draft.length && draft.join() !== units.join() && !confirm('Thay đội hình đang xếp trong tab Xếp đội bằng đội hình này?')) return;
    setBuilderUnits(r.set, units);
    ctx.setTab('builder');
  };
  return h('div', { class: 'mdetail' },
    h('div', { class: 'mcol' },
      h('h4', {}, 'Trang bị chủ lực'),
      carries.length
        ? carries.map((u) => h('div', { class: 'row mbuild' },
            unitTile(u, r, { small: true }),
            h('span', { class: 'grow' }, r.champ(u).name),
            comp.builds[u].items.map((i) => {
              const it = r.item(i);
              return h('span', { tip: `<b>${escapeText(it.name)}</b>` }, img(it.icon, 'item-img xs'));
            }),
            h('span', { class: 'muted small' }, comp.builds[u].avg.toFixed(2)),
          ))
        : h('div', { class: 'muted small' }, 'Chưa có dữ liệu'),
      h('button', { class: 'primary mopen', onclick: openBuilder }, 'Mở trong Xếp đội'),
    ),
    h('div', { class: 'mcol' },
      h('h4', {}, 'Đội hình theo cấp'),
      !d || d.loading ? h('div', { class: 'muted small' }, 'Đang tải…')
        : d.error ? h('div', { class: 'error small' }, d.error)
        : d.options.filter((o) => o.level >= 6 && o.level <= 10).map((o) => h('div', { class: 'row mlevel' },
            h('span', { class: 'mlevel-label' }, `Cấp ${o.level}`),
            h('div', { class: 'hunits' }, o.units.map((u) => unitTile(u, r, { small: true }))),
          )),
      d && d.augments && d.augments.length
        ? [
            h('h4', {}, 'Lõi nâng cấp đề xuất'),
            h('div', { class: 'haugs' },
              d.augments.map((a) => {
                const it = r.item(a.id);
                return h('span', { class: 'maug', tip: `<b>${escapeText(it.name)}</b> · hạng ${a.tier}` }, img(it.icon, 'aug-img sm'), h('span', { class: `mtier-mini t-${a.tier}` }, a.tier));
              }),
            ),
          ]
        : null,
    ),
  );
}

function compRow(ctx, comp, r, f) {
  const open = f.open === comp.id;
  const units = [...comp.units].sort((a, b) => (r.champ(a).cost || 0) - (r.champ(b).cost || 0));
  const toggle = () => {
    f.open = open ? null : comp.id;
    ctx.rerender();
  };
  return h('section', { class: `card mcomp t-${comp.tier}` },
    h('div', { class: 'mhead', onclick: toggle },
      h('div', { class: `mtier t-${comp.tier}` }, comp.tier),
      h('div', { class: 'mtitle' },
        h('b', {}, compName(comp, r)),
        h('div', { class: 'tags' },
          comp.levelling ? h('span', { class: 'tag lvl' }, levelLabel(comp.levelling)) : null,
          h('span', { class: `tag diff-${comp.difficulty}` }, DIFFICULTY[comp.difficulty]),
        ),
      ),
      h('div', { class: 'htraits mtraits' }, traitIcons(comp.units, r)),
      h('div', { class: 'mstats' },
        stat(comp.avg.toFixed(2), 'Hạng TB', `t-${comp.tier}`),
        stat(comp.pick.toFixed(2), 'Tỷ lệ chọn'),
        stat(pct(comp.win), 'Thắng'),
        stat(pct(comp.top4), 'Top 4'),
      ),
      h('span', { class: 'mchev' }, open ? '▴' : '▾'),
    ),
    h('div', { class: 'hunits munits' },
      units.map((u) => unitTile(u, r, { items: comp.builds[u] ? comp.builds[u].items : [], star: comp.stars.includes(u) })),
    ),
    open ? detailView(ctx, comp, r) : null,
  );
}

function chipRow(options, current, onPick) {
  return h('div', { class: 'chips' },
    options.map(([v, label]) => h('button', { class: v === current ? 'chip active' : 'chip', onclick: () => onPick(v) }, label)));
}

export function renderMeta(ctx) {
  const f = (ctx.cache.metaFilter = ctx.cache.metaFilter || { ...loadFilters(), open: null });
  const key = `${f.rank}:${f.days}`;
  const load = () => {
    ctx.cache.meta = { key, loading: true };
    ctx.api.getMetaComps({ rank: f.rank, days: f.days })
      .then((res) => (ctx.cache.meta = { key, loadedAt: Date.now(), ...res }))
      .catch((err) => (ctx.cache.meta = { key, error: errText(err) }))
      .finally(() => ctx.tab === 'meta' && ctx.rerender());
  };
  const change = (patch) => {
    Object.assign(f, patch);
    localStorage.setItem(FILTER_KEY, JSON.stringify({ rank: f.rank, days: f.days, sort: f.sort }));
    ctx.rerender();
  };
  const stale = ctx.cache.meta && ctx.cache.meta.loadedAt && Date.now() - ctx.cache.meta.loadedAt > MAX_AGE;
  if (!ctx.cache.meta || ctx.cache.meta.key !== key || stale) load();
  const cache = ctx.cache.meta;

  const root = h('div', { class: 'stack' },
    h('div', { class: 'row wrap mfilters' },
      chipRow(RANKS, f.rank, (v) => change({ rank: v })),
      chipRow(DAYS, f.days, (v) => change({ days: v })),
      h('span', { class: 'grow' }),
      h('select', { onchange: (e) => change({ sort: e.target.value }) },
        SORTS.map(([v, label]) => h('option', { value: v, selected: v === f.sort }, `Sắp xếp: ${label}`))),
    ),
  );
  if (cache.loading) return root.append(h('div', { class: 'empty' }, 'Đang tải đội hình meta từ MetaTFT…')), root;
  if (cache.error) {
    root.append(h('div', { class: 'empty error' }, `Không tải được đội hình meta: ${cache.error}`, h('br'), h('button', { onclick: load }, 'Thử lại')));
    return root;
  }

  const metaSet = Number(String(cache.set).replace(/\D/g, ''));
  if (metaSet && ctx.set.number !== metaSet) {
    root.append(h('div', { class: 'empty' }, `Đội hình meta chỉ có cho Mùa ${metaSet}.`, h('br'),
      ctx.data.sets.some((s) => s.number === metaSet)
        ? h('button', { onclick: () => ctx.api.setSettings({ setNumber: metaSet }) }, `Chuyển sang Mùa ${metaSet}`)
        : null));
    return root;
  }

  const r = resolver(ctx);
  const sorters = { avg: (a, b) => a.avg - b.avg, pick: (a, b) => b.pick - a.pick, top4: (a, b) => b.top4 - a.top4, win: (a, b) => b.win - a.win };
  const list = cache.comps
    .filter((c) => matches(ctx.query, compName(c, r), ...c.units.map((u) => r.champ(u).name), ...activeTraits(r.set, c.units).map((t) => t.def.name)))
    .sort(sorters[f.sort] || sorters.avg);
  root.append(
    h('div', { class: 'muted small' },
      `${cache.comps.length} đội hình · ${Math.round(cache.players / 8).toLocaleString('vi-VN')} trận · nguồn MetaTFT`),
    cache.widenedTo
      ? h('div', { class: 'muted small' }, `Hạng đã chọn có ít trận, MetaTFT gộp thêm dữ liệu từ ${(RANKS.find(([v]) => v === cache.widenedTo) || [, cache.widenedTo])[1]}.`)
      : null,
    ...list.map((c) => compRow(ctx, c, r, f)),
    list.length ? null : h('div', { class: 'empty' }, 'Không tìm thấy đội hình'),
  );
  return root;
}
