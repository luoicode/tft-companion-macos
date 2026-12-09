'use strict';

const { EventEmitter } = require('events');

const QUEUE_NAMES = {
  1090: 'Thường',
  1100: 'Xếp hạng',
  1130: 'Siêu Tốc',
  1160: 'Song Đấu',
  1170: 'Fortune\'s Favor',
  1210: 'Choncc',
  6000: 'Sự kiện',
};

const RANK_QUEUES = {
  RANKED_TFT: 'Xếp hạng',
  RANKED_TFT_DOUBLE_UP: 'Song Đấu',
  RANKED_TFT_PAIRS: 'Song Đấu',
  RANKED_TFT_TURBO: 'Siêu Tốc',
};

function simplifyRank(stats) {
  const map = (stats && stats.queueMap) || {};
  const out = {};
  for (const [q, label] of Object.entries(RANK_QUEUES)) {
    const r = map[q];
    if (!r || (q === 'RANKED_TFT_PAIRS' && out.RANKED_TFT_DOUBLE_UP)) continue;
    if (q === 'RANKED_TFT_TURBO') {
      if (r.ratedTier && r.ratedTier !== 'NONE') out[q] = { label, tier: r.ratedTier, rating: r.ratedRating };
      continue;
    }
    if (!r.tier || r.tier === 'NONE' || r.tier === '') continue;
    out[q] = { label, tier: r.tier, division: r.division, lp: r.leaguePoints, wins: r.wins, losses: r.losses };
  }
  return out;
}

const METATFT_API = 'https://api.metatft.com/public/profile';

// Riot Client presence: `private` carries "TIER,DIVISION,QUEUE"; `packedData` is base64 JSON with the activity.
function parsePresence(p) {
  const out = { rank: {}, progress: null, location: null };
  try {
    const priv = JSON.parse(Buffer.from(p.private || '', 'base64').toString('utf8') || '{}');
    const [tier, division, queue] = String(priv.accountRank || '').split(',');
    if (tier && RANK_QUEUES[queue]) out.rank[queue] = { label: RANK_QUEUES[queue], tier, division };
  } catch {
    /* private presence is optional */
  }
  try {
    const packed = JSON.parse(Buffer.from(p.packedData || '', 'base64').toString('utf8') || '{}');
    const activity = packed.activity || {};
    out.progress = (activity.progress && activity.progress.value) || null;
    out.location = activity.location || null;
  } catch {
    /* packedData is optional */
  }
  return out;
}

// Riot ID based history from MetaTFT's public profile API (the standalone TFT app has no local match history).
function parseMetaMatch(m) {
  const s = m.summary || {};
  return {
    id: m.riot_match_id,
    time: m.match_timestamp,
    length: m.game_duration,
    queueId: m.queue_id,
    queue: QUEUE_NAMES[m.queue_id] || `Queue ${m.queue_id}`,
    set: Number(String(m.tft_set || '').replace(/\D/g, '')) || null,
    placement: m.placement,
    level: s.level,
    lastRound: s.last_round,
    damage: s.total_damage_to_players,
    augments: s.augments || [],
    traits: (s.traits || [])
      .map((t) => {
        const match = String(t).match(/^(.*)_(\d+)$/);
        const tier = match ? Number(match[2]) : 1;
        return { name: match ? match[1] : t, units: null, style: Math.min(4, tier), tier };
      })
      .sort((a, b) => b.style - a.style),
    units: (s.units || []).map((u) => ({ id: u.character_id, star: u.tier, rarity: null, items: u.itemNames || [] })),
    lobby: [],
  };
}

function metaRank(ranked) {
  const m = ranked && String(ranked.rating_text || '').match(/^([A-Z]+)\s*([IV]*)\s*(\d+)\s*LP/);
  if (!m) return null;
  return { RANKED_TFT: { label: RANK_QUEUES.RANKED_TFT, tier: m[1], division: m[2] || undefined, lp: Number(m[3]) } };
}

function parseMatch(game, puuid) {
  const info = game.json || game.info || game;
  const participants = info.participants || [];
  const me = participants.find((p) => p.puuid === puuid);
  if (!me) return null;
  return {
    id: (game.metadata && game.metadata.match_id) || String(info.game_datetime),
    time: info.game_datetime,
    length: info.game_length,
    queueId: info.queue_id,
    queue: QUEUE_NAMES[info.queue_id] || info.tft_game_type || `Queue ${info.queue_id}`,
    set: info.tft_set_number,
    placement: me.placement,
    level: me.level,
    lastRound: me.last_round,
    damage: me.total_damage_to_players,
    augments: me.augments || [],
    traits: (me.traits || [])
      .filter((t) => t.tier_current > 0)
      .sort((a, b) => b.style - a.style || b.num_units - a.num_units)
      .map((t) => ({ name: t.name, units: t.num_units, style: t.style, tier: t.tier_current })),
    units: (me.units || [])
      .map((u) => ({ id: u.character_id, star: u.tier, rarity: u.rarity, items: u.itemNames || u.items || [] }))
      .sort((a, b) => b.rarity - a.rarity || b.star - a.star),
    lobby: participants
      .map((p) => ({ name: p.riotIdGameName || null, placement: p.placement, me: p.puuid === puuid }))
      .sort((a, b) => a.placement - b.placement),
  };
}

