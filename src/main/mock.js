'use strict';

const QUEUES = [1100, 1100, 1100, 1090, 1130, 1160];

function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

function pick(rand, arr) {
  return arr[Math.floor(rand() * arr.length)];
}

function buildParticipant(rand, set, puuid, placement, name) {
  const champs = set.champions;
  const completed = set.items.filter((i) => i.category === 'completed').map((i) => i.apiName);
  const augs = set.augments.map((a) => a.apiName);
  const level = 7 + Math.floor(rand() * 3);
  const units = [];
  const used = new Set();
  while (units.length < level) {
    const c = pick(rand, champs);
    if (used.has(c.apiName)) continue;
    used.add(c.apiName);
    const nItems = rand() < 0.35 ? Math.floor(rand() * 4) : 0;
    units.push({
      character_id: c.apiName,
      tier: rand() < 0.3 ? 3 : rand() < 0.7 ? 2 : 1,
      rarity: c.cost - 1,
      itemNames: Array.from({ length: nItems }, () => pick(rand, completed)),
    });
  }
  const counts = {};
  for (const u of units) for (const t of champs.find((c) => c.apiName === u.character_id).traits) counts[t] = (counts[t] || 0) + 1;
  const traits = Object.entries(counts).map(([traitName, n]) => {
    const def = set.traits.find((t) => t.apiName === traitName);
    const active = def ? def.effects.filter((e) => n >= e.min) : [];
    const tier = active.length;
    return {
      name: traitName,
      num_units: n,
      tier_current: tier,
      tier_total: def ? def.effects.length : 1,
      style: tier ? Math.min(4, tier) : 0,
    };
  });
  return {
    puuid,
    riotIdGameName: name,
    riotIdTagline: 'VN2',
    placement,
    level,
    last_round: 20 + Math.floor((9 - placement) * 3 + rand() * 4),
    gold_left: Math.floor(rand() * 40),
    total_damage_to_players: Math.floor(rand() * 150),
    players_eliminated: Math.floor(rand() * 3),
    augments: [pick(rand, augs), pick(rand, augs), pick(rand, augs)],
    traits,
    units,
  };
}

function createMock(getData) {
  const me = { puuid: 'mock-puuid-me', gameName: 'HuyTFT', tagLine: 'VN2', summonerLevel: 312, profileIconId: 29 };
  const lobbyNames = ['HuyTFT', 'Sát Thủ Bóng Đêm', 'ReRollKing', 'Dragon77', 'Bé Mèo', 'ToiYeuTFT', 'Nhím', 'xSaigon'];
  const startedAt = Date.now();
  let phase = process.env.TFT_COMPANION_MOCK_PHASE || 'InProgress';

  const rank = (i) => ({
    queueMap: {
      RANKED_TFT: { tier: ['IRON', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER'][i % 6], division: ['IV', 'III', 'II', 'I'][i % 4], leaguePoints: (i * 37) % 100, wins: 20 + i * 3, losses: 15 + i * 2 },
      RANKED_TFT_DOUBLE_UP: { tier: 'GOLD', division: 'II', leaguePoints: 40, wins: 8, losses: 6 },
      RANKED_TFT_TURBO: { ratedTier: 'BLUE', ratedRating: 1800 + i * 10 },
    },
  });

  function history(count) {
    const data = getData();
    const set = data.sets.find((s) => s.number === data.defaultSet) || data.sets[0];
    const rand = rng(42);
    const games = [];
    for (let g = 0; g < count; g++) {
      const placements = [1, 2, 3, 4, 5, 6, 7, 8].sort(() => rand() - 0.5);
      const participants = placements.map((p, i) =>
        buildParticipant(rand, set, i === 0 ? me.puuid : `mock-${g}-${i}`, p, i === 0 ? me.gameName : lobbyNames[i]),
      );
      games.push({
        metadata: { match_id: `VN2_${900000 + g}` },
        json: {
          game_datetime: startedAt - (g + 1) * 45 * 60 * 1000,
          game_length: 1800 + rand() * 600,
          queue_id: QUEUES[g % QUEUES.length],
          tft_set_number: set.number,
          participants,
        },
      });
    }
    return { games };
  }

  const lcu = {
    async get(path) {
      if (path === '/lol-summoner/v1/current-summoner') return me;
      if (path === '/lol-gameflow/v1/gameflow-phase') return phase;
      if (path === '/lol-gameflow/v1/session') {
        return {
          phase,
          map: { gameMode: 'TFT', name: 'Convergence' },
          gameData: {
            queue: { id: 1100, description: 'Ranked TFT' },
            teamOne: lobbyNames.map((n, i) => ({ puuid: i === 0 ? me.puuid : `mock-lobby-${i}`, gameName: n, tagLine: 'VN2' })),
            teamTwo: [],
          },
        };
      }
      if (path === '/lol-ranked/v1/current-ranked-stats') return rank(3);
      let m = path.match(/^\/lol-ranked\/v1\/ranked-stats\/mock-lobby-(\d+)/);
      if (m) return rank(Number(m[1]));
      if (path.startsWith('/lol-ranked/v1/ranked-stats/')) return rank(3);
      m = path.match(/^\/lol-match-history\/v1\/products\/tft\/[^/]+\/matches\?begin=0&count=(\d+)/);
      if (m) return history(Number(m[1]));
      const err = new Error(`Mock: no handler for ${path}`);
      err.status = 404;
      throw err;
    },
  };

  const live = {
    async get(path) {
      if (phase !== 'InProgress') throw new Error('not in game');
      if (path === '/liveclientdata/allgamedata') {
        return {
          activePlayer: { riotId: `${me.gameName}#${me.tagLine}`, level: 7, currentGold: 34 },
          allPlayers: lobbyNames.map((n) => ({ riotId: `${n}#VN2`, summonerName: n })),
          gameData: { gameMode: 'TFT', gameTime: (Date.now() - startedAt) / 1000 + 600 },
        };
      }
      throw new Error('not found');
    },
  };

  return { lcu, live, setPhase: (p) => (phase = p) };
}

module.exports = { createMock };
