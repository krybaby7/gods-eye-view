import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  buildTrade,
  populateTrade,
} from '../../../../../scripts/commerce/build-trade.mjs';
import { openTrade } from './trade.js';

const countries = new Map([
  ['1', 'AAA'],
  ['2', 'BBB'],
  ['3', 'CCC'],
  ['4', 'DDD'],
]);
const products = new Map([
  ['100111', 'Wheat: seed'],
  ['100119', 'Wheat: other'],
  ['080510', 'Citrus: oranges'],
  ['080521', 'Citrus: mandarins'],
  ['854231', 'Integrated circuits: processors'],
]);

const rows = (year) => [
  't,i,j,k,v,q',
  // Unsorted and split across codes. The USD 1 partner is included in totals.
  year + ',1,2,100119,4,',
  year + ',1,2,100111,1,10',
  year + ',3,2,100119,4.999,49.99',
  year + ',4,2,100119,0.001,0.01',
  year + ',1,3,100111,15,150',
  year + ',2,1,080510,20,20',
  year + ',2,1,080521,20,10',
  year + ',3,1,080510,5,15',
  year + ',3,1,080521,1,',
  year + ',1,2,854231,100,',
  ...(year === 2024 ? ['2024,2,3,854231,5,2'] : []),
];

async function location(t) {
  const dir = await mkdtemp(join(tmpdir(), 'gev-trade-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, 'fixture.sqlite');
}

async function fixture(t) {
  const path = await location(t);
  const db = new DatabaseSync(path);
  try {
    await populateTrade(db, {
      source: { years: [2022, 2023, 2024], release: 'Test only' },
      rows,
      countries,
      products,
    });
  } finally {
    db.close();
  }
  const api = openTrade(path);
  t.after(() => api.close());
  return api;
}

test('country totals cover all merchandise and partner rankings include small flows before limits', async (t) => {
  const api = await fixture(t);
  const b = api.country('BBB', { limit: 1 });
  assert.equal(b.importsUsd, 110_000);
  assert.equal(b.exportsUsd, 45_000);
  assert.deepEqual(b.suppliers, [
    { iso3: 'AAA', usd: 105_000, share: 105 / 110 },
  ]);
  assert.equal(b.imports[0].code, '8542');
  assert.equal(api.country('BBB', { year: 2023 }).exportsUsd, 40_000);
  assert.equal(api.country('DDD').importsUsd, null);
  assert.equal(api.country('EEE'), null);
  assert.deepEqual(api.info().observations, { 2022: 10, 2023: 10, 2024: 11 });
});

test('aggregate by counterparty before HHI and preserve raw and imputed quantities', async (t) => {
  const api = await fixture(t);
  const f = api.flow('AAA', 'BBB', '1001');
  assert.equal(f.usd, 5000);
  assert.equal(f.importShare, 0.5);
  assert.equal(f.exportShare, 0.25);
  assert.equal(f.nationalImportsUsd, 110_000);
  assert.equal(f.nationalExportsUsd, 120_000);
  assert.ok(
    Math.abs(f.importHHI - (0.5 ** 2 + 0.4999 ** 2 + 0.0001 ** 2)) < 1e-12,
  );
  assert.equal(f.exportHHI, 0.25 ** 2 + 0.75 ** 2);
  assert.equal(f.tonnes, 50);
  assert.equal(f.knownTonnes, 10);
  assert.equal(f.suppliedLines, 1);
  assert.equal(f.lines, 2);
  assert.equal(f.estimated, true);
  assert.equal(f.importEstimated, true);
  assert.equal(f.exportEstimated, true);
  assert.ok(Math.abs(f.importTonneShare - 0.5) < 1e-12);
  assert.equal(f.exportTonneShare, 0.25);
  assert.deepEqual(
    f.history.map((r) => r.year),
    [2022, 2023, 2024],
  );
  assert.equal(api.market('BBB', '1001', 2024, 1).suppliers[0].share, 0.5);
  assert.equal(api.market('BBB', '1001').suppliers.at(-1).usd, 1);
  assert.equal(api.flow('AAA', 'BBB', '100111').estimated, false);
  assert.equal(api.flow('AAA', 'BBB', '100119').knownTonnes, null);
});

test('directional pair products agree with flow and history omits missing years', async (t) => {
  const api = await fixture(t);
  const pair = api.pair('AAA', 'BBB');
  assert.equal(pair.usd, 105_000);
  assert.equal(pair.productCount, 2);
  assert.equal(pair.importShare, 105 / 110);
  assert.equal(pair.exportShare, 105 / 120);
  const { suppliers, customers, ...wheat } = api.flow('AAA', 'BBB', '1001');
  const summary = pair.products.find((r) => r.code === '1001');
  assert.ok(Math.abs(wheat.importHHI - summary.importHHI) < 1e-12);
  assert.deepEqual({ ...summary, importHHI: wheat.importHHI }, wheat);
  assert.equal(api.pair('BBB', 'AAA').usd, 40_000);
  assert.equal(api.pairValue('BBB', 'AAA'), 40_000);
  assert.equal(api.pairValue('BBB', 'CCC', 2023), null);
  assert.equal(api.pair('BBB', 'CCC', { year: 2023 }), null);
  assert.deepEqual(
    api.pair('BBB', 'CCC').products[0].history.map((r) => r.year),
    [2024],
  );
  assert.equal(api.flow('BBB', 'CCC', '854231', 2023), null);
});

test('preserve leading zeros and mark incomplete mass denominators unknown', async (t) => {
  const api = await fixture(t);
  const citrus = api.flow('BBB', 'AAA', '0805');
  assert.equal(citrus.tonnes, 30);
  assert.equal(citrus.importTonnes, null);
  assert.equal(citrus.importTonneShare, null);
  assert.equal(citrus.estimated, false);
  assert.equal(citrus.importShare, 40 / 46);
  assert.equal(api.flow('BBB', 'AAA', '080510').importTonneShare, 20 / 35);
  assert.equal(api.flow('CCC', 'AAA', '0805').tonnes, null);
  assert.equal(api.flow('AAA', 'BBB', '854231').tonnes, null);
  assert.deepEqual(
    api.search('0805').map((r) => r.code),
    ['0805', '080510', '080521'],
  );
  assert.equal(api.search('oranges')[0].code, '080510');
  assert.equal(api.market('AAA', '0805').suppliers.length, 2);
  assert.equal(api.market('AAA', '9999'), null);
  assert.equal(api.flow('AAA', 'BBB', '0805%'), null);
  assert.equal(api.pair('AAA', "' OR 1=1 --"), null);
});

test('a different archive cannot overwrite the target or pass as the pinned release', async (t) => {
  const out = await location(t);
  const archive = out + '.zip';
  await writeFile(out, 'prior snapshot');
  await writeFile(archive, 'other release');
  await assert.rejects(buildTrade({ out, archive }), /already exists/);
  await assert.rejects(buildTrade({ out: out + '.new', archive }), /pinned/);
  assert.equal(await readFile(out, 'utf8'), 'prior snapshot');
});

test('reject invalid products and years before creating an apparently valid snapshot', async () => {
  for (const bad of [
    '2024,1,2,999999,1,1',
    '2023,1,2,100119,1,1',
    '2024,1,2,080510,-1,1',
  ]) {
    const db = new DatabaseSync(':memory:');
    try {
      await assert.rejects(
        populateTrade(db, {
          source: { years: [2024] },
          countries,
          products,
          rows: () => ['t,i,j,k,v,q', bad],
        }),
        /Invalid BACI row/,
      );
    } finally {
      db.close();
    }
  }
});

test('retain the source weight when replacing an outlier and flag an estimated denominator', async (t) => {
  const path = await location(t);
  const db = new DatabaseSync(path);
  try {
    await populateTrade(db, {
      source: { years: [2024] },
      countries,
      products,
      rows: () => [
        't,i,j,k,v,q',
        '2024,1,2,100111,1,100',
        '2024,3,2,100111,100,1000',
      ],
    });
  } finally {
    db.close();
  }
  const api = openTrade(path);
  t.after(() => api.close());
  const low = api.flow('AAA', 'BBB', '1001');
  assert.equal(low.knownTonnes, 100);
  assert.equal(low.tonnes, 10);
  assert.equal(low.estimated, true);
  assert.equal(api.info().quantities[2024].replaced, 1);
  const regular = api.flow('CCC', 'BBB', '1001');
  assert.equal(regular.estimated, false);
  assert.equal(regular.importEstimated, true);
  assert.equal(regular.importTonneShare, 1000 / 1010);
});

test('full totals keep partners off the board and do not round through the Heavy threshold', async (t) => {
  const path = await location(t);
  const db = new DatabaseSync(path);
  try {
    await populateTrade(db, {
      source: { years: [2024] },
      countries: new Map([...countries, ['5', 'CXR']]),
      products,
      rows: () => [
        't,i,j,k,v,q',
        '2024,1,2,100111,20,2000',
        '2024,3,2,100111,79.999,7999.9',
        '2024,5,2,100111,0.002,0.2',
      ],
    });
  } finally {
    db.close();
  }
  const api = openTrade(path);
  t.after(() => api.close());
  const wheat = api.flow('AAA', 'BBB', '1001');
  assert.equal(wheat.importsUsd, 100001);
  assert.equal(wheat.importTonnes, 10000.1);
  assert.equal(wheat.suppliers.at(-1).iso3, 'CXR');
  assert.ok(wheat.importTonneShare < 0.2);
  assert.equal(Number(wheat.importTonneShare.toPrecision(4)), 0.2);
});

test('display route pruning changes neither full market shares nor the raw trade network', async (t) => {
  const api = await fixture(t);
  const { buildTies } = await import('../ties.js');
  const { buildCells } = await import('../cells.js');
  const cells = buildCells(
    [...countries.values()].map((iso3) => ({ iso3, name: iso3 })),
  );
  // Only one partner has a displayed route. No selected row for the two
  // remaining countries. The commercial table still includes both of them.
  const energy = {
    period: '2024',
    rows: [
      {
        provider: 'AAA',
        dependent: 'BBB',
        item: 'fixture',
        volume: { value: 50, unit: 'tonnes/year' },
      },
    ],
  };
  const route = buildTies({ cells, energy }).current[0];
  assert.equal(route.measure.share, 1);
  const all = api.flow('AAA', 'BBB', '1001');
  assert.ok(Math.abs(all.importTonneShare - 0.5) < 1e-12);
  assert.equal(api.market('BBB', '1001').suppliers.length, 3);
  assert.deepEqual(
    api.market('BBB', '1001').suppliers.map((r) => r.iso3),
    ['AAA', 'CCC', 'DDD'],
  );
});
