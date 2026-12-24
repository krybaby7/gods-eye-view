import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createNewsService } from '../../index.js';
import { createCommerce } from './service.js';
import { demoFlow, demoSource } from './sample.js';

const flow = { view: 'flow', from: 'RUS', to: 'EGY', code: '1001' };
const countries = [
  { iso3: 'RUS', name: 'Russia' },
  { iso3: 'EGY', name: 'Egypt' },
];
const make = (overrides = {}) =>
  createCommerce({
    directory: 'ignored',
    env: {},
    exists: () => false,
    getCountries: async () => countries,
    now: () => Date.parse('2026-02-04'),
    ...overrides,
  });

test('news service isolates rehearsal from ordinary queries and grid recording', async (t) => {
  const cacheDir = await mkdtemp(path.join(os.tmpdir(), 'commerce-'));
  const news = createNewsService({
    cacheDir,
    env: {
      GEV_TRADE_DB: path.join(cacheDir, 'absent'),
      GEV_BALANCES_FILE: path.join(cacheDir, 'absent.json'),
    },
    fetchImpl: () => assert.fail('unexpected network request'),
  });
  t.after(async () => {
    await news.stop();
    await rm(cacheDir, { recursive: true, force: true });
  });
  const read = (query) => news.grid('commerce', query);
  assert.equal((await read(flow)).status, 503);
  const info = (await read({ view: 'info' })).body;
  assert.equal(info.available, false);
  assert.equal(info.examples, undefined);
  for (const [demo, kind] of Object.entries({
    agreement: 'direct',
    restriction: 'potential',
    vehicle: 'none',
    exemption: 'excluded',
    missing: 'potential',
  })) {
    const result = await read({ ...flow, demo });
    assert.equal(result.status, 200);
    const { events, flow: record, example } = result.body;
    assert.equal(example.hypothetical, true);
    assert.equal(events[0].kind, kind);
    assert.equal(record.domestic === null, demo === 'missing');
    assert.equal(record.estimated, true);
    assert.equal(record.knownTonnes, 2.455);
    assert.equal(
      record.domestic?.calorieShare?.toFixed(3),
      demo === 'missing' ? undefined : '0.330',
    );
  }
  assert.equal((await read(flow)).status, 503);
  assert.equal(
    (await news.grid('cell', { iso3: 'EGY' })).body.news.counts.main,
    0,
  );
});

test('only an explicit example can read the fixed country, year and product', async () => {
  const service = make();
  for (const change of [
    { demo: 'unknown' },
    { view: 'market' },
    { from: 'GBR' },
    { code: '0805' },
    { to: 'RUS' },
    { year: '2023' },
    { fraction: '-1' },
    { fraction: 'NaN' },
  ])
    assert.equal(
      (await service.read({ ...flow, demo: 'restriction', ...change })).status,
      400,
    );
  service.close();
  assert.equal((await service.read({ view: 'info' })).status, 503);
});

function fixture(t) {
  let closed = 0;
  const reports = [
    {
      id: '1',
      title: 'Russia restricts wheat exports',
      publishedAt: '2026-02-01',
      cells: [{ iso3: 'RUS', role: 'main', via: 'name' }],
    },
  ];
  const trade = {
    info: () => demoSource,
    close: () => closed++,
    market: () => demoFlow,
    flow: () => demoFlow,
    country: () => ({ iso3: 'EGY' }),
    pairValue: () => null,
    pair: (a, b) =>
      a === 'RUS' && b === 'EGY'
        ? { from: a, to: b, year: 2024, products: [demoFlow] }
        : null,
    search: () => [{ code: '1001', label: 'Wheat' }],
  };
  const service = make({
    exists: (file) => file.endsWith('.sqlite'),
    loadTrade: () => trade,
    getNews: async () => reports,
  });
  t.after(() => {
    service.close();
    assert.equal(closed, 1);
  });
  return service;
}

