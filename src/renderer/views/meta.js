import { h, img, escapeText, matches, activeTraits, traitStyleClass } from '../util.js';
import { champTip, setBuilderUnits, getBuilderUnits } from './builder.js';

const RANKS = [['SILVER', 'Bạc+'], ['GOLD', 'Vàng+'], ['PLATINUM', 'Bạch Kim+'], ['EMERALD', 'Lục Bảo+'], ['DIAMOND', 'Kim Cương+'], ['MASTER', 'Cao Thủ+']];
const DAYS = [[1, '1 ngày'], [3, '3 ngày'], [7, '7 ngày']];
const SORTS = [['avg', 'Hạng TB'], ['pick', 'Tỷ lệ chọn'], ['top4', 'Top 4'], ['win', 'Thắng']];
const DIFFICULTY = { easy: 'Dễ', medium: 'Trung bình', hard: 'Khó' };
const SUBTABS = [['comps', 'Đội hình'], ['collab', 'Cặp Đôi Hoàn Hảo'], ['early', 'Đội hình đầu trận'], ['pro', 'Khuyên dùng bởi Cao Thủ']];
const ECON = { Fast8: 'Fast 8', Fast9: 'Fast 9', Reroll78: 'Reroll cấp 7-8' };
const econLabel = (e) => ECON[e] || String(e || '').replace(/^Reroll(\d+)$/, 'Reroll cấp $1');
const TIER_ORDER = ['S', 'A', 'B', 'C', 'D', 'X'];
const FILTER_KEY = 'meta:filters';
const MAX_AGE = 30 * 60 * 1000;

function levelLabel(l) {
  const m = /^lvl (\d+)/.exec(l || '');
  if (m) return `Reroll cấp ${m[1]}`;
  return l === 'Standard' ? 'Tiêu chuẩn' : l;
}

function loadFilters() {
  try {
    return { sub: 'comps', rank: 'EMERALD', days: 3, sort: 'avg', ...JSON.parse(localStorage.getItem(FILTER_KEY)) };
  } catch {
    return { sub: 'comps', rank: 'EMERALD', days: 3, sort: 'avg' };
  }
}

const saveFilters = (f) => localStorage.setItem(FILTER_KEY, JSON.stringify({ sub: f.sub, rank: f.rank, days: f.days, sort: f.sort }));
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const avgTier = (avg) => (avg < 4.25 ? 'S' : avg < 4.5 ? 'A' : avg < 4.75 ? 'B' : avg < 5 ? 'C' : 'D');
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

