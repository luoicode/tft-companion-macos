'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { parseMatch, summarize, simplifyRank } = require('../src/main/game');
const { parseProcessArgs, parseLockfile } = require('../src/main/lcu');

const game = {
  metadata: { match_id: 'VN2_1' },
  json: {
    game_datetime: 1000,
    game_length: 1900,
    queue_id: 1100,
    tft_set_number: 17,
    participants: [
      {
        puuid: 'me',
        placement: 2,
        level: 8,
        augments: ['A'],
        traits: [
          { name: 'T1', num_units: 4, style: 3, tier_current: 2 },
          { name: 'T2', num_units: 1, style: 0, tier_current: 0 },
        ],
        units: [
          { character_id: 'C1', tier: 2, rarity: 0, itemNames: ['I1'] },
          { character_id: 'C5', tier: 1, rarity: 4, itemNames: [] },
        ],
      },
      { puuid: 'other', placement: 1, riotIdGameName: 'Bob' },
    ],
  },
};

test('parseMatch extracts the current player and drops inactive traits', () => {
  const m = parseMatch(game, 'me');
  assert.strictEqual(m.placement, 2);
  assert.strictEqual(m.queue, 'Xếp hạng');
  assert.deepStrictEqual(m.traits.map((t) => t.name), ['T1']);
  assert.deepStrictEqual(m.units.map((u) => u.id), ['C5', 'C1']);
  assert.strictEqual(m.lobby[0].name, 'Bob');
  assert.strictEqual(parseMatch(game, 'nobody'), null);
});

test('summarize computes placement stats', () => {
  const m = parseMatch(game, 'me');
  const s = summarize([m, { ...m, placement: 6 }, { ...m, placement: 1 }]);
  assert.strictEqual(s.games, 3);
  assert.strictEqual(s.avgPlacement, 3);
  assert.strictEqual(s.top4Rate, 2 / 3);
  assert.strictEqual(s.winRate, 1 / 3);
  assert.deepStrictEqual(s.placements, [1, 1, 0, 0, 0, 1, 0, 0]);
});

test('simplifyRank keeps ranked TFT queues only', () => {
  const r = simplifyRank({
    queueMap: {
      RANKED_SOLO_5x5: { tier: 'GOLD', division: 'I' },
      RANKED_TFT: { tier: 'DIAMOND', division: 'II', leaguePoints: 40, wins: 10, losses: 20 },
      RANKED_TFT_DOUBLE_UP: { tier: '', division: 'NA' },
      RANKED_TFT_TURBO: { ratedTier: 'BLUE', ratedRating: 1800 },
    },
  });
  assert.deepStrictEqual(Object.keys(r), ['RANKED_TFT', 'RANKED_TFT_TURBO']);
  assert.strictEqual(r.RANKED_TFT.lp, 40);
});

test('parses League Client credentials from ps output and lockfile', () => {
  const ps = '/bin/zsh\n/Applications/League of Legends.app/Contents/LoL/LeagueClient.app/Contents/Frameworks/LeagueClientUx.app/Contents/MacOS/LeagueClientUx --riotclient-auth-token=x --app-port=51234 --remoting-auth-token=AbC_123-x --foo';
  assert.deepStrictEqual(parseProcessArgs(ps), { port: 51234, password: 'AbC_123-x' });
  assert.strictEqual(parseProcessArgs('nothing here'), null);
  assert.deepStrictEqual(parseLockfile('LeagueClient:123:51234:secret:https'), { port: 51234, password: 'secret' });
});
