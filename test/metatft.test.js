'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { formatCurveDesc, curveAt } = require('../src/main/format');
const { compactMetaSet } = require('../src/main/data');
const { parsePresence, parseMetaMatch, metaRank } = require('../src/main/game');
const { parseRiotClientArgs } = require('../src/main/lcu');

test('formats curve-table and attribute tooltips', () => {
  assert.equal(curveAt([[1, 2], [3, 4]], 2), 3);
  const desc = '<Bright>A:</> <TFTCurveTable row="Fires"/> x <TFTAttribute style="colorMagic" icon="icon.AP" attributeID="Calc1"/> <TFTCurveTable row="P" column="2" format="percent"/>';
  const html = formatCurveDesc(desc, { curve: { Fires: [[1, 6], [4, 6]], P: [[1, 0.1], [2, 0.25]] }, attributes: { Calc1: [10, 20, 30, 40] }, stars: [1, 2, 3] });
  assert.equal(html, '<span class="tt-keyword">A:</span> 6 x <span class="tt-magic">10/20/30 (SMPT)</span> 25%');
});

test('compacts a MetaTFT set and its history aliases', () => {
  const raw = {
    _metadata: { set: 'TFTSet19' },
    units: [{ apiName: 'DA_19_Ahri', characterName: 'DA_19_Ahri', assetNames: ['DA_Ahri19'], name: 'Ahri', cost: 4, traitApiNames: ['DA_KDA19'], role: 'R', curveValues: {}, ability: { name: 'X', desc: 'hi' }, stats: {} }],
    traits: [{ apiName: 'DA_KDA19', name: 'K/DA', desc: 'd', effects: [{ minUnits: 2, maxUnits: 3, style: 1, desc: '(2) <TFTCurveTable row="A" column="1"/>' }], curveValues: { A: [[1, 5]] } }],
    items: [{ apiName: 'DA_IE', name: 'IE', desc: '', composition: ['a', 'b'], tags: [] }],
    augments: [{ apiName: 'DA_Aug', name: 'Aug', desc: 'Gain <TFTCurveTable row="G"/>', rarity: 'Gold', curveValues: { G: [[1, 24]] } }],
    roles: { R: 'Pháp Sư' },
  };
  const set = compactMetaSet(raw);
  assert.equal(set.number, 19);
  assert.equal(set.champions[0].role, 'Pháp Sư');
  assert.match(set.traits[0].desc, /\(2\) 5/);
  assert.equal(set.augments[0].tier, 2);
  assert.equal(set.augments[0].desc, 'Gain 24');
  assert.equal(set.lookup.champions.DA_Ahri19.apiName, 'DA_19_Ahri');
});

test('reads rank and activity from Riot Client presence', () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
  const info = parsePresence({ private: b64({ accountRank: 'GOLD,II,RANKED_TFT' }), packedData: b64({ activity: { progress: { value: 'NotInGame' } } }) });
  assert.deepStrictEqual(info.rank.RANKED_TFT, { label: 'Xếp hạng', tier: 'GOLD', division: 'II' });
  assert.equal(info.progress, 'NotInGame');
  const ps = '/Users/Shared/Riot Games/Riot Client.app/Contents/Frameworks/Riot Client.app/Contents/MacOS/Riot Client --app-port=58803 --remoting-auth-token=tok-EN_1 --app-pid=1';
  assert.deepStrictEqual(parseRiotClientArgs(ps), { port: 58803, password: 'tok-EN_1' });
});

test('parses MetaTFT matches and rank', () => {
  const m = parseMetaMatch({ riot_match_id: 'VN2_1', placement: 3, match_timestamp: 5, queue_id: 1100, tft_set: 'TFTSet19', game_duration: 2000, summary: { level: 9, traits: ['DA_Jazz19_3', 'DA_Arcanist19_1'], units: [{ character_id: 'DA_Mel19', tier: 2, itemNames: ['DA_IE'] }] } });
  assert.equal(m.set, 19);
  assert.deepStrictEqual(m.traits[0], { name: 'DA_Jazz19', units: null, style: 3, tier: 3 });
  assert.deepStrictEqual(m.units[0], { id: 'DA_Mel19', star: 2, rarity: null, items: ['DA_IE'] });
  assert.deepStrictEqual(metaRank({ rating_text: 'GOLD II 1 LP' }).RANKED_TFT, { label: 'Xếp hạng', tier: 'GOLD', division: 'II', lp: 1 });
});