function unitTile(api, r, { items = [], star = false, stars = 0, small = false } = {}) {
  const c = r.champ(api);
  const cost = Math.min(5, Math.max(1, c.cost || 1));
  return h('div', { class: `hunit cost-${cost}${small ? ' sm' : ''}`, tip: r.inSet(api) ? champTip(c, r.set) : `<b>${escapeText(c.name)}</b>` },
    star || stars > 1 ? h('span', { class: 'stars' }, '★'.repeat(star ? 3 : stars)) : null,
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

function itemImg(api, r, cls = 'item-img xxs') {
  const it = r.item(api);
  return h('span', { tip: `<b>${escapeText(it.name)}</b>` }, img(it.icon, cls));
}

export function boardView(board, r) {
  const at = new Map(board.map((u) => [u.pos, u]));
  return h('div', { class: 'hexboard' },
    [0, 1, 2, 3].map((row) => h('div', { class: `hexrow${row % 2 ? ' odd' : ''}` },
      Array.from({ length: 7 }, (_, col) => {
        const u = at.get(row * 7 + col);
        if (!u) return h('div', { class: 'hexcell' }, h('div', { class: 'hex' }));
        const c = r.champ(u.apiName);
        const cost = Math.min(5, Math.max(1, c.cost || 1));
        return h('div', { class: 'hexcell filled', tip: r.inSet(u.apiName) ? champTip(c, r.set) : `<b>${escapeText(c.name)}</b>` },
          h('div', { class: `hex cost-${cost}` }, img(c.icon, 'hex-img')),
          u.star > 1 ? h('span', { class: 'stars' }, '★'.repeat(u.star)) : null,
          h('span', { class: 'hex-name' }, c.name),
          u.items.length ? h('div', { class: 'hex-items' }, u.items.map((i) => itemImg(i, r))) : null,
        );
      }),
    )),
  );
}

function augTierView(tiers, r) {
  return h('div', { class: 'augtiers' },
    tiers.map((t) => h('div', { class: 'row augtier' },
      h('div', { class: `mtier t-${t.label}` }, t.label),
      h('div', { class: 'haugs' }, t.augments.map((a) => {
        const it = r.item(a);
        return h('span', { class: 'maug', tip: `<b>${escapeText(it.name)}</b>` }, img(it.icon, 'aug-img sm'), h('span', { class: 'maug-name' }, it.name));
      })),
    )));
}

function guideView(ctx, guide, r) {
  const sel = (ctx.cache.guideVar = ctx.cache.guideVar || {});
  const idx = Math.min(sel[guide.id] || 0, guide.variations.length - 1);
  const v = guide.variations[idx];
  return h('div', { class: 'guide', onclick: (e) => e.stopPropagation() },
    h('div', { class: 'vtabs' },
      guide.variations.map((x, i) => h('button', {
        class: i === idx ? 'vtab active' : 'vtab',
        onclick: () => {
          sel[guide.id] = i;
          ctx.rerender();
        },
      }, x.title))),
    v.board
      ? h('div', { class: 'guide-body' },
          h('div', { class: 'guide-traits' }, traitIcons(v.board.map((u) => u.apiName), r)),
          boardView(v.board, r))
      : augTierView(v.augmentTiers || [], r),
    v.augments && v.augments.length
      ? h('div', { class: 'row wrap' }, h('span', { class: 'muted small' }, 'Lõi:'),
          v.augments.map((a) => {
            const it = r.item(a);
            return h('span', { class: 'maug', tip: `<b>${escapeText(it.name)}</b>` }, img(it.icon, 'aug-img sm'), h('span', { class: 'maug-name' }, it.name));
          }))
      : null,
    v.notes ? h('div', { class: 'guide-notes' }, v.notes) : null,
  );
}

function guideTags(g) {
  const diff = g.difficulty && g.difficulty.toLowerCase();
  return [
    g.econ ? h('span', { class: 'tag lvl' }, econLabel(g.econ)) : null,
    diff && DIFFICULTY[diff] ? h('span', { class: `tag diff-${diff}` }, DIFFICULTY[diff]) : null,
  ];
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
  const guide = d && d.guide;
  return h('div', { class: 'mdetail' },
    guide
      ? h('div', { class: 'mcol full' }, h('h4', {}, `Xếp vị trí · ${guide.title}`), guideView(ctx, guide, r))
      : null,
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

function renderTopComps(ctx, f) {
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
    saveFilters(f);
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

function loadOnce(ctx, key, fetcher) {
  const c = ctx.cache[key];
  if (!c || (c.loadedAt && Date.now() - c.loadedAt > MAX_AGE)) {
    ctx.cache[key] = { loading: true };
    fetcher()
      .then((data) => (ctx.cache[key] = { loadedAt: Date.now(), data }))
      .catch((err) => (ctx.cache[key] = { error: errText(err) }))
      .finally(() => ctx.tab === 'meta' && ctx.rerender());
  }
  return ctx.cache[key];
}

function pending(ctx, key, c, what) {
  if (c.loading) return h('div', { class: 'empty' }, `Đang tải ${what} từ MetaTFT…`);
  if (c.error) {
    return h('div', { class: 'empty error' }, `Không tải được ${what}: ${c.error}`, h('br'),
      h('button', { onclick: () => { delete ctx.cache[key]; ctx.rerender(); } }, 'Thử lại'));
  }
  return null;
}

function setGuard(ctx, setName) {
  const n = Number(String(setName || '').replace(/\D/g, ''));
  if (!n || ctx.set.number === n) return null;
  return h('div', { class: 'empty' }, `Dữ liệu này chỉ có cho Mùa ${n}.`, h('br'),
    ctx.data.sets.some((s) => s.number === n) ? h('button', { onclick: () => ctx.api.setSettings({ setNumber: n }) }, `Chuyển sang Mùa ${n}`) : null);
}

function renderPro(ctx, f) {
  const c = loadOnce(ctx, 'metaPro', () => ctx.api.getMetaPro());
  const wait = pending(ctx, 'metaPro', c, 'đội hình khuyên dùng');
  if (wait) return wait;
  const r = resolver(ctx);
  const pro = c.data;
  const list = pro.comps.filter((g) => matches(ctx.query, g.title, ...(g.variations[0].board || []).map((u) => r.champ(u.apiName).name)));
  const groups = [...TIER_ORDER, null].map((t) => [t, list.filter((g) => (TIER_ORDER.includes(g.tier) ? g.tier : null) === t)]).filter(([, l]) => l.length);
  return h('div', { class: 'stack' },
    h('div', { class: 'muted small' }, `${pro.title}${pro.rating ? ` · ${pro.rating}` : ''}`),
    groups.map(([tier, l]) => [
      h('div', { class: 'tier-head' }, h('div', { class: `mtier t-${tier || 'X'}` }, tier && tier !== 'X' ? tier : '?'), tier && tier !== 'X' ? `Hạng ${tier}` : 'Tùy tình huống'),
      l.map((g) => {
        const open = f.openPro === g.id;
        const board = (g.variations.find((v) => v.board) || { board: [] }).board;
        const units = [...board].sort((a, b) => (r.champ(a.apiName).cost || 0) - (r.champ(b.apiName).cost || 0));
        return h('section', { class: `card mcomp t-${tier || 'X'}` },
          h('div', { class: 'mhead', onclick: () => { f.openPro = open ? null : g.id; ctx.rerender(); } },
            h('div', { class: 'mtitle' }, h('b', {}, g.title), h('div', { class: 'tags' }, guideTags(g))),
            h('span', { class: 'mchev' }, open ? '▴' : '▾')),
          open
            ? guideView(ctx, g, r)
            : h('div', { class: 'hunits munits' }, units.map((u) => unitTile(u.apiName, r, { items: u.items, star: u.star === 3 }))),
        );
      }),
    ]),
  );
}

function renderEarly(ctx, f) {
  const c = loadOnce(ctx, 'metaEarly', () => ctx.api.getMetaEarly());
  const wait = pending(ctx, 'metaEarly', c, 'đội hình đầu trận');
  if (wait) return wait;
  const guard = setGuard(ctx, c.data.set);
  if (guard) return guard;
  const r = resolver(ctx);
  const stages = c.data.stages;
  const stage = stages.find((s) => s.stage === f.stage) || stages[0];
  if (!stage) return h('div', { class: 'empty' }, 'Chưa có dữ liệu');
  const list = stage.comps.filter((x) => matches(ctx.query, ...x.units.map((u) => r.champ(u).name)));
  return h('div', { class: 'stack' },
    h('div', { class: 'row wrap' },
      chipRow(stages.map((s) => [s.stage, `Giai đoạn ${s.stage}`]), stage.stage, (v) => { f.stage = v; ctx.rerender(); }),
      h('span', { class: 'grow' }),
      h('span', { class: 'muted small' }, `${c.data.sampleSize.toLocaleString('vi-VN')} trận`)),
    h('div', { class: 'muted small' }, 'Đội hình người chơi dùng ở đầu giai đoạn này và kết quả cuối trận của họ.'),
    list.map((x) => {
      const tier = avgTier(x.avg);
      const units = [...x.units].sort((a, b) => (r.champ(a).cost || 0) - (r.champ(b).cost || 0));
      return h('section', { class: `card mcomp t-${tier}` },
        h('div', { class: 'mhead' },
          h('div', { class: 'hunits munits early' }, units.map((u) => unitTile(u, r, { star: false, stars: x.stars[u] }))),
          h('div', { class: 'htraits mtraits' }, traitIcons(x.units, r)),
          h('div', { class: 'mstats' },
            stat(x.avg.toFixed(2), 'Hạng TB', `t-${tier}`),
            stat(pct(x.win), 'Thắng giao tranh'),
            x.hp != null ? stat(x.hp.toFixed(1), 'Máu TB') : null,
            stat(pct(x.share), 'Tỷ lệ chơi'))),
      );
    }),
  );
}

function renderCollab(ctx) {
  const c = loadOnce(ctx, 'metaCollab', () => ctx.api.getMetaCollab());
  const wait = pending(ctx, 'metaCollab', c, 'dữ liệu Cặp Đôi Hoàn Hảo');
  if (wait) return wait;
  const guard = setGuard(ctx, c.data.set);
  if (guard) return guard;
  const r = resolver(ctx);
  const list = c.data.groups.filter((g) => matches(ctx.query, ...g.units.map((u) => r.champ(u).name)));
  return h('div', { class: 'stack' },
    h('div', { class: 'muted small' }, 'Các nhóm tướng kích hoạt Cặp Đôi Hoàn Hảo, xếp theo hạng trung bình khi kích hoạt.'),
    list.map((g) => {
      const tier = avgTier(g.avg);
      const units = [...g.units].sort((a, b) => (r.champ(a).cost || 0) - (r.champ(b).cost || 0));
      return h('section', { class: `card mcomp t-${tier}` },
        h('div', { class: 'mhead' },
          h('div', { class: `mtier t-${tier}` }, tier),
          h('div', { class: 'hunits munits early' }, units.map((u) => unitTile(u, r))),
          h('div', { class: 'mstats' },
            stat(g.avg.toFixed(2), 'Hạng TB', `t-${tier}`),
            stat(pct(g.frequency), 'Tỷ lệ chơi'))),
        h('div', { class: 'tags' },
          g.breakpoints.map((b) => h('span', { class: 'tag' }, `${b.min}+ tướng: hạng ${b.avg.toFixed(2)} · top 4 ${pct(b.top4)} · ${pct(b.frequency)} trận`))),
      );
    }),
  );
}

export function renderMeta(ctx) {
  const f = (ctx.cache.metaFilter = ctx.cache.metaFilter || { ...loadFilters(), open: null });
  const nav = h('div', { class: 'subtabs' },
    SUBTABS.map(([id, label]) => h('button', {
      class: id === f.sub ? 'subtab active' : 'subtab',
      onclick: () => {
        f.sub = id;
        saveFilters(f);
        ctx.rerender();
      },
    }, label)));
  const body = { collab: renderCollab, early: renderEarly, pro: renderPro }[f.sub] || renderTopComps;
  return h('div', { class: 'stack' }, nav, body(ctx, f));
}
