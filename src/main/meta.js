'use strict';

const API = 'https://api-hc.metatft.com/tft-comps-api';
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

class MetaComps {
  constructor({ fetch = globalThis.fetch } = {}) {
    this.fetch = fetch;
    this.cache = new Map();
  }

  get(path) {
    const hit = this.cache.get(path);
    if (hit && Date.now() - hit.at < TTL) return hit.promise;
    const promise = this.fetch(`${API}${path}`, { headers: { Accept: 'application/json' } }).then((res) => {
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
    return { options: compOptions(opts, String(compId)), augments: a.augments || [], augmentSource: a.source_title || null };
  }
}

module.exports = { MetaComps, buildComps, compOptions, tierOf, rankParam };