test('compares release versions', () => {
  const { newerVersion, zipAssetName, parseLatestVersion } = require('../src/main/updater');
  assert.equal(parseLatestVersion("version: 0.2.1\nfiles:\n  - url: x\n"), '0.2.1');
  assert.equal(newerVersion('0.2.1', '0.2.0'), true);
  assert.equal(newerVersion('v0.10.0', '0.9.9'), true);
  assert.equal(newerVersion('0.2.0', '0.2.0'), false);
  assert.equal(newerVersion('0.1.9', '0.2.0'), false);
  assert.equal(zipAssetName('0.2.1', 'arm64'), 'TFT-Companion-0.2.1-arm64-mac.zip');
});

test('builds meta comp rows from MetaTFT comps data and stats', () => {
  const { buildComps, compOptions, tierOf, rankParam } = require('../src/main/meta');
  const data = {
    results: {
      data: {
        cluster_id: 430,
        tft_set: 'TFTSet19',
        cluster_details: {
          430000: {
            Cluster: 430000,
            name: [{ name: 'DA_Virtuosos19', type: 'trait' }, { name: 'DA_Thresh19', type: 'unit' }],
            units_string: 'DA_Jhin19, DA_Thresh19',
            stars: ['DA_Jhin19'],
            levelling: 'Fast 8',
            difficulty: -0.086,
            builds: [
              { unit: 'DA_Thresh19', buildName: ['A', 'B', 'C'], score: 0.4, avg: 4, count: 10 },
              { unit: 'DA_Thresh19', buildName: ['D'], score: 0.1, avg: 4.5, count: 99 },
            ],
          },
          430001: { Cluster: 430001, name: [], units_string: 'DA_Ahri19', levelling: 'Fast 9', difficulty: 0 },
          430002: { Cluster: 430002, name: [], units_string: 'DA_Zed19', levelling: 'lvl 6', difficulty: 0 },
        },
      },
    },
  };
  const stats = {
    updated: 1,
    results: [
      { cluster: '', places: [800] },
      { cluster: '430000', places: [30, 20, 10, 10, 10, 10, 5, 5, 100] },
      { cluster: '430001', places: [5, 5, 10, 10, 10, 20, 20, 20, 100] },
      { cluster: '430002', places: [1, 0, 0, 0, 0, 0, 0, 0, 1] },
    ],
  };
  const res = buildComps(data, stats);
  assert.equal(res.set, 'TFTSet19');
  assert.deepEqual(res.comps.map((c) => c.id), ['430000', '430001']);
  const [a, b] = res.comps;
  assert.equal(a.avg, 3.25);
  assert.equal(a.tier, 'S');
  assert.equal(a.pick, 1);
  assert.equal(a.top4, 0.7);
  assert.equal(a.win, 0.3);
  assert.equal(a.difficulty, 'easy');
  assert.deepEqual(a.units, ['DA_Jhin19', 'DA_Thresh19']);
  assert.deepEqual(a.builds.DA_Thresh19.items, ['A', 'B', 'C']);
  assert.equal(b.difficulty, 'hard');
  assert.equal(b.tier, 'D');
  assert.equal(res.widenedTo, null);
  stats.filter_adjustment = { override_applied: true, new_rank_filter: 'MASTER,GRANDMASTER,CHALLENGER,DIAMOND' };
  assert.equal(buildComps(data, stats).widenedTo, 'DIAMOND');
  assert.equal(tierOf(4.3), 'A');
  assert.equal(rankParam('MASTER'), 'MASTER,GRANDMASTER,CHALLENGER');
  const opts = { results: { options: { 430000: { 8: [{ units_list: 'X&Y', score: 1, count: 3 }, { units_list: 'Z', score: 5, count: 1 }], 7: [] } } } };
  assert.deepEqual(compOptions(opts, '430000'), [{ level: 8, units: ['Z'], count: 1 }]);
});

