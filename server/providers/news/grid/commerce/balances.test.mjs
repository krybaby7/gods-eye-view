import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openBalances, egyptWheatExample } from './balances.js';

function file(t, contents) {
  const dir = mkdtempSync(join(tmpdir(), 'gev-balances-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'balances.json');
  writeFileSync(path, contents);
  return path;
}

function fixture(t, data) {
  const content = {
    version: 1,
    coverage: {},
    groups: {
      2511: { family: 'food', item: 'Wheat and products', codes: ['1001'] },
      4413: {
        family: 'energy',
        item: 'Natural gas',
        codes: ['271111', '271121'],
      },
    },
    sources: {
      food: { version: '2026-12-15', accessed: '2026-12-24' },
      energy: { version: '2026-03-11' },
    },
    data,
  };
  return openBalances(file(t, JSON.stringify(content)));
}

test('Egypt wheat example uses pre-stock production share and an independent calorie denominator', () => {
  const d = egyptWheatExample();
  assert.equal(d.year, 2024);
  assert.equal(d.selfSufficiency, 9437 / 21118);
  assert.equal(d.calorieShare, 1054.57 / 3193.72);
  assert.equal(d.domesticSupply, 21118 - d.stockVariation);
  assert.equal(d.unit, 'thousand tonnes');
  assert.equal(d.flags.production, 'I');
  assert.equal(d.flags.kcal, 'E');
  assert.equal(d.estimated, true);
  assert.match(d.citation, /24 December 2026/);
  assert.match(d.citation, /CC-BY-4.0/);
  assert.equal(d.energyShare, null);
});

test('the offline example never fills gaps in real evidence', (t) => {
  const files = [
    undefined,
    file(t, '{invalid'),
    file(t, '{"version":42}'),
    join(tmpdir(), 'no-balances-for-test', 'none.json'),
  ];
  for (const path of files) {
    const reader = openBalances(path);
    assert.equal(reader.info().available, false);
    assert.equal(reader.get('EGY', '1001'), null);
  }
});

test('a mapped grade retains its broader scope, code, exact country, and year', (t) => {
  const reader = fixture(t, {
    'RUS/2511/2023': {
      production: 100,
      imports: 0,
      exports: 40,
      total: 2000,
      kcal: 200,
      flags: { production: 'I' },
    },
  });
  assert.equal(reader.info().available, true);
  const d = reader.get('RUS', '100119', 2023);
  assert.equal(d.code, '100119');
  assert.equal(d.heading, '1001');
  assert.equal(d.scope, 'family-context');
  assert.equal(d.selfSufficiency, 100 / 60);
  assert.equal(d.calorieShare, 0.1);
  assert.equal(d.flags.production, 'I');
  d.flags.production = 'A';
  assert.equal(reader.get('RUS', '1001', 2023).flags.production, 'I');
  assert.equal(reader.get('RUS', '1001', 2024), null);
  assert.equal(reader.get('EGY', '1001', 2023), null);
  assert.equal(reader.get('RUS', '1001190', 2023), null);
  assert.equal(reader.get('RUS', 1001, 2023), null);
});

test('incomplete balances and impossible denominators stay unknown', (t) => {
  const r = fixture(t, {
    'EGY/2511/2024': { production: 100, imports: 30, kcal: 20, total: 0 },
    'EGY/2511/2023': {
      production: 100,
      imports: 30,
      exports: 130,
      kcal: 21,
      total: 20,
    },
    'EGY/2511/2022': {
      production: 0,
      imports: 30,
      exports: 0,
      kcal: 0,
      total: 2000,
    },
  });
  for (const year of [2024, 2023]) {
    const d = r.get('EGY', '1001', year);
    assert.equal(d.selfSufficiency, null);
    assert.equal(d.calorieShare, null);
  }
  const d = r.get('EGY', '1001', 2022);
  assert.equal(d.selfSufficiency, 0);
  assert.equal(d.calorieShare, 0);
});

test('energy shares describe total gas, never just LNG or all petroleum gases', (t) => {
  const r = fixture(t, {
    'IND/4413/2024': { production: 20, consumption: 40, total: 120 },
    'IND/4413/2022': { production: 20, consumption: null, total: 120 },
  });
  for (const code of ['271111', '271121']) {
    const d = r.get('IND', code);
    assert.equal(d.item, 'Natural gas');
    assert.equal(d.energyShare, 40 / 120);
    assert.equal(d.selfSufficiency, 20 / 40);
    assert.equal(d.calorieShare, null);
    assert.equal(d.imports, null);
    assert.equal(d.domesticSupply, null);
    assert.equal(d.unit, 'quadrillion Btu');
    assert.match(d.limits.join(' '), /all delivery routes/);
  }
  assert.equal(r.get('IND', '2711'), null);
  assert.equal(r.get('IND', '271112'), null);
  assert.equal(r.get('IND', '271111', 2022).energyShare, null);
});
