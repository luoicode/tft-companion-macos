'use strict';

const API = 'https://api-hc.metatft.com/tft-comps-api';
const STAT_API = 'https://api-hc.metatft.com/tft-stat-api';
const EARLY_API = 'https://api.metatft.com/tft-early-comps';
const TTL = 30 * 60 * 1000;
const LADDER = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];

const rankParam = (min) => LADDER.slice(Math.max(0, LADDER.indexOf(min))).join(',');
const splitList = (s, sep) => String(s || '').split(sep).map((x) => x.trim()).filter(Boolean);

function tierOf(avg) {
  if (avg < 4.25) return 'S';
  if (avg < 4.5) return 'A';
  if (avg < 4.75) return 'B';
  if (avg < 5) return 'C';
  return 'D';
}

function difficultyOf(c) {
  if (c.difficulty < -0.05) return 'easy';
  if (c.difficulty > 0.07 || c.levelling === 'Fast 9') return 'hard';
  return 'medium';
}

function placeStats(places) {
  const p = (places || []).slice(0, 8);
  const n = p.reduce((a, b) => a + b, 0);
  if (!n) return null;
  return {
    count: n,
    avg: p.reduce((a, v, i) => a + (i + 1) * v, 0) / n,
    top4: (p[0] + p[1] + p[2] + p[3]) / n,
    win: p[0] / n,
  };
}

function bestBuilds(builds) {
  const best = {};
  for (const b of builds || []) {
    if (!b.unit || !b.buildName || !b.buildName.length) continue;
    if (!best[b.unit] || b.score > best[b.unit].score) best[b.unit] = b;
  }
  const out = {};
  for (const [unit, b] of Object.entries(best)) out[unit] = { items: b.buildName, avg: b.avg, count: b.count };
  return out;
}

// Pick rate is players on the comp per 8-player lobby, as shown on metatft.com.
function buildComps(data, stats, minPick = 0.05) {
  const d = data.results.data;
  const rows = (stats && stats.results) || [];
  const total = rows.find((r) => r.cluster === '');
  const players = total ? total.places[0] : 0;
  const byCluster = new Map(rows.filter((r) => r.cluster).map((r) => [String(r.cluster), r.places]));
  const comps = [];
  for (const c of Object.values(d.cluster_details || {})) {
    const id = String(c.Cluster);
    const s = placeStats(byCluster.get(id));
    if (!s || !players) continue;
    const pick = (s.count * 8) / players;
    if (pick < minPick) continue;
    comps.push({
      id,
      name: (c.name || []).map((n) => ({ type: n.type, apiName: n.name })),
      units: splitList(c.units_string, ','),
      stars: c.stars || [],
      levelling: c.levelling || '',
      difficulty: difficultyOf(c),
      builds: bestBuilds(c.builds),
      ...s,
      pick,
      tier: tierOf(s.avg),
    });
  }
  comps.sort((a, b) => a.avg - b.avg);
  const adj = stats && stats.filter_adjustment;
  const widenedTo = adj && adj.override_applied
    ? LADDER.find((r) => String(adj.new_rank_filter).split(',').includes(r)) || null
    : null;
  return { set: d.tft_set, clusterId: d.cluster_id, players, updated: (stats && stats.updated) || null, widenedTo, comps };
}

