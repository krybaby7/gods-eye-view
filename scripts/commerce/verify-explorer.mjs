#!/usr/bin/env node
// Offline acceptance test against user-supplied complete data. No collector,
// storage or network. Exercise the same service the browser uses.
import assert from 'node:assert/strict';
import { loadWorldRegistry } from '../../server/providers/world/registry.js';
import { createCommerce } from '../../server/providers/news/grid/commerce/service.js';
import { demoFlow } from '../../server/providers/news/grid/commerce/sample.js';

if (!process.env.GEV_TRADE_DB || !process.env.GEV_BALANCES_FILE)
  throw Error(
    'Set GEV_TRADE_DB and GEV_BALANCES_FILE to the completed builds.',
  );
const reports = [];
const service = createCommerce({
  directory: '.',
  now: () => Date.parse('2026-02-05T00:00:00Z'),
  getCountries: async () => (await loadWorldRegistry()).countries,
  getNews: async () => reports,
});
async function read(view, params = {}) {
  const result = await service.read({ view, ...params });
  assert.equal(result.status, 200, JSON.stringify({ view, ...params }));
  return result.body;
}
const publish = (iso3, title, date) =>
  reports.unshift({
    title,
    id: String(reports.length + 1),
    source: 'Offline fixture',
    publishedAt: date,
    cells: [{ iso3, role: 'main', via: 'name' }],
  });

try {
  const state = await read('info');
  assert.ok(state.available && state.balances);
  const wheat = { from: 'RUS', to: 'EGY', code: '1001' };
  const { flow, scenario } = await read('flow', wheat);
  for (const key of [
    'year',
    'code',
    'knownTonnes',
    'usd',
    'importShare',
    'exportShare',
    'importEstimated',
    'exportEstimated',
  ])
    assert.equal(flow[key], demoFlow[key], key);
  assert.equal(flow.domestic.calorieShare.toFixed(4), '0.3302');
  assert.equal(flow.domestic.selfSufficiency.toFixed(4), '0.4469');
  assert.equal(scenario.exposedUsd, flow.usd / 4);
  const { pair, reverse } = await read('pair', {
    from: 'RUS',
    to: 'EGY',
    filter: 'strategic',
  });
  assert.equal(pair.products[0].code, '1001');
  assert.equal(pair.products[0].usd, flow.usd);
  assert.equal(
    pair.usd,
    (await read('pair', { from: 'EGY', to: 'RUS' })).reverse,
  );
  assert.ok(reverse > 0 && pair.strategic < pair.count);
  const disabled = await read('pair', {
    from: 'RUS',
    to: 'EGY',
    filter: 'strategic',
    reasons: '',
  });
  assert.equal(disabled.pair.matched, 0);
  const citrus = await read('market', { iso3: 'RUS', code: '0805' });
  assert.ok(citrus.suppliers.some((row) => row.iso3 === 'EGY'));
  assert.equal((await read('search', { q: '0805' })).products[0].code, '0805');
  const crab = await read('flow', { from: 'EGY', to: 'RUS', code: '160510' });
  assert.equal(crab.assessment.strategic, false);
  assert.equal(crab.flow.usd, 106);
  const semiconductor = await read('flow', {
    from: 'KOR',
    to: 'SGP',
    code: '8542',
  });
  assert.ok(semiconductor.flow.usd > 0);
  assert.equal(semiconductor.flow.domestic, null);
  assert.equal(semiconductor.flow.history.length, 3);
  const gas = { from: 'USA', to: 'IND', code: '271111' };
  const lng = await read('flow', gas);
  assert.equal(lng.flow.importTonneShare.toFixed(4), '0.1720');
  assert.equal(lng.flow.domestic.family, 'energy');
  assert.equal((await read('reports')).reports.length, 0);
  publish('RUS', 'Russia restricts wheat exports', '2026-02-01');
  const egypt = () => read('country', { iso3: 'EGY' });
  assert.equal((await egypt()).events[0].reading.affected, 'EGY');
  const id = (await read('reports')).reports[0].id;
  const connection = (await read('reports', { id })).links.find(
    (link) => link.to === 'EGY',
  );
  assert.equal(connection.reading.share, flow.importShare);
  assert.deepEqual((await read('reports', { id, year: 2022 })).links, []);
  publish(
    'RUS',
    'Russia exempts Egypt from wheat export restrictions',
    '2026-02-02',
  );
  assert.ok(
    !(await read('reports', { id })).links.some((link) => link.to === 'EGY'),
  );
  assert.equal((await read('flow', wheat)).events[0].kind, 'excluded');
  publish('EGY', 'Egypt restricts wheat imports', '2026-02-03');
  assert.ok(
    (await read('country', { iso3: 'RUS' })).events.some(
      (e) =>
        e.reading.affected === 'RUS' && e.reading.share === flow.exportShare,
    ),
  );
  publish('USA', 'US restricts LNG exports', '2026-02-04');
  assert.equal((await read('flow', gas)).events[0].affected, 'IND');
  assert.deepEqual(
    (await read('flow', { from: 'USA', to: 'IND', code: '2709' })).events,
    [],
  );
  console.log(
    'Verified worldwide explorer, example parity, filters, balances and isolated event paths.',
  );
  console.log({
    wheat: flow.usd,
    citrusSuppliers: citrus.suppliers.length,
    strategic: pair.strategic,
    total: pair.count,
    reverse,
    crab: crab.flow.usd,
    gasShare: lng.flow.importTonneShare,
    semiconductors: semiconductor.flow.usd,
  });
} finally {
  service.close();
}
