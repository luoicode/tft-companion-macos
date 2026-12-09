import { h, img, matchStyleClass, timeAgo, duration, escapeText, matches } from '../util.js';
import { setBuilderUnits } from './builder.js';

function placementClass(p) {
  if (p === 1) return 'p1';
  if (p <= 4) return 'top4';
  return 'bot4';
}

function unitView(u, lookup) {
  const c = lookup.champions[u.id] || { name: u.id, cost: (u.rarity ?? 0) + 1 };
  const cost = c.cost && c.cost <= 5 ? c.cost : Math.min(5, (u.rarity ?? 0) + 1);
  return h('div', { class: `hunit cost-${cost}`, tip: `<b>${escapeText(c.name)}</b> ${'★'.repeat(u.star || 1)}` },
    h('span', { class: 'stars' }, '★'.repeat(u.star || 1)),
    img(c.icon, 'champ-img'),
    h('div', { class: 'hitems' },
      u.items.map((i) => {
        const it = lookup.items[i];
        return it ? img(it.icon, 'item-img xxs') : null;
      }),
    ),
  );
}

function matchCard(m, lookup, ctx) {
  const traitIcons = m.traits.map((t) => {
    const def = lookup.traits[t.name] || { name: t.name };
    return h('span', { class: `htrait ${matchStyleClass(t.style)}`, tip: `<b>${escapeText(def.name)}</b>${t.units ? ` (${t.units})` : ''}` }, img(def.icon, 'trait-icon sm'));
  });
  const augments = m.augments.map((a) => {
    const it = lookup.items[a];
    return it ? h('span', { tip: `<b>${escapeText(it.name)}</b>` }, img(it.icon, 'aug-img sm')) : null;
  });
  const set = ctx.data.sets.find((s) => s.number === m.set);
  return h('section', { class: `card match ${placementClass(m.placement)}` },
    h('div', { class: 'placement' }, `#${m.placement}`),
    h('div', { class: 'grow' },
      h('div', { class: 'row match-head' },
        h('b', {}, m.queue),
        h('span', { class: 'muted small' }, `${timeAgo(m.time)} · ${duration(m.length)} · Cấp ${m.level} · Mùa ${m.set}`),
        h('div', { class: 'spacer' }),
        set ? h('button', { class: 'small-btn', title: 'Mở đội hình này trong tab Đội hình', onclick: async () => {
          setBuilderUnits(set, m.units.map((u) => (lookup.champions[u.id] && lookup.champions[u.id].apiName) || u.id));
          if (set.number !== ctx.set.number) ctx.settings = await ctx.api.setSettings({ setNumber: set.number });
          ctx.setTab('builder');
        } }, 'Xếp lại') : null,
      ),
      h('div', { class: 'row wrap' }, h('div', { class: 'htraits' }, traitIcons), h('div', { class: 'haugs' }, augments)),
      h('div', { class: 'hunits' }, m.units.map((u) => unitView(u, lookup))),
    ),
  );
}

function summaryView(sum, lookup) {
  if (!sum.games) return null;
  const max = Math.max(...sum.placements, 1);
  return h('section', { class: 'card' },
    h('h3', {}, `${sum.games} trận gần nhất`),
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('b', {}, sum.avgPlacement.toFixed(2)), h('span', {}, 'Hạng TB')),
      h('div', { class: 'stat' }, h('b', {}, `${Math.round(sum.top4Rate * 100)}%`), h('span', {}, 'Top 4')),
      h('div', { class: 'stat' }, h('b', {}, `${Math.round(sum.winRate * 100)}%`), h('span', {}, 'Top 1')),
    ),
    h('div', { class: 'bars' },
      sum.placements.map((n, i) =>
        h('div', { class: 'bar-col', tip: `Hạng ${i + 1}: ${n} trận` },
          h('div', { class: `bar ${placementClass(i + 1)}`, style: { height: `${(n / max) * 100}%` } }),
          h('span', {}, i + 1),
        ),
      ),
    ),
    sum.topTraits.length
      ? h('div', { class: 'row wrap' }, h('span', { class: 'muted small' }, 'Tộc/hệ hay chơi:'),
          sum.topTraits.map((t) => {
            const def = lookup.traits[t.name] || { name: t.name };
            return h('span', { class: 'tag' }, img(def.icon, 'trait-icon xs'), ` ${def.name} ×${t.games}`);
          }))
      : null,
    sum.topUnits.length
      ? h('div', { class: 'row wrap' }, h('span', { class: 'muted small' }, 'Tướng hay dùng:'),
          sum.topUnits.map((u) => {
            const c = lookup.champions[u.id] || { name: u.id };
            return h('span', { class: 'tag', tip: `${escapeText(c.name)}: ${u.games} trận, hạng TB ${u.avg.toFixed(2)}` }, img(c.icon, `mini cost-${c.cost}`), ` ${u.avg.toFixed(1)}`);
          }))
      : null,
  );
}

export function renderHistory(ctx) {
  const lookup = ctx.data.lookup;
  const cache = ctx.cache.history;
  const root = h('div', { class: 'stack' });

  const load = (count) => {
    ctx.cache.history = { loading: true, count };
    ctx.api
      .getHistory(count)
      .then((res) => (ctx.cache.history = { ...res, count }))
      .catch((err) => (ctx.cache.history = { error: err.message || String(err), count }))
      .finally(() => ctx.tab === 'history' && ctx.rerender());
  };

  if (!cache) {
    if (!(ctx.state && ctx.state.connected)) {
      root.append(h('div', { class: 'empty' }, h('h2', {}, 'Cần mở TFT'), h('p', {}, 'Mở app Teamfight Tactics (hoặc League of Legends) và đăng nhập để xem lịch sử đấu.'), h('button', { onclick: () => load(20) }, 'Thử lại')));
      return root;
    }
    load(20);
    root.append(h('div', { class: 'empty' }, 'Đang tải lịch sử đấu…'));
    return root;
  }
  if (cache.loading) return h('div', { class: 'empty' }, 'Đang tải lịch sử đấu…');
  if (cache.error) {
    root.append(h('div', { class: 'empty error' }, `Không tải được lịch sử: ${cache.error.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, h('br'), h('button', { onclick: () => load(cache.count || 20) }, 'Thử lại')));
    return root;
  }

  const list = cache.matches.filter((m) =>
    matches(ctx.query, m.queue, ...m.units.map((u) => (lookup.champions[u.id] || {}).name), ...m.traits.map((t) => (lookup.traits[t.name] || {}).name)),
  );
  root.append(
    h('div', { class: 'row' },
      h('div', { class: 'grow muted small' }, cache.summoner ? `${cache.summoner.gameName || cache.summoner.displayName}${cache.summoner.tagLine ? ` #${cache.summoner.tagLine}` : ''}` : ''),
      h('select', { onchange: (e) => load(Number(e.target.value)) },
        [10, 20, 50, 100].map((n) => h('option', { value: n, selected: n === cache.count }, `${n} trận`))),
      h('button', { onclick: () => load(cache.count || 20) }, 'Làm mới'),
    ),
    cache.source === 'metatft' ? h('div', { class: 'muted small' }, 'Lịch sử lấy từ MetaTFT theo Riot ID (app TFT riêng không lưu lịch sử trên máy). Trận vừa xong có thể mất vài phút mới hiện.') : null,
    summaryView(cache.summary, lookup),
    ...list.map((m) => matchCard(m, lookup, ctx)),
    cache.matches.length ? null : h('div', { class: 'empty' }, 'Chưa có trận TFT nào'),
  );
  return root;
}