test('normalizes MetaTFT pro guides, early comps and collab groups', () => {
  const { buildPro, buildEarly, buildCollab } = require('../src/main/meta');
  const pro = buildPro({
    metadata: { title: 'Tier list' },
    author: { riotid: 'Pro#1' },
    ranked: { rating: 'DIAMOND II' },
    content: { comps: [{ data: { $ref: '#/comp/a' }, tier: 'S' }, { data: { $ref: '#/comp/missing' }, tier: 'A' }] },
    refs: [{
      content_id: 'a',
      metadata: { title: 'AHRI > Lvl 8 push' },
      content: {
        default_variation_name: 'Lvl 8',
        notes: 'n',
        augments: ['DA_Aug1', { apiName: 'DA_Aug2' }],
        titleImages: [{ apiName: 'TFT_Custom_Econ_Fast8' }, { apiName: 'TFT_Custom_Difficulty_Easy' }],
        unit_positions: { 27: { apiName: 'DA_19_Ahri', items: [{ apiName: 'DA_JeweledGauntlet' }], tier: 2 }, 40: { apiName: 'Bad' } },
        variations: [
          { type: 'tierlist', title: 'Augments', tiers: [{ label: 'S', content: [{ type: 'augment', apiName: 'DA_X' }] }, { label: 'B', content: [] }] },
          { type: 'comp', title: 'Lvl 9', augments: ['DA_Aug3'], unit_positions: { 0: { apiName: 'DA_KSante19' } } },
        ],
      },
    }],
  });
  assert.equal(pro.comps.length, 1);
  const g = pro.comps[0];
  assert.deepEqual([g.tier, g.title, g.econ, g.difficulty], ['S', 'AHRI > Lvl 8 push', 'Fast8', 'Easy']);
  assert.deepEqual(g.variations[0], { title: 'Lvl 8', board: [{ pos: 27, apiName: 'DA_19_Ahri', items: ['DA_JeweledGauntlet'], star: 2 }], augments: ['DA_Aug1', 'DA_Aug2'], notes: 'n' });
  assert.deepEqual(g.variations[2].augments, ['DA_Aug3']);
  assert.deepEqual(g.variations[1], { title: 'Augments', augmentTiers: [{ label: 'S', augments: ['DA_X'] }] });
  assert.equal(g.variations[2].board[0].pos, 0);

  const early = buildEarly({
    tft_set: 'TFTSet19',
    sampleSize: 10,
    comps_overview: {
      'stage-3': { stats: { final_place_count: 100 }, comps: [
        { cluster: 1, name: 'A,B', units: { A: { '1-star': { matchup_count: 1 }, '2-star': { matchup_count: 5 } } }, stats: { final_place_count: 20, final_place_avg: 4.5, matchup_winrate: 0.6, avg_hp: 90 } },
        { cluster: 2, name: 'C', units: {}, stats: { final_place_count: 10, final_place_avg: 3.9, matchup_winrate: 0.5, avg_hp: 88 } },
      ] },
      'stage-2': { stats: { final_place_count: 0 }, comps: [] },
    },
  });
  assert.deepEqual(early.stages.map((s) => s.stage), [2, 3]);
  assert.deepEqual(early.stages[1].comps.map((c) => c.id), ['2', '1']);
  assert.equal(early.stages[1].comps[1].stars.A, 2);
  assert.equal(early.stages[1].comps[1].share, 0.2);

  const collab = buildCollab({ tft_set: 'TFTSet19', groups: [
    { collab_group: 'g1', units: ['A'], active: { frequency: 0.05, avg: 4.4 }, breakpoints: [{ min_units: 3, count: 10, wins: 2, top_4s: 6, frequency: 0.04, avg: 4.3 }] },
    { collab_group: 'g2', units: ['B'], active: { frequency: 0.0001, avg: 3 }, breakpoints: [] },
  ] });
  assert.deepEqual(collab.groups.map((x) => x.id), ['g1']);
  assert.deepEqual(collab.groups[0].breakpoints[0], { min: 3, frequency: 0.04, avg: 4.3, top4: 0.6, win: 0.2 });
});