function compOptions(opts, id) {
  const byLevel = (opts && opts.results && opts.results.options && opts.results.options[id]) || {};
  return Object.entries(byLevel)
    .map(([level, list]) => {
      const best = [...(list || [])].sort((a, b) => b.score - a.score)[0];
      return best ? { level: Number(level), units: splitList(best.units_list, '&'), count: best.count } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.level - b.level);
}

function boardOf(positions) {
  return Object.entries(positions || {})
    .map(([pos, u]) => ({
      pos: Number(pos),
      apiName: u && u.apiName,
      items: ((u && u.items) || []).map((i) => i && i.apiName).filter(Boolean),
      star: (u && u.tier) || 1,
    }))
    .filter((u) => u.apiName && Number.isInteger(u.pos) && u.pos >= 0 && u.pos < 28);
}

const augList = (list) => (list || []).map((a) => (typeof a === 'string' ? a : a && a.apiName)).filter(Boolean);

const GUIDE_TAG = /^TFT_Custom_(Econ|Difficulty)_(.+)$/;

function guideOf(ref) {
  const c = ref.content || {};
  const tags = {};
  for (const t of c.titleImages || []) {
    const m = GUIDE_TAG.exec((t && t.apiName) || '');
    if (m) tags[m[1].toLowerCase()] = m[2];
  }
  const variations = [{ title: c.default_variation_name || 'Mặc định', board: boardOf(c.unit_positions), augments: augList(c.augments), notes: c.notes || '' }];
  for (const v of c.variations || []) {
    if (v.type === 'tierlist') {
      const tiers = (v.tiers || [])
        .map((t) => ({ label: t.label, augments: (t.content || []).filter((x) => x.type === 'augment').map((x) => x.apiName) }))
        .filter((t) => t.augments.length);
      if (tiers.length) variations.push({ title: v.title, augmentTiers: tiers });
    } else {
      variations.push({ title: v.title, board: boardOf(v.unit_positions), augments: augList(v.augments), notes: v.notes || '' });
    }
  }
  return { id: ref.content_id, title: (ref.metadata && ref.metadata.title) || '', econ: tags.econ || null, difficulty: tags.difficulty || null, variations };
}

function buildPro(raw) {
  const refs = new Map((raw.refs || []).map((r) => [`#/comp/${r.content_id}`, r]));
  const comps = ((raw.content && raw.content.comps) || [])
    .map((e) => {
      const ref = refs.get(e && e.data && e.data.$ref);
      return ref ? { tier: e.tier || null, ...guideOf(ref) } : null;
    })
    .filter(Boolean);
  return {
    title: (raw.metadata && raw.metadata.title) || '',
    author: (raw.author && raw.author.riotid) || '',
    rating: (raw.ranked && raw.ranked.rating) || null,
    updated: raw.updated_at || null,
    comps,
  };
}

function commonStar(byStar) {
  let best = 1;
  let n = -1;
  for (const [k, v] of Object.entries(byStar || {})) {
    if ((v.matchup_count || 0) > n) {
      n = v.matchup_count || 0;
      best = parseInt(k, 10) || 1;
    }
  }
  return best;
}

function buildEarly(raw) {
  const stages = Object.entries(raw.comps_overview || {})
    .map(([key, s]) => {
      const total = (s.stats && s.stats.final_place_count) || 0;
      const comps = (s.comps || [])
        .filter((c) => c.stats && c.stats.final_place_count)
        .map((c) => ({
          id: String(c.cluster),
          units: splitList(c.name, ','),
          stars: Object.fromEntries(Object.entries(c.units || {}).map(([u, by]) => [u, commonStar(by)])),
          avg: c.stats.final_place_avg,
          win: c.stats.matchup_winrate,
          hp: c.stats.avg_hp,
          count: c.stats.final_place_count,
          share: total ? c.stats.final_place_count / total : 0,
        }))
        .sort((a, b) => a.avg - b.avg);
      return { stage: Number(key.replace(/\D/g, '')), comps };
    })
    .sort((a, b) => a.stage - b.stage);
  return { set: raw.tft_set, sampleSize: raw.sampleSize || 0, updated: raw.lastUpdated || null, stages };
}

function buildCollab(raw) {
  const groups = (raw.groups || [])
    .filter((g) => g.active && g.active.avg != null && g.active.frequency > 0.001)
    .map((g) => ({
      id: g.collab_group,
      units: g.units || [],
      frequency: g.active.frequency,
      avg: g.active.avg,
      breakpoints: (g.breakpoints || []).map((b) => ({
        min: b.min_units,
        frequency: b.frequency,
        avg: b.avg,
        top4: b.count ? b.top_4s / b.count : 0,
        win: b.count ? b.wins / b.count : 0,
      })),
    }))
    .sort((a, b) => a.avg - b.avg);
  return { set: raw.tft_set, updated: raw.updated || null, groups };
}

class MetaComps {
  constructor({ fetch = globalThis.fetch } = {}) {
    this.fetch = fetch;
    this.cache = new Map();
  }

  get(path) {
    const hit = this.cache.get(path);
    if (hit && Date.now() - hit.at < TTL) return hit.promise;
    const url = /^https:/.test(path) ? path : `${API}${path}`;
    const promise = this.fetch(url, { headers: { Accept: 'application/json' } }).then((res) => {
      if (!res.ok) throw new Error(`MetaTFT trả về HTTP ${res.status}`);
      return res.json();
    });
    this.cache.set(path, { at: Date.now(), promise });
    promise.catch(() => this.cache.delete(path));
    return promise;
  }

  async clusterId() {
    const data = await this.get('/comps_data?queue=1100');
    return { data, id: data.results.data.cluster_id };
  }

  async comps({ rank = 'EMERALD', days = 3 } = {}) {
    const { data, id } = await this.clusterId();
    const d = [1, 3, 7].includes(Number(days)) ? Number(days) : 3;
    const stats = await this.get(
      `/comps_stats?queue=1100&patch=current&days=${d}&rank=${rankParam(rank)}&permit_filter_adjustment=true&cluster_id=${id}`,
    );
    return buildComps(data, stats);
  }

  async comp(compId) {
    const { id } = await this.clusterId();
    const [opts, aug] = await Promise.all([
      this.get(`/comp_options?cluster_id=${id}`),
      this.get(`/comp_augment_tiers?cluster_id=${id}`).catch(() => null),
    ]);
    const a = (aug && aug.results && aug.results[compId]) || {};
    const pro = a.source_title ? await this.pro().catch(() => null) : null;
    const guide = (pro && pro.comps.find((c) => c.title === a.source_title)) || null;
    return { options: compOptions(opts, String(compId)), augments: a.augments || [], augmentSource: a.source_title || null, guide };
  }

  async pro() {
    return buildPro(await this.get(`${STAT_API}/pro-comps`));
  }

  async early() {
    return buildEarly(await this.get(`${EARLY_API}/comps_overview`));
  }

  async collab() {
    return buildCollab(await this.get(`${STAT_API}/collab`));
  }
}

module.exports = { MetaComps, buildComps, compOptions, tierOf, rankParam, buildPro, buildEarly, buildCollab };