function summarize(matches) {
  const n = matches.length;
  if (!n) return { games: 0 };
  const placements = Array(8).fill(0);
  let sum = 0;
  const traitCount = {};
  const unitCount = {};
  for (const m of matches) {
    const p = m.placement;
    if (p >= 1 && p <= 8) placements[p - 1] += 1;
    sum += p;
    for (const t of m.traits.filter((x) => x.style >= 2)) traitCount[t.name] = (traitCount[t.name] || 0) + 1;
    for (const u of m.units) {
      const c = (unitCount[u.id] = unitCount[u.id] || { games: 0, placementSum: 0 });
      c.games += 1;
      c.placementSum += p;
    }
  }
  const top = (obj, k) =>
    Object.entries(obj)
      .sort((a, b) => (b[1].games || b[1]) - (a[1].games || a[1]))
      .slice(0, k);
  return {
    games: n,
    avgPlacement: sum / n,
    top4Rate: placements.slice(0, 4).reduce((a, b) => a + b, 0) / n,
    winRate: placements[0] / n,
    placements,
    topTraits: top(traitCount, 6).map(([name, games]) => ({ name, games })),
    topUnits: top(unitCount, 8).map(([id, v]) => ({ id, games: v.games, avg: v.placementSum / v.games })),
  };
}

class GameService extends EventEmitter {
  constructor({ lcu, live, riot = null, fetchImpl = (...a) => fetch(...a), pollMs = 3000 }) {
    super();
    this.lcu = lcu;
    this.live = live;
    this.riot = riot;
    this.fetch = fetchImpl;
    this.pollMs = pollMs;
    this.state = { connected: false, summoner: null, rank: null, phase: 'None', inGame: false, game: null, lobby: [] };
    this.rankCache = new Map();
    this.lobbyKey = null;
    this.timer = null;
  }

  start() {
    const loop = async () => {
      try {
        await this.tick();
      } catch (err) {
        this.emit('error', err);
      }
      this.timer = setTimeout(loop, this.pollMs);
    };
    loop();
  }

  stop() {
    clearTimeout(this.timer);
  }

  update(patch) {
    const next = { ...this.state, ...patch };
    if (JSON.stringify(next) !== JSON.stringify(this.state)) {
      const prevPhase = this.state.phase;
      this.state = next;
      this.emit('state', this.state);
      if (prevPhase === 'InProgress' && next.phase !== 'InProgress') this.emit('gameEnded');
    }
  }

  async tick() {
    let phase;
    try {
      phase = await this.lcu.get('/lol-gameflow/v1/gameflow-phase');
    } catch {
      this.lobbyKey = null;
      const riotState = await this.riotState();
      if (riotState) return this.update(riotState);
      return this.update({ connected: false, source: null, summoner: null, rank: null, phase: 'None', inGame: false, game: null, lobby: [] });
    }

    const patch = { connected: true, source: 'lcu', phase };
    if (!this.state.summoner || !this.state.connected) {
      patch.summoner = await this.safe('/lol-summoner/v1/current-summoner');
      patch.rank = simplifyRank(await this.safe('/lol-ranked/v1/current-ranked-stats'));
    }

    if (phase === 'InProgress' || phase === 'GameStart' || phase === 'ChampSelect') {
      const session = await this.safe('/lol-gameflow/v1/session');
      const isTFT = !!(session && session.map && session.map.gameMode === 'TFT');
      patch.game = isTFT ? await this.liveInfo(session) : null;
      patch.inGame = isTFT && phase === 'InProgress';
      patch.lobby = isTFT ? await this.lobby(session) : [];
    } else {
      this.lobbyKey = null;
      Object.assign(patch, { inGame: false, game: null, lobby: [] });
      if (phase === 'EndOfGame' || phase === 'Lobby') patch.rank = simplifyRank(await this.safe('/lol-ranked/v1/current-ranked-stats'));
    }
    this.update(patch);
  }

