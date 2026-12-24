#!/usr/bin/env node
/** Compare the unchanged route-based filter with full merchandise flows. */
import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { loadWorldRegistry } from '../../server/providers/world/registry.js';
import { buildCells } from '../../server/providers/news/grid/cells.js';
import { buildTies } from '../../server/providers/news/grid/ties.js';
import { isHeavy } from '../../server/providers/news/grid/modes.js';
import { openTrade } from '../../server/providers/news/grid/commerce/trade.js';
import { BACI } from './build-trade.mjs';

const codes = {
  'crude oil': '2709',
  'refined products': '2710',
  coal: '2701',
  lng: '271111',
};

export async function compareEnergy(path) {
  const energy = JSON.parse(
    await readFile(
      new URL(
        '../../public/world/curated/energy-dependencies.json',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  const registry = await loadWorldRegistry();
  const cells = buildCells(registry.countries);
  const old = buildTies({ cells, energy }).current;
  const ledger = new Map();
  const get = (from, to, code) => {
    const key = from + '/' + to + '/' + code;
    if (!ledger.has(key))
      ledger.set(key, {
        from,
        to,
        code,
        year: 2024,
        oldShare: null,
        newShare: null,
        oldHeavy: false,
        newHeavy: false,
      });
    return ledger.get(key);
  };
  for (const tie of old) {
    const row = get(tie.from, tie.to, codes[tie.measure.item]);
    row.oldShare = tie.measure.share;
    row.oldHeavy = isHeavy(tie);
  }
  const trade = openTrade(path);
  let checked = 0;
  const discrepancies = [];
  try {
    for (const to of trade.info().countries) {
      for (const [name, code] of Object.entries(codes)) {
        const market = trade.market(to, code, 2024, 250);
        const check = energy.importTonnes[to]?.[name];
        if (check != null) {
          checked++;
          if (
            market?.importTonnes == null ||
            Math.abs(market.importTonnes - check) > 0.000001
          )
            discrepancies.push({
              to,
              code,
              check,
              total: market?.importTonnes,
            });
        }
        if (!cells.byCode.has(to) || !market?.importTonnes) continue;
        for (const { iso3: from, tonnes } of market.suppliers) {
          if (!cells.byCode.has(from)) continue;
          const row = get(from, to, code);
          row.newShare = tonnes / market.importTonnes;
          row.newHeavy = isHeavy({
            family: 'dependence',
            measure: {
              share: row.newShare,
              itemTotal: market.importTonnes,
            },
          });
        }
      }
    }
  } finally {
    trade.close();
  }
  const rows = [...ledger.values()].sort(
    (a, b) =>
      a.from.localeCompare(b.from) ||
      a.to.localeCompare(b.to) ||
      a.code.localeCompare(b.code),
  );
  const counts = {
    original: rows.filter((row) => row.oldHeavy).length,
    complete: rows.filter((row) => row.newHeavy).length,
    left: rows.filter((row) => row.oldHeavy && !row.newHeavy).length,
    entered: rows.filter((row) => !row.oldHeavy && row.newHeavy).length,
    enteredFromMissing: rows.filter(
      (row) => row.oldShare == null && row.newHeavy,
    ).length,
    changed: rows.filter((row) => row.oldHeavy !== row.newHeavy).length,
  };
  return { counts, checked, discrepancies, rows };
}

function timing(fn) {
  const results = [];
  for (let i = 0; i < 11; i++) {
    const start = performance.now();
    const record = fn();
    assert.ok(record);
    results.push(performance.now() - start);
  }
  const first = results.shift();
  results.sort((a, b) => a - b);
  return {
    firstMs: +first.toFixed(2),
    medianMs: +((results[4] + results[5]) / 2).toFixed(2),
    maxRepeatMs: +results.at(-1).toFixed(2),
  };
}

async function audit({ db, changes }) {
  if (!db)
    throw new Error('Pass --db PATH_TO_DATABASE [--changes NEW_CSV_PATH]');
  const start = performance.now();
  const trade = openTrade(db);
  try {
    const openMs = +(performance.now() - start).toFixed(2);
    const info = trade.info();
    assert.equal(info.sha256, BACI.sha256);
    assert.deepEqual(info.observations, {
      2022: 11007862,
      2023: 11641922,
      2024: 11250411,
    });
    const registry = await loadWorldRegistry();
    const cells = buildCells(registry.countries);
    const outsideBoard = info.countries.filter((id) => !cells.byCode.has(id));
    const times = {
      openMs,
      country: timing(() => trade.country('EGY')),
      pair: timing(() => trade.pair('RUS', 'EGY', { limit: 2000 })),
      largePair: timing(() => trade.pair('CHN', 'USA', { limit: 2000 })),
      flow: timing(() => trade.flow('RUS', 'EGY', '1001')),
      search: timing(() => trade.search('wheat')),
      market: timing(() => trade.market('EGY', '1001')),
    };
    console.log(
      JSON.stringify({
        release: info.release,
        bytes: (await stat(db)).size,
        countries: info.countries.length,
        outsideBoard,
        products: info.products,
        observations: info.observations,
        quantities: info.quantities,
        times,
      }),
    );
    const wheat = trade.flow('RUS', 'EGY', '1001');
    const citrus = trade.flow('EGY', 'RUS', '0805');
    const chip = trade.flow('TWN', 'CHN', '854231');
    console.log(
      JSON.stringify({
        wheat: wheat.history,
        citrus: citrus.history,
        chip: chip.history,
      }),
    );
    assert.equal(wheat.usd, 3057344485);
    assert.equal(wheat.knownTonnes, 2.455);
    assert.equal(wheat.estimated, true);
    assert.equal(wheat.importShare.toFixed(4), '0.5876');
    assert.equal(wheat.exportShare.toFixed(4), '0.3375');
    assert.equal(wheat.importHHI.toFixed(3), '0.393');
    assert.equal(wheat.exportHHI.toFixed(3), '0.148');
    assert.equal(citrus.importShare.toFixed(4), '0.2486');
    assert.equal(citrus.exportShare.toFixed(4), '0.1918');
    for (const flow of [wheat, citrus, chip]) {
      assert.equal(flow.history.length, 3);
      const pair = trade.pair(flow.from, flow.to, { limit: 2000 });
      assert.equal(
        pair.usd,
        pair.products.reduce((n, p) => n + p.usd, 0),
      );
      const parent = pair.products.find(
        (p) => p.code === flow.code.slice(0, 4),
      );
      assert.ok(flow.usd <= parent.usd);
      if (flow.code.length === 4) {
        assert.equal(flow.usd, parent.usd);
        assert.deepEqual(flow.history, parent.history);
      }
    }
  } finally {
    trade.close();
  }
  const { counts, checked, discrepancies, rows } = await compareEnergy(db);
  const lng = rows.find(
    (row) => row.from === 'USA' && row.to === 'IND' && row.code === '271111',
  );
  console.log(JSON.stringify({ counts, checked, discrepancies, lng }));
  if (changes) {
    const fields = Object.keys(rows[0]);
    const lines = rows
      .filter((row) => row.oldHeavy !== row.newHeavy)
      .map((row) => fields.map((key) => row[key]).join(','));
    await writeFile(changes, [fields.join(','), ...lines, ''].join('\n'), {
      flag: 'wx',
    });
  }
  assert.equal(checked, 664);
  assert.deepEqual(discrepancies, []);
  assert.deepEqual(counts, {
    original: 569,
    complete: 629,
    left: 99,
    entered: 159,
    enteredFromMissing: 158,
    changed: 258,
  });
  assert.equal(lng.oldShare.toFixed(4), '0.2030');
  assert.equal(lng.newShare.toFixed(4), '0.1720');
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { db: { type: 'string' }, changes: { type: 'string' } },
  });
  await audit(values);
}
