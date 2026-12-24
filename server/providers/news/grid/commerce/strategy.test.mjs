import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessStrategy,
  assessPartner,
  strategySettings,
  STRATEGY_DEFAULTS,
} from './strategy.js';
import { disruptionScenario } from './scenario.js';

// Rounded illustrative amounts. No external data, disk or network required.
const wheat = Object.freeze({
  from: 'RUS',
  to: 'EGY',
  year: 2024,
  code: '1001',
  usd: 3_057_344_485,
  importsUsd: 5_203_513_316,
  exportsUsd: 9_058_680_220,
  nationalImportsUsd: 99_202_500_000,
  nationalExportsUsd: 374_423_000_000,
  importShare: 0.5876,
  exportShare: 0.3375,
  tonnes: 9_084_140,
  estimated: true,
  importHHI: 0.393,
  exportHHI: 0.148,
  history: [
    { year: 2022, importShare: 0.4223, exportShare: 0.2567 },
    { year: 2023, importShare: 0.6346, exportShare: 0.2262 },
    { year: 2024, importShare: 0.5876, exportShare: 0.3375 },
  ],
  domestic: Object.freeze({
    iso3: 'EGY',
    year: 2024,
    code: '1001',
    family: 'food',
    source: 'FAO',
    item: 'Wheat and products',
    estimated: true,
    selfSufficiency: 0.447,
    calorieShare: 0.33,
  }),
});
const ids = (flow, settings) =>
  assessStrategy(flow, settings)
    .reasons.map((r) => r.id)
    .sort();

test('Supplier, market, local usage and customer have independent evidence', () => {
  const a = assessStrategy(wheat);
  assert.deepEqual(ids(wheat), ['customer', 'essential', 'scale', 'supplier']);
  assert.equal(a.strategic, true);
  assert.equal(a.reasons.find((r) => r.id === 'essential').value, 0.33);
  assert.equal(a.reasons.find((r) => r.id === 'supplier').country, 'EGY');
  assert.equal(a.reasons.find((r) => r.id === 'customer').country, 'RUS');
  assert.deepEqual(a.evidence, {
    trade: 'reconciled value',
    quantity: 'modelled',
    domestic: 'estimated',
  });
  assert.doesNotMatch(a.confidence, /certain|guaranteed|high/i);
  assert.deepEqual(ids(wheat, { reasons: [] }), []);
  assert.deepEqual(ids(wheat, { reasons: ['customer'] }), ['customer']);
  assert.deepEqual(ids(wheat, { minShare: 0.7 }), ['scale']);
  assert.equal(
    a.reasons.every((r) => r.threshold > 0 && r.value >= r.threshold),
    true,
  );
});

test('Missing or mismatched country evidence cannot establish local importance', () => {
  for (const domestic of [
    null,
    { ...wheat.domestic, year: 2023 },
    { ...wheat.domestic, iso3: 'RUS' },
    { ...wheat.domestic, code: '1005' },
    { ...wheat.domestic, calorieShare: null },
    { ...wheat.domestic, selfSufficiency: null },
    { ...wheat.domestic, selfSufficiency: 1.3 },
    { ...wheat.domestic, calorieShare: 0.01 },
    { ...wheat.domestic, source: '' },
  ])
    assert.deepEqual(ids({ ...wheat, domestic }), [
      'customer',
      'scale',
      'supplier',
    ]);
  const a = assessStrategy({ ...wheat, domestic: null });
  assert.equal(a.evidence.domestic, 'unknown');
  assert.ok(a.unknowns.some((s) => s.includes('domestic')));
  assert.ok(
    !ids({
      ...wheat,
      code: '100119',
      domestic: { ...wheat.domestic, code: '100119' },
    }).includes('essential'),
  );
});

test('An energy use case is assessed on its own balance unit, independently of tonnage', () => {
  const coal = {
    ...wheat,
    code: '2701',
    tonnes: null,
    domestic: {
      iso3: 'EGY',
      year: 2024,
      code: '2701',
      family: 'energy',
      source: 'Fixture',
      item: 'Coal',
      energyShare: 0.11,
      selfSufficiency: 0.6,
    },
  };
  const a = assessStrategy(coal, { reasons: ['essential'] });
  assert.equal(a.strategic, true);
  assert.match(a.reasons[0].detail, /energy use/);
  assert.equal(a.evidence.quantity, 'unknown');
  assert.equal(
    assessStrategy(coal, { reasons: ['essential'], minDomesticUse: 0.15 })
      .strategic,
    false,
  );
});

test('Tiny markets and one-sided concentration cannot prove an irreplaceable input', () => {
  const crab = {
    from: 'EGY',
    to: 'RUS',
    year: 2024,
    code: '160510',
    usd: 106,
    importsUsd: 106,
    exportsUsd: 106,
    importShare: 1,
    exportShare: 1,
    nationalImportsUsd: 1e9,
    nationalExportsUsd: 1e9,
    importHHI: 1,
    exportHHI: 1,
  };
  assert.deepEqual(ids(crab), []);
  assert.deepEqual(ids({ ...crab, verifiedReplacementBarrier: true }), []);
  const proof = {
    code: '160510',
    year: 2024,
    from: 'EGY',
    to: 'RUS',
    side: 'buyer',
    source: 'Synthetic record',
    detail: 'Synthetic constraint for this route and product.',
  };
  assert.deepEqual(ids({ ...crab, verifiedReplacementBarrier: proof }), [
    'replacement',
  ]);
  for (const bad of [
    { year: 2022 },
    { code: '160511' },
    { from: 'CHL' },
    { to: 'KOR' },
    { side: 'x' },
    { source: '' },
    { detail: '' },
  ])
    assert.deepEqual(
      ids({ ...crab, verifiedReplacementBarrier: { ...proof, ...bad } }),
      [],
    );
});