  async riotState() {
    if (!this.riot) return null;
    let session;
    let presences;
    try {
      session = await this.riot.get('/chat/v1/session');
      presences = await this.riot.get('/chat/v4/presences');
    } catch {
      return null;
    }
    const mine = ((presences && presences.presences) || []).find((p) => p.puuid === session.puuid && p.product === 'teamfighttactics');
    if (!mine) return null;
    const info = parsePresence(mine);
    let live = null;
    try {
      live = await this.live.get('/liveclientdata/allgamedata');
    } catch {
      /* only up during a match */
    }
    const inGame = !!live || (!!info.progress && info.progress !== 'NotInGame');
    const game = inGame
      ? {
          queue: 'TFT',
          gameTime: live && live.gameData && live.gameData.gameTime,
          level: live && live.activePlayer && live.activePlayer.level,
          gold: live && live.activePlayer && live.activePlayer.currentGold,
        }
      : null;
    return {
      connected: true,
      source: 'riot',
      summoner: { puuid: session.puuid, gameName: session.game_name, tagLine: session.game_tag, platform: mine.platform || null },
      rank: Object.keys(info.rank).length ? info.rank : (this.state.source === 'riot' && this.state.rank) || {},
      phase: inGame ? 'InProgress' : 'None',
      activity: info.progress,
      inGame,
      game,
      lobby: [],
    };
  }

  async metaGet(url) {
    const res = await this.fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`MetaTFT trả về HTTP ${res.status}`);
    return res.json();
  }

  async metaHistory(count) {
    const s = this.state.summoner;
    if (!s || !s.platform) throw new Error('Chưa biết máy chủ của tài khoản');
    const id = `${encodeURIComponent(s.platform)}/${encodeURIComponent(s.gameName)}/${encodeURIComponent(s.tagLine)}`;
    for (let i = 0; i < 4; i += 1) {
      const r = await this.metaGet(`${METATFT_API}/refresh_by_riotid/${id}?source=tft_companion_macos`).catch(() => null);
      if (!r || r.status !== 'queued') break;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    const res = await this.metaGet(`${METATFT_API}/lookup_by_riotid/${id}?source=tft_companion_macos`);
    if (res.Error) throw new Error(String(res.details || res.Error));
    const matches = (res.matches || []).map(parseMetaMatch).sort((a, b) => b.time - a.time).slice(0, count);
    const rank = metaRank(res.ranked);
    if (rank) this.update({ rank: { ...this.state.rank, ...rank } });
    return { summoner: s, matches, summary: summarize(matches), source: 'metatft' };
  }

  async safe(path) {
    try {
      return await this.lcu.get(path);
    } catch {
      return null;
    }
  }

  async liveInfo(session) {
    const queue = session.gameData && session.gameData.queue;
    const info = { queueId: queue && queue.id, queue: (queue && (QUEUE_NAMES[queue.id] || queue.description)) || 'TFT' };
    try {
      const all = await this.live.get('/liveclientdata/allgamedata');
      info.gameTime = all.gameData && all.gameData.gameTime;
      info.level = all.activePlayer && all.activePlayer.level;
      info.gold = all.activePlayer && all.activePlayer.currentGold;
    } catch {
      /* live API is only up while the game window is running */
    }
    return info;
  }

  async lobby(session) {
    const gd = session.gameData || {};
    const players = [...(gd.teamOne || []), ...(gd.teamTwo || [])].filter((p) => p && p.puuid);
    const key = players.map((p) => p.puuid).join(',');
    if (key && key === this.lobbyKey) return this.state.lobby;
    this.lobbyKey = key;
    this.rankCache.clear();
    const me = this.state.summoner && this.state.summoner.puuid;
    return Promise.all(
      players.map(async (p) => {
        if (!this.rankCache.has(p.puuid)) {
          this.rankCache.set(p.puuid, simplifyRank(await this.safe(`/lol-ranked/v1/ranked-stats/${p.puuid}`)));
        }
        return {
          puuid: p.puuid,
          name: p.gameName || p.summonerName || p.riotIdGameName || 'Ẩn danh',
          tag: p.tagLine || null,
          me: p.puuid === me,
          rank: this.rankCache.get(p.puuid),
        };
      }),
    );
  }

  async history(count = 20) {
    if (this.state.source === 'riot') return this.metaHistory(count);
    let summoner = this.state.summoner;
    if (!summoner) summoner = await this.lcu.get('/lol-summoner/v1/current-summoner');
    const res = await this.lcu.get(`/lol-match-history/v1/products/tft/${summoner.puuid}/matches?begin=0&count=${count}`);
    const matches = ((res && res.games) || []).map((g) => parseMatch(g, summoner.puuid)).filter(Boolean);
    matches.sort((a, b) => b.time - a.time);
    return { summoner, matches, summary: summarize(matches) };
  }
}

module.exports = { GameService, parseMatch, parseMetaMatch, parsePresence, metaRank, summarize, simplifyRank };
