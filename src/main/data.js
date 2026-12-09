'use strict';

const fs = require('fs');
const path = require('path');
const { formatDesc, formatTraitDesc, formatValue } = require('./format');

const CDRAGON = 'https://raw.communitydragon.org/latest';
const CACHE_VERSION = 2;
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

function iconUrl(p) {
  if (!p) return null;
  return `${CDRAGON}/game/${p.toLowerCase().replace(/\.(tex|dds)$/, '.png')}`;
}

function augmentTier(a) {
  const src = `${a.icon || ''} ${a.apiName}`.toLowerCase();
  if (/(-iii|_iii|3)(\.tex|\.png|\b)/.test(src) || /prismatic/.test(src)) return 3;
  if (/(-ii|_ii|2)(\.tex|\.png|\b)/.test(src) || /gold/.test(src)) return 2;
  if (/(-i|_i|1)(\.tex|\.png|\b)/.test(src) || /silver/.test(src)) return 1;
  return 0;
}

function itemCategory(item) {
  const api = item.apiName;
  if ((item.tags || []).includes('component')) return 'component';
  if (/EmblemItem|Emblem$/i.test(api)) return 'emblem';
  if (/Radiant/i.test(api)) return 'radiant';
  if (/_Artifact_|Ornn/i.test(api)) return 'artifact';
  if (item.composition && item.composition.length === 2) return 'completed';
  return 'other';
}

// Some ability numbers are computed in-game and have no variable; list the raw variables instead.
function compactAbility(ability) {
  const variables = ability.variables || [];
  const desc = formatDesc(ability.desc, Object.fromEntries(variables.map((v) => [v.name, v.value])));
  const values = desc.includes('?')
    ? variables
        .filter((v) => Array.isArray(v.value) && v.value.slice(1, 4).some((x) => x))
        .map((v) => [v.name, formatValue(v.value, 1)])
    : undefined;
  return { name: ability.name, icon: iconUrl(ability.icon), desc, values };
}

function itemName(item) {
  return formatDesc(item.name, item.effects).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
}

function compactItem(item) {
  return {
    apiName: item.apiName,
    name: itemName(item),
    icon: iconUrl(item.icon),
    desc: formatDesc(item.desc, item.effects),
    composition: item.composition || [],
    category: itemCategory(item),
    unique: !!item.unique,
  };
}

function pickTraitByName(traits) {
  const byName = new Map();
  for (const t of traits) {
    const prev = byName.get(t.name);
    if (!prev || t.apiName.length < prev.apiName.length) byName.set(t.name, t);
  }
  return byName;
}

function compactSet(set, itemsByApi) {
  const traitByName = pickTraitByName(set.traits);
  const traits = set.traits
    .filter((t) => traitByName.get(t.name) === t)
    .map((t) => ({
      apiName: t.apiName,
      name: t.name,
      icon: iconUrl(t.icon),
      desc: formatTraitDesc(t.desc, t.effects || []),
      effects: (t.effects || []).map((e) => ({ min: e.minUnits, max: e.maxUnits, style: e.style })),
    }));

  const champions = set.champions
    .filter((c) => c.traits && c.traits.length && c.cost >= 1 && c.cost <= 5)
    .map((c) => ({
      apiName: c.apiName,
      name: c.name,
      cost: c.cost,
      role: c.role || null,
      icon: iconUrl(c.squareIcon || c.tileIcon || c.icon),
      traits: c.traits.map((n) => (traitByName.get(n) || { apiName: n }).apiName),
      ability: c.ability ? compactAbility(c.ability) : null,
      stats: c.stats || {},
    }))
    .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));

  const usedTraits = new Set(champions.flatMap((c) => c.traits));
  const items = set.items.map((a) => itemsByApi.get(a)).filter(Boolean).map(compactItem);
  const augments = set.augments
    .map((a) => itemsByApi.get(a))
    .filter(Boolean)
    .map((a) => ({ ...compactItem(a), tier: augmentTier(a) }));

  return {
    number: set.number,
    mutator: set.mutator,
    name: set.name,
    champions,
    traits: traits.filter((t) => usedTraits.has(t.apiName)),
    items: items.filter((i) => i.category !== 'other' && i.name && !/^tft_item_/i.test(i.name)),
    augments: augments.filter((a) => a.name && a.desc && !a.name.includes('?')),
  };
}

function isStandardSet(s) {
  return /^TFTSet\d+$/.test(s.mutator);
}

function compact(raw) {
  const itemsByApi = new Map(raw.items.map((i) => [i.apiName, i]));
  const sets = raw.setData.filter(isStandardSet).map((s) => compactSet(s, itemsByApi));
  sets.sort((a, b) => b.number - a.number);

  const champions = {};
  const traits = {};
  for (const s of [...sets].reverse()) {
    for (const c of s.champions) champions[c.apiName] = { name: c.name, cost: c.cost, icon: c.icon };
    for (const t of s.traits) traits[t.apiName] = { name: t.name, icon: t.icon };
  }
  for (const s of raw.setData) {
    for (const t of s.traits) if (!traits[t.apiName]) traits[t.apiName] = { name: t.name, icon: iconUrl(t.icon) };
    for (const c of s.champions) {
      if (!champions[c.apiName]) champions[c.apiName] = { name: c.name, cost: c.cost, icon: iconUrl(c.squareIcon || c.icon) };
    }
  }
  const items = {};
  for (const i of raw.items) {
    if (i.name) items[i.apiName] = { name: itemName(i), icon: iconUrl(i.icon), isAugment: !!i.isAugment };
  }

  const live = sets.find((s) => s.name === `Set${s.number}`) || sets[0];
  return {
    version: CACHE_VERSION,
    defaultSet: live ? live.number : null,
    sets,
    lookup: { champions, traits, items },
  };
}

class DataStore {
  constructor(cacheDir, fetchImpl = fetch) {
    this.cacheDir = cacheDir;
    this.fetch = fetchImpl;
    this.data = null;
  }

  cachePath(lang) {
    return path.join(this.cacheDir, `tft-data-${lang}.json`);
  }

  readCache(lang) {
    try {
      const cached = JSON.parse(fs.readFileSync(this.cachePath(lang), 'utf8'));
      if (cached.version !== CACHE_VERSION) return null;
      return cached;
    } catch {
      return null;
    }
  }

  async download(lang) {
    const res = await this.fetch(`${CDRAGON}/cdragon/tft/${lang}.json`);
    if (!res.ok) throw new Error(`Community Dragon trả về HTTP ${res.status}`);
    const data = compact(await res.json());
    data.lang = lang;
    data.fetchedAt = Date.now();
    fs.mkdirSync(this.cacheDir, { recursive: true });
    fs.writeFileSync(this.cachePath(lang), JSON.stringify(data));
    return data;
  }

  async load(lang, { force = false } = {}) {
    const cached = this.readCache(lang);
    const fresh = cached && Date.now() - cached.fetchedAt < MAX_AGE_MS;
    if (cached && fresh && !force) {
      this.data = cached;
      return cached;
    }
    try {
      this.data = await this.download(lang);
    } catch (err) {
      if (!cached) throw err;
      this.data = { ...cached, stale: true, error: String(err.message || err) };
    }
    return this.data;
  }
}

module.exports = { DataStore, compact, iconUrl, augmentTier };