test('country starting point can discover a supplier report without assigning a new headline', async (t) => {
  const service = fixture(t);
  const { body } = await service.read({ view: 'country', iso3: 'EGY' });
  assert.equal(body.events[0].reading.kind, 'potential');
  assert.equal(body.events[0].from, 'RUS');
  const result = await service.read({ ...flow, fraction: '0.5' });
  assert.equal(result.body.scenario.exposedUsd, demoFlow.usd / 2);
  assert.equal(result.body.events[0].kind, 'potential');
  assert.equal(result.body.flow.domestic, null);
});

test('pair screen and criteria are request-local, with bounded pagination', async (t) => {
  const service = fixture(t);
  const query = { from: 'RUS', to: 'EGY', view: 'pair', filter: 'strategic' };
  const result = await service.read({ ...query, reasons: 'replacement' });
  assert.equal(result.body.pair.matched, 0);
  assert.equal(result.body.pair.count, 1);
  assert.equal((await service.read(query)).body.pair.matched, 1);
  assert.equal((await service.read({ ...query, offset: '-1' })).status, 400);
  assert.equal(
    (await service.read({ view: 'search', q: '1001' })).body.products[0].code,
    '1001',
  );
  assert.equal(
    (await service.read({ view: 'search', q: ' '.repeat(9) })).status,
    400,
  );
  for (const change of [
    { from: '../' },
    { from: 'XXX' },
    { code: '000' },
    { code: ';DELETE' },
    { year: '2021' },
  ])
    assert.equal((await service.read({ ...flow, ...change })).status, 400);
});

test('exporters can find a customer restriction from their own sheet', async (t) => {
  const reports = [
    {
      title: 'Egypt restricts wheat imports',
      publishedAt: '2026-02-02',
      cells: [['EGY', 'main', 'name']],
    },
  ];
  const service = make({
    exists: (file) => file.endsWith('.sqlite'),
    getNews: async () => reports,
    loadTrade: () => ({
      info: () => demoSource,
      close() {},
      country: () => ({ iso3: 'RUS' }),
      market: () => demoFlow,
    }),
  });
  t.after(() => service.close());
  const read = async () =>
    (await service.read({ view: 'country', iso3: 'RUS' })).body.events;
  const [item] = await read();
  assert.equal(item.reading.affected, 'RUS');
  assert.equal(item.from, 'RUS');
  assert.equal(item.to, 'EGY');
  assert.equal(item.reading.share, demoFlow.exportShare);
  reports.push({
    ...reports[0],
    title: 'Egypt exempts Russia from wheat import restrictions',
    publishedAt: '2026-02-03',
  });
  assert.deepEqual(
    (await read()).map((row) => row.reading.kind),
    ['excluded'],
  );
});

test('starting with a saved product headline uses real counterpart shares and honors a later exemption', async (t) => {
  const reports = [
    {
      id: 'ban',
      title: 'Russia restricts wheat exports',
      publishedAt: '2026-02-02',
      cells: [['RUS', 'main', 'name']],
    },
    {
      id: 'rule',
      title: 'Russia changes vehicle regulations',
      publishedAt: '2026-02-02',
      cells: [['RUS', 'main', 'name']],
    },
  ];
  const service = make({
    exists: (file) => file.endsWith('.sqlite'),
    getNews: async () => reports,
    loadTrade: () => ({
      info: () => demoSource,
      close() {},
      market: (iso3) =>
        iso3 === 'RUS'
          ? { customers: demoFlow.customers, label: demoFlow.label }
          : { suppliers: demoFlow.suppliers, label: demoFlow.label },
    }),
  });
  t.after(() => service.close());
  const read = (id, year) => service.read({ view: 'reports', id, year });
  assert.deepEqual(
    (await read()).body.reports.map((r) => r.id),
    ['ban'],
  );
  assert.equal((await read('rule')).status, 404);
  const [link] = (await read('ban')).body.links;
  assert.equal(link.reading.affected, 'EGY');
  assert.equal(link.reading.share, demoFlow.importShare);
  assert.deepEqual((await read('ban', 2022)).body.links, []);
  reports.push({
    ...reports[0],
    id: 'ex',
    title: 'Russia exempts Egypt from wheat export restrictions',
    publishedAt: '2026-02-03',
  });
  assert.deepEqual((await read('ban')).body.links, []);
  assert.equal((await read('ex')).body.links[0].reading.kind, 'excluded');
});