test('Low-mass components can qualify by value with the supplier threshold met exactly', () => {
  const chip = {
    from: 'TWN',
    to: 'DEU',
    code: '854231',
    year: 2024,
    usd: 2_000_000,
    tonnes: 3,
    importsUsd: 10_000_000,
    exportsUsd: 200_000_000,
    importShare: 0.2,
    exportShare: 0.01,
    nationalImportsUsd: 1e9,
    nationalExportsUsd: 1e9,
  };
  assert.deepEqual(ids(chip), ['supplier']);
  assert.deepEqual(ids(chip, { minShare: 0.20001 }), []);
  assert.deepEqual(ids({ ...chip, nationalImportsUsd: 100_000_000_000 }), []);
  assert.deepEqual(
    ids(
      { ...chip, nationalImportsUsd: 100_000_000_000 },
      { minProductShare: 0 },
    ),
    ['supplier'],
  );
  assert.deepEqual(ids({ ...chip, importsUsd: null }), []);
  assert.equal(assessStrategy(null).strategic, false);
});

test('Annual share must rise twice on consecutive years to show a rising exposure', () => {
  const options = { reasons: ['emerging'] };
  const data = {
    ...wheat,
    importShare: 0.3,
    history: [
      { year: 2023, importShare: 0.27 },
      { year: 2022, importShare: 0.2 },
      { year: 2025, importShare: 0.9 },
    ],
  };
  assert.deepEqual(ids(data, options), ['emerging']);
  assert.deepEqual(ids(data, { ...options, minGrowth: 0.11 }), []);
  assert.deepEqual(ids(wheat, options), []);
  for (const history of [
    [],
    [{ year: 2022, importShare: 0.01 }],
    [
      { year: 2021, importShare: 0.1 },
      { year: 2023, importShare: 0.27 },
    ],
  ])
    assert.deepEqual(ids({ ...data, history }, options), []);
});

test('National weight remains visible in a small country when the absolute market is small', () => {
  const pair = {
    from: 'AAA',
    to: 'BBB',
    importShare: 0.055,
    exportShare: 0.01,
  };
  assert.equal(assessPartner(pair).reasons[0].country, 'BBB');
  assert.equal(assessPartner(pair, { minPartnerShare: 0.1 }).strategic, false);
  const product = {
    ...pair,
    usd: 25_000,
    importsUsd: 500_000,
    exportsUsd: 250_000,
    nationalImportsUsd: 1_000_000,
    nationalExportsUsd: 40_000_000,
  };
  assert.deepEqual(ids(product), ['scale']);
  assert.deepEqual(ids({ ...product, usd: 25 }), []);
});

test('Request settings are bounded and cannot change subsequent requests', () => {
  const a = strategySettings({
    minShare: -1,
    minGrowth: NaN,
    minMarketUsd: -1,
    minNationalShare: 2,
    minPartnerShare: null,
  });
  assert.deepEqual(a, STRATEGY_DEFAULTS);
  const b = strategySettings({
    minShare: 0,
    minMarketUsd: 0,
    reasons: ['customer', 'customer', 'unrecognized'],
  });
  assert.equal(b.minShare, 0);
  assert.equal(b.minMarketUsd, 0);
  assert.deepEqual(b.reasons, ['customer']);
  assert.deepEqual(strategySettings(), STRATEGY_DEFAULTS);
});

test('A 25 percent interruption exposes the same gross flow on each side', () => {
  const result = disruptionScenario(wheat);
  assert.equal(result.year, 2024);
  assert.equal(result.exposedUsd, 764_336_121.25);
  assert.equal(result.importShare, 0.1469);
  assert.equal(result.exportShare, 0.084375);
  const full = disruptionScenario(wheat, 1);
  assert.equal(Math.round(full.otherSuppliersIncrease * 100), 142);
  assert.equal(Math.round(full.otherCustomersIncrease * 100), 51);
  assert.match(result.caveat, /unchanged prices/);
  assert.match(result.caveat, /before any response/);
  assert.equal(disruptionScenario(wheat, 0).exposedUsd, 0);
});

test('Undefined replacement ratios stay unknown even for sole suppliers', () => {
  const only = disruptionScenario({
    ...wheat,
    importShare: 1,
    exportShare: null,
  });
  assert.equal(only.otherSuppliersIncrease, null);
  assert.equal(only.otherCustomersIncrease, null);
  assert.equal(only.exportShare, null);
  assert.equal(only.importShare, 0.25);
  assert.equal(disruptionScenario(null).exposedUsd, null);
  for (const number of [-0.1, NaN, Infinity, null, '0.7', 1.01])
    assert.throws(() => disruptionScenario(wheat, number), RangeError);
});
