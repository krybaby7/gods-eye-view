import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSupplyModel,
  SUPPLY_GOODS,
  supplyGood,
} from '../../scripts/build-world-supply-model.mjs';
import { loadGridSorter } from '../../server/providers/news/grid/build.js';
import { isHeavy } from '../../server/providers/news/grid/modes.js';
import { buildTies } from '../../server/providers/news/grid/ties.js';

/** Made-up trade rows in the shape read from the trade file. */
const trade = (provider, dependent, code, tonnes, value = tonnes * 250) => ({
  provider,
  dependent,
  code,
  value,
  tonnes,
});

const ROWS = [
  trade('RUS', 'EGY', '100199', 700_000),
  trade('UKR', 'EGY', '100199', 250_000),
  trade('UKR', 'EGY', '100119', 40_000),
  trade('FRA', 'EGY', '100199', 9_000),
  trade('ROU', 'EGY', '100199', 1_000),
  trade('BRA', 'CHN', '120190', 60_000_000),
  trade('USA', 'CHN', '120190', 20_000_000),
  trade('IDN', 'IND', '151190', 5_000_000),
  trade('UKR', 'IND', '151211', 2_000_000),
  trade('CAN', 'BRA', '310420', 4_000_000),
  trade('MAR', 'BRA', '310540', 1_000_000),
  // Not a staple good on the list, a country trading with itself, an
  // unknown importer: none of these may reach the table.
  trade('SAU', 'EGY', '270900', 5_000_000),
  trade('EGY', 'EGY', '100199', 1_000),
  trade('RUS', '???', '100199', 1_000),
];

test('customs codes are read by their first four digits', () => {
  assert.equal(supplyGood('100199').item, 'wheat');
  assert.equal(supplyGood('151190').item, 'vegetable oils');
  assert.equal(supplyGood('310540').family, 'fertiliser');
  assert.equal(supplyGood('270900'), null);
  assert.equal(supplyGood(undefined), null);
  const headings = SUPPLY_GOODS.flatMap((good) => good.headings);
  assert.equal(new Set(headings).size, headings.length);
});

test('a share is of what the country imports of that good', () => {
  const model = buildSupplyModel(ROWS);
  const wheat = model.rows.filter(
    (row) => row.dependent === 'EGY' && row.item === 'wheat',
  );
  // Two codes of one good from one supplier are one row.
  assert.deepEqual(
    wheat.map((row) => [row.provider, row.share]),
    [
      ['RUS', 0.7],
      ['UKR', 0.29],
      ['FRA', 0.009],
    ],
  );
  assert.equal(model.totals['EGY/wheat'], 1_000_000);
  // The supplier under half a percent is left out of the rows and stays in
  // the total, so nobody's share grows because of it.
  assert.equal(model.audit.suppliersBelowFloor, 1);
  assert.ok(wheat.reduce((sum, row) => sum + row.share, 0) < 1);
  assert.equal(
    model.rows.some(
      (row) => row.item === 'crude oil' || row.dependent === '???',
    ),
    false,
  );
  assert.equal(
    model.rows.find((row) => row.dependent === 'IND' && row.provider === 'IDN')
      .item,
    'vegetable oils',
  );
  assert.match(model.label, /not of what it uses/);
  assert.equal(buildSupplyModel([]).rows.length, 0);
});

test('missing weights are estimated from the usual price of the code', () => {
  const model = buildSupplyModel([
    trade('RUS', 'EGY', '100199', 600, 150_000),
    trade('UKR', 'EGY', '100199', NaN, 100_000),
  ]);
  assert.equal(model.audit.tonnageEstimated, 1);
  assert.deepEqual(
    model.rows.map((row) => [row.provider, row.share]),
    [
      ['RUS', 0.6],
      ['UKR', 0.4],
    ],
  );
});

test('the table becomes food and fertiliser ties on the grid', async () => {
  const { cells } = await loadGridSorter();
  const ties = buildTies({
    cells,
    curated: {},
    supply: buildSupplyModel(ROWS),
    today: '2026-12-21',
  });
  const summary = ties.summary();
  assert.equal(summary.byKind.food_supply, 7);
  assert.equal(summary.byKind.fertiliser_supply, 2);
  const [wheat] = ties.between('RUS', 'EGY');
  assert.equal(wheat.kind, 'food_supply');
  assert.equal(wheat.measure.share, 0.7);
  assert.equal(wheat.measure.itemTotal, 1_000_000);
  assert.equal(isHeavy(wheat), true);
  assert.equal(isHeavy(ties.between('FRA', 'EGY')[0]), false);
  assert.match(wheat.detail, /Russia supplied 70% of Egypt's imported wheat/);
});
