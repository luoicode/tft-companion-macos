'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { formatDesc, formatTraitDesc, substituteVars } = require('../src/main/format');

test('substitutes variables with multipliers and star arrays', () => {
  assert.strictEqual(formatDesc('Gain @AS*100@% AS', { AS: 0.3 }), 'Gain 30% AS');
  assert.strictEqual(formatDesc('Deal @Damage@', { Damage: [0, 100, 150, 225] }), 'Deal 100/150/225');
  assert.strictEqual(formatDesc('@Modifiedshield@ shield', { ShieldAP: [0, 200, 250, 300] }), '200/250/300 shield');
  assert.strictEqual(formatDesc('@Unknown@', {}), '?');
});

test('maps known tags to spans and drops unknown tags', () => {
  const out = formatDesc('<magicDamage>10</magicDamage><br><foo>x</foo> %i:scaleAP%', {});
  assert.strictEqual(out, '<span class="tt-magic">10</span><br>x <span class="tt-scale">SMPT</span>');
});

test('expands trait rows per breakpoint', () => {
  const effects = [
    { minUnits: 2, maxUnits: 3, variables: { AS: 10 } },
    { minUnits: 4, maxUnits: 25000, variables: { AS: 25 } },
  ];
  assert.strictEqual(formatTraitDesc('Bonus<br><expandRow>(@MinUnits@) @AS@%</expandRow>', effects), 'Bonus<br>(2) 10%<br>(4) 25%');
});

test('resolves hashed variable names and separates adjacent placeholders', () => {
  const { binHash } = require('../src/main/format');
  assert.equal(binHash('OmnivampI'), '{5c26a433}');
  assert.equal(substituteVars('@OmnivampI*100@%', { '{5c26a433}': 0.12 }), '12%');
  assert.equal(substituteVars('@A@@B@', { A: [0, 1, 2, 3], B: 4 }), '1/2/3 4');
});
