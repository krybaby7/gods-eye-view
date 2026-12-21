import assert from 'node:assert/strict';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadGridSorter } from '../../server/providers/news/grid/build.js';
import { createGrid } from '../../server/providers/news/grid/index.js';
import {
  isPlaced,
  landHeadline,
  MAX_PAIR_CELLS,
} from '../../server/providers/news/grid/landing.js';
import {
  compareModes,
  HEAVY_DEFAULTS,
  heavySettings,
  isHeavy,
  tiesInMode,
} from '../../server/providers/news/grid/modes.js';
import { createGridRecord } from '../../server/providers/news/grid/record.js';
import {
  buildTies,
  loadTieInputs,
  TIE_KINDS,
} from '../../server/providers/news/grid/ties.js';
import { createGdeltQueue } from '../../server/providers/news/fetchers/gdeltDomain.js';
import { createGdeltFileFeed } from '../../server/providers/news/fetchers/gdeltFiles.js';
import { createNewsService } from '../../server/providers/news/index.js';
import { createNewsItemStore } from '../../server/providers/news/store.js';

const NOW = Date.parse('2026-12-21T12:00:00Z');
const DAY = 24 * 3600_000;
const curatedFile = (name) =>
  JSON.parse(
    readFileSync(
      new URL(`../../public/world/curated/${name}.json`, import.meta.url),
      'utf8',
    ),
  );

const { cells, sorter } = await loadGridSorter();
const inputs = await loadTieInputs();
const ties = buildTies({ cells, ...inputs, today: '2026-12-21' });

async function temporaryFolder(t, prefix = 'gev-grid-') {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

// ---- The table of ties ---------------------------------------------------

test('every row of every tie table loads under one key', () => {
  const summary = ties.summary();
  assert.equal(summary.skipped, 0, ties.skipped.join('; '));
  const count = (kind) => summary.byKind[kind] || 0;
  const alliances = curatedFile('alliances');
  for (const type of new Set(alliances.map((row) => row.type)))
    assert.equal(
      count(type),
      alliances.filter((row) => row.type === type).length,
      type,
    );
  assert.equal(count('rivalry'), curatedFile('rivalries').length);
  assert.equal(
    count('territorial_dispute'),
    curatedFile('territorial-disputes').length,
  );
  assert.equal(count('diplomatic_rupture'), curatedFile('ruptures').length);
  assert.equal(
    count('bloc_membership'),
    curatedFile('bloc-memberships').blocs.length,
  );
  const sanctions = curatedFile('sanctions-programmes');
  assert.equal(
    count('sanctions'),
    sanctions.ofac.mapped.reduce((sum, row) => sum + row[1].length, 0) +
      sanctions.uk.mapped.length,
  );
  // Bases are joined per sender and host; no site is dropped.
  const bases = curatedFile('foreign-bases').rows;
  const baseTies = ties.current.filter((tie) => tie.kind === 'foreign_base');
  assert.equal(
    baseTies.reduce((sum, tie) => sum + tie.sites.length, 0),
    bases.filter(
      (row) => row.sendingCountry && row.sendingCountry !== row.locatedIn,
    ).length,
  );
  assert.equal(
    count('energy_supply'),
    curatedFile('energy-dependencies').rows.length,
  );
  for (const tie of ties.all) {
    assert.ok(TIE_KINDS[tie.kind], tie.kind);
    assert.ok(tie.members.length >= 1);
    assert.ok(tie.members.every((code) => cells.byCode.has(code)));
    assert.ok(tie.origin, `${tie.id} names where it came from`);
    assert.ok(tie.sources.length >= 1, `${tie.id} names a source`);
  }
  assert.equal(new Set(ties.all.map((tie) => tie.id)).size, ties.all.length);
});

test('ties between two countries include the groups both belong to', () => {
  const kinds = (a, b) =>
    ties
      .between(a, b)
      .map((tie) => tie.group || tie.kind)
      .sort();
  assert.deepEqual(kinds('FRA', 'DEU'), ['EU', 'NATO']);
  assert.ok(kinds('RUS', 'UKR').includes('diplomatic_rupture'));
  assert.ok(kinds('USA', 'JPN').includes('foreign_base'));
  assert.deepEqual(ties.between('FRA', 'FRA'), []);
  assert.deepEqual(ties.between('FRA', 'XXX'), []);
  assert.deepEqual(ties.between('UKR', 'RUS'), ties.between('RUS', 'UKR'));
  assert.ok(ties.ofGroup('NATO').length >= 1);
  assert.ok(ties.ofGroup('NATO')[0].members.includes('TUR'));
});

test('a supply share is the supplier’s part of the buyer’s imports of one good', () => {
  const energy = ties.current.filter((tie) => tie.kind === 'energy_supply');
  const totals = new Map();
  for (const tie of energy) {
    assert.equal(tie.family, 'dependence');
    assert.equal(tie.measure.of, 'imports');
    assert.ok(tie.measure.share > 0 && tie.measure.share <= 1);
    const key = `${tie.to}/${tie.measure.item}`;
    totals.set(key, (totals.get(key) || 0) + tie.measure.share);
  }
  for (const [key, total] of totals)
    assert.ok(total <= 1.001, `${key} shares add up to ${total}`);
  assert.match(energy[0].detail, /Not a published statistic/);
});

test('a party that is not a cell keeps the tie on the cell that is', () => {
  const sahara = ties
    .ofCell('MAR')
    .find((tie) => tie.others.includes('POLISARIO'));
  assert.ok(sahara);
  assert.deepEqual(sahara.members, ['MAR']);
});

test('the saved board adds its relations and never invents a tie', () => {
  const board = {
    present: true,
    relations: [
      {
        id: 'rel_nato',
        sourceId: 'relations-curated',
        type: 'alliance',
        from: 'NATO',
        to: 'NATO',
        participants: ['USA'],
        detail: 'An older copy of a shipped row.',
        sources: ['https://example.org/old'],
      },
      {
        id: 'rel_dip_fra_bra',
        sourceId: 'relations-diplomatic',
        type: 'diplomatic_relation',
        from: 'FRA',
        to: 'BRA',
        detail: 'Embassies exchanged.',
        sources: ['https://example.org/dip'],
      },
      {
        id: 'rel_old',
        sourceId: 'relations-diplomatic',
        type: 'diplomatic_relation',
        from: 'FRA',
        to: 'PER',
        end: '2020-01-01',
        detail: 'Ended.',
        sources: ['https://example.org/ended'],
      },
      {
        id: 'rel_bloc_gcc_qat',
        sourceId: 'relations-blocs',
        type: 'bloc_membership',
        from: 'QAT',
        to: 'GCC',
        directed: true,
        sources: ['https://example.org/gcc'],
      },
      {
        id: 'rel_bloc_gcc_sau',
        sourceId: 'relations-blocs',
        type: 'bloc_membership',
        from: 'SAU',
        to: 'GCC',
        directed: true,
        sources: ['https://example.org/gcc'],
      },
      {
        id: 'rel_sanctions_ofac_x',
        sourceId: 'relations-sanctions-ofac',
        type: 'sanctions',
        from: 'USA',
        to: 'PRK',
        directed: true,
        scope: 'state',
        detail: 'Checked against the live list.',
        sources: ['https://example.org/ofac'],
      },
      {
        id: 'rel_un_x',
        sourceId: 'relations-sanctions-un',
        type: 'sanctions',
        from: 'UN',
        to: 'PRK',
        directed: true,
        detail: 'UN measures.',
        sources: ['https://example.org/un'],
      },
      {
        id: 'rel_bad',
        sourceId: 'relations-voting',
        type: 'made_up',
        from: 'FRA',
        to: 'BRA',
      },
    ],
  };
  const withBoard = buildTies({ cells, ...inputs, board, today: '2026-12-21' });
  // A shipped row keeps the shipped version.
  assert.equal(withBoard.byId.get('rel_nato').origin, 'curated/alliances.json');
  assert.ok(withBoard.byId.get('rel_nato').members.length > 20);
  assert.equal(
    withBoard.between('FRA', 'BRA').length,
    ties.between('FRA', 'BRA').length + 1,
  );
  // An ended tie is kept on file and is not a standing tie.
  assert.equal(withBoard.byId.get('rel_old').ended, true);
  assert.ok(!withBoard.current.some((tie) => tie.id === 'rel_old'));
  // Bloc rows from the board become one tie among the members.
  assert.deepEqual(withBoard.ofGroup('GCC')[0].members, ['QAT', 'SAU']);
  // The board's sanctions replace the table's for that sender only.
  const usa = withBoard.current.filter(
    (tie) => tie.kind === 'sanctions' && tie.from === 'USA',
  );
  assert.deepEqual(
    usa.map((tie) => tie.id),
    ['rel_sanctions_ofac_x'],
  );
  assert.ok(
    withBoard.current.some(
      (tie) => tie.kind === 'sanctions' && tie.from === 'GBR',
    ),
  );
  // The UN is not a cell: the tie sits on the country it names.
  assert.deepEqual(withBoard.byId.get('rel_un_x').members, ['PRK']);
  assert.ok(withBoard.skipped.some((line) => line.startsWith('rel_bad')));
});

test('a food and fertiliser table becomes supply ties when one exists', () => {
  const supply = {
    mode: 'modelled',
    version: 'TEST',
    period: '2024',
    label: 'From trade data. Not a published statistic.',
    rows: [
      {
        provider: 'UKR',
        dependent: 'EGY',
        item: 'wheat',
        family: 'food',
        volume: { value: 600, unit: 'tonnes/year' },
      },
      {
        provider: 'RUS',
        dependent: 'EGY',
        item: 'wheat',
        family: 'food',
        volume: { value: 400, unit: 'tonnes/year' },
      },
      {
        provider: 'RUS',
        dependent: 'BRA',
        item: 'potash',
        family: 'fertiliser',
        volume: { value: 50, unit: 'tonnes/year' },
      },
      {
        provider: 'EGY',
        dependent: 'EGY',
        item: 'wheat',
        family: 'food',
        volume: { value: 9, unit: 'tonnes/year' },
      },
    ],
  };
  const built = buildTies({ cells, curated: {}, supply, today: '2026-12-21' });
  assert.deepEqual(built.summary().byKind, {
    food_supply: 2,
    fertiliser_supply: 1,
  });
  const wheat = built.between('UKR', 'EGY')[0];
  // A row a country "supplies" to itself is not a tie, but it stays in the
  // total: the share is of everything the buyer imports of that good.
  assert.equal(wheat.measure.share, 0.5946);
  assert.match(
    wheat.detail,
    /Ukraine supplied 59% of Egypt's imported wheat in 2024/,
  );
  assert.equal(built.between('RUS', 'BRA')[0].measure.share, 1);
  assert.match(
    built.between('RUS', 'BRA')[0].detail,
    /supplied all Brazil's imported potash/,
  );
});

test('missing tie tables are named and the rest still load', async (t) => {
  const root = await temporaryFolder(t);
  const loaded = await loadTieInputs({ root, worldCacheDir: root });
  assert.ok(loaded.notes.some((note) => note.includes('alliances.json')));
  assert.ok(loaded.notes.some((note) => note.includes('No saved World Board')));
  assert.equal(buildTies({ cells, ...loaded }).current.length, 0);
});

test('a saved board on this machine is read for relations and office holders', async (t) => {
  const cache = await temporaryFolder(t);
  await mkdir(path.join(cache, 'world'), { recursive: true });
  await writeFile(
    path.join(cache, 'world', 'state.json'),
    JSON.stringify({
      version: 1,
      board: {
        features: {
          'relations-voting': {
            relations: [
              {
                id: 'rel_vote',
                type: 'un_alignment',
                from: 'FRA',
                to: 'BRA',
                detail: 'Voted alike.',
                sources: ['https://example.org/v'],
              },
            ],
          },
          wikidata: {
            actors: [
              {
                name: 'Ana Example',
                role: 'head-of-state',
                country: 'PER',
                office: 'President',
              },
              { name: '', role: 'head-of-state', country: 'PER' },
            ],
          },
        },
      },
    }),
  );
  const loaded = await loadTieInputs({ worldCacheDir: cache });
  assert.equal(loaded.board.present, true);
  assert.deepEqual(loaded.board.people, [
    { name: 'Ana Example', role: 'head-of-state', country: 'PER' },
  ]);
  assert.equal(loaded.board.relations[0].sourceId, 'relations-voting');
  assert.ok(
    !loaded.notes.some((note) => note.includes('No saved World Board')),
  );
});

// ---- Landing ---------------------------------------------------------------

test('a headline lands on each country, on the pair and on a group', () => {
  const two = landHeadline(
    sorter.sort({ title: 'France and Germany sign a pact' }),
  );
  assert.deepEqual(two.pairs, ['DEU|FRA']);
  assert.equal(two.scope, 'between');
  const group = landHeadline(sorter.sort({ title: 'NATO meets in Poland' }));
  assert.deepEqual(group.groups, ['NATO']);
  assert.deepEqual(group.pairs, []);
  assert.ok(isPlaced(group));
  const nothing = landHeadline(sorter.sort({ title: 'A quiet week' }));
  assert.ok(!isPlaced(nothing));
  assert.deepEqual(landHeadline(undefined).cells, []);
});

test('only countries named in the headline itself make a pair', () => {
  const landing = landHeadline(
    sorter.sort({
      title: 'Peru declares a state of emergency',
      snippet: 'Neighbouring Bolivia closed two crossings.',
    }),
  );
  assert.deepEqual(landing.pairs, []);
  assert.deepEqual(
    landing.cells.map((cell) => cell.role),
    ['main', 'mentioned'],
  );
});

test('a long list of countries lands on each and on no pair', () => {
  assert.equal(MAX_PAIR_CELLS, 4);
  const four = landHeadline(
    sorter.sort({ title: 'Peru, Chile, Brazil and Bolivia open talks' }),
  );
  assert.equal(four.pairs.length, 6);
  const five = landHeadline(
    sorter.sort({
      title: 'Peru, Chile, Brazil, Bolivia and Ecuador open talks',
    }),
  );
  assert.equal(five.cells.length, 5);
  assert.deepEqual(five.pairs, []);
  assert.equal(five.manyCountries, true);
});

// ---- The two modes ---------------------------------------------------------

test('heavy ties only is always part of everything', () => {
  const heavy = tiesInMode(ties.current, 'heavy');
  const everything = tiesInMode(ties.current, 'everything');
  assert.equal(everything.length, ties.current.length);
  assert.ok(heavy.length > 0 && heavy.length < everything.length);
  const ids = new Set(everything.map((tie) => tie.id));
  assert.ok(heavy.every((tie) => ids.has(tie.id)));
  assert.equal(
    tiesInMode(ties.current, 'no-such-mode').length,
    everything.length,
  );
});

test('what counts as heavy follows the settings', () => {
  const pick = (kind) => ties.current.find((tie) => tie.kind === kind);
  assert.equal(isHeavy(pick('alliance')), true);
  assert.equal(isHeavy(pick('rivalry')), true);
  assert.equal(isHeavy(pick('bloc_membership')), false);
  assert.equal(isHeavy(pick('foreign_base')), false);
  assert.equal(
    isHeavy(pick('foreign_base'), heavySettings({ kinds: 'foreign_base' })),
    true,
  );
  const supply = (share, itemTotal) => ({
    family: 'dependence',
    kind: 'energy_supply',
    measure: { share, itemTotal },
  });
  assert.equal(isHeavy(supply(0.2, 50_000)), true);
  assert.equal(isHeavy(supply(0.19, 50_000)), false);
  // One small shipment does not make a country dependent.
  assert.equal(isHeavy(supply(1, 5)), false);
  assert.equal(
    isHeavy(supply(0.1, 50_000), heavySettings({ share: '0.05' })),
    true,
  );
  assert.equal(isHeavy(supply(1, 5), heavySettings({ floor: '0' })), true);
  assert.equal(isHeavy({ ...pick('alliance'), ended: true }), false);
  assert.deepEqual(heavySettings({}), {
    kinds: [...HEAVY_DEFAULTS.kinds],
    minShare: 0.2,
    minItemTotal: 10_000,
  });
  assert.equal(heavySettings({ share: '7' }).minShare, 0.2);
});

test('the two modes are set side by side in numbers', () => {
  const compared = compareModes(ties.current);
  assert.equal(compared.everything.ties, ties.current.length);
  assert.ok(compared.heavy.ties < compared.everything.ties);
  assert.ok(compared.heavy.countries <= compared.everything.countries);
  assert.ok(
    compared.heavy.tiesPerCountry.most <=
      compared.everything.tiesPerCountry.most,
  );
  assert.equal(
    Object.values(compared.heavy.byKind).reduce((sum, n) => sum + n, 0),
    compared.heavy.ties,
  );
});

// ---- The forward record ----------------------------------------------------

const headline = (id, extra = {}) => ({
  id,
  list: 'world',
  src: 'reuters',
  title: `Made-up headline ${id}`,
  url: `https://example.org/${id}`,
  pub: new Date(NOW - 3600_000).toISOString(),
  v: 2,
  cells: [['PER', 'main', 'name']],
  pairs: [],
  groups: [],
  places: [],
  scope: 'inside',
  ...extra,
});

test('the record survives a restart and only ever grows', async (t) => {
  const dir = await temporaryFolder(t);
  const first = createGridRecord({ dir, now: () => NOW });
  await first.load();
  await first.addBaseline({ cells: 256, ties: 10 });
  await first.addBaseline({ cells: 256, ties: 10 });
  await first.addHeadlines([headline('a'), headline('b')]);
  await first.addFilings([
    { id: 'a', filing: { keep: true, area: 'economy', area2: null } },
    { id: 'zzz', filing: { keep: true } },
  ]);
  await first.addHeadlines([
    headline('b', { v: 3, cells: [['CHL', 'main', 'name']] }),
  ]);
  await first.addTieChange({ addedCount: 1, removedCount: 0 });
  await first.idle();
  assert.deepEqual(await readdir(dir), ['2026-12-21.jsonl']);
  const lines = (await readFile(path.join(dir, '2026-12-21.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.deepEqual(
    lines.map((line) => line.k),
    ['b', 'h', 'h', 'f', 'h', 't'],
  );

  const second = createGridRecord({ dir, now: () => NOW + 60_000 });
  await second.load();
  assert.equal(second.headlines().length, 2);
  assert.deepEqual(second.get('a').filing, {
    keep: true,
    area: 'economy',
    area2: null,
  });
  // The later line for the same headline is the one that is read.
  assert.deepEqual(second.get('b').cells, [['CHL', 'main', 'name']]);
  assert.equal(second.has('b', 3), true);
  assert.equal(second.has('b', 2), false);
  assert.equal(second.has('missing'), false);
  assert.deepEqual(
    second.marks().map((mark) => mark.k),
    ['b', 't'],
  );
  // A record that already has a first day never writes a second baseline.
  await second.addBaseline({ cells: 1 });
  assert.equal(second.state().lines, 6);
  assert.equal(second.state().firstDay, '2026-12-21');
});

test('a torn last line is skipped and the rest is read', async (t) => {
  const dir = await temporaryFolder(t);
  await writeFile(
    path.join(dir, '2026-12-21.jsonl'),
    `${JSON.stringify({ k: 'h', ...headline('a'), at: new Date(NOW).toISOString() })}\n{"k":"h","id":"b","ti`,
  );
  const record = createGridRecord({ dir, now: () => NOW });
  await record.load();
  assert.deepEqual(
    record.headlines().map((line) => line.id),
    ['a'],
  );
});

test('the record is kept without limit unless a limit is set', async (t) => {
  const dir = await temporaryFolder(t);
  const old = createGridRecord({ dir, now: () => NOW - 100 * DAY });
  await old.load();
  await old.addHeadlines([
    headline('old', { pub: new Date(NOW - 100 * DAY).toISOString() }),
  ]);
  await old.idle();

  const unlimited = createGridRecord({ dir, now: () => NOW });
  await unlimited.load();
  assert.equal(unlimited.state().days, 1);
  // Old days stay on disk; only the recent ones are held in memory.
  assert.equal(unlimited.headlines().length, 0);
  assert.equal(unlimited.state().lines, 1);

  const limited = createGridRecord({ dir, now: () => NOW, retainDays: 30 });
  await limited.load();
  assert.equal(limited.state().days, 0);
  assert.deepEqual(await readdir(dir), []);
});

// ---- The grid as a whole ---------------------------------------------------

const SOURCES = new Map(
  [
    ['reuters', 'international-wire'],
    ['thehindu', 'south-asia-press'],
  ].map(([id, perspective]) => [
    id,
    {
      id,
      folder: 'reporting',
      kind: 'independent',
      perspective,
      languages: ['en'],
      transport: { type: 'rss' },
    },
  ]),
);

const candidates = [
  ['reuters', 'France and Germany agree a border deal', 1],
  ['reuters', 'Germany and France to share a rail link', 2],
  ['reuters', 'Peru and Chile open trade talks', 3],
  ['reuters', 'Peru declares a state of emergency', 4],
  ['reuters', 'NATO ministers meet on Monday', 5],
  ['reuters', 'Markets drift ahead of the holiday', 6],
  ['thehindu', 'Legislators ask for action on the drought', 7],
  ['reuters', 'Japan thanks the United States for flood aid', 8],
].map(([sourceId, title, n]) => ({
  sourceId,
  title,
  url: `https://example.org/story-${n}`,
  publishedAt: new Date(NOW - n * 3600_000).toISOString(),
}));

async function gridWithNews(t, { cacheDir, env = {} } = {}) {
  const dir = cacheDir || (await temporaryFolder(t));
  const store = createNewsItemStore({
    theaterId: 'world',
    cacheDir: dir,
    now: () => NOW,
  });
  await store.load();
  store.ingest(candidates, SOURCES);
  const grid = createGrid({ cacheDir: dir, env, now: () => NOW });
  await grid.ready();
  const outcome = grid.sortStore({ theaterId: 'world', store });
  await outcome.written;
  await store.save();
  return { grid, store, dir, outcome };
}

test('collected headlines are sorted once and carry where they landed', async (t) => {
  const { grid, store, dir, outcome } = await gridWithNews(t);
  assert.equal(outcome.sorted, candidates.length);
  const byTitle = Object.fromEntries(
    store.list().map((item) => [item.title, item.grid]),
  );
  assert.deepEqual(
    byTitle['France and Germany agree a border deal'].cells.map(
      (cell) => cell.iso3,
    ),
    ['FRA', 'DEU'],
  );
  assert.equal(byTitle['Markets drift ahead of the holiday'].scope, 'none');
  assert.deepEqual(byTitle['Legislators ask for action on the drought'].cells, [
    { iso3: 'IND', role: 'main', via: 'outlet' },
  ]);
  // Sorting again adds nothing.
  assert.equal(grid.sortStore({ theaterId: 'world', store }).sorted, 0);
  await grid.idle();

  // After a restart the record already knows them: no second line is written.
  const later = createGrid({ cacheDir: dir, now: () => NOW + 60_000 });
  await later.ready();
  const reloaded = createNewsItemStore({
    theaterId: 'world',
    cacheDir: dir,
    now: () => NOW + 60_000,
  });
  await reloaded.load();
  for (const item of reloaded.list()) delete item.grid;
  assert.equal(
    later.sortStore({ theaterId: 'world', store: reloaded }).sorted,
    0,
  );
  assert.ok(reloaded.list().every((item) => item.grid?.v === sorter.version));
  const files = await readdir(path.join(dir, 'grid', 'record'));
  assert.deepEqual(files, ['2026-12-21.jsonl']);
  const kinds = (
    await readFile(path.join(dir, 'grid', 'record', files[0]), 'utf8')
  )
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).k);
  assert.deepEqual(kinds, ['b', ...candidates.map(() => 'h')]);
});

test('a country shows its news, its ties and who it is in the news with', async (t) => {
  const { grid } = await gridWithNews(t);
  const france = await grid.cell('fra');
  assert.equal(france.cell.iso3, 'FRA');
  assert.equal(france.news.counts.main, 2);
  assert.equal(france.news.counts.between, 2);
  assert.deepEqual(
    france.news.main.map((item) => item.title),
    [
      'France and Germany agree a border deal',
      'Germany and France to share a rail link',
    ],
  );
  assert.deepEqual(
    france.together.map(({ iso3, count, hasTie }) => [iso3, count, hasTie]),
    [['DEU', 2, true]],
  );
  // News that names the group is shown on the group's tie, and on no member.
  const nato = france.ties.find((tie) => tie.group === 'NATO');
  assert.equal(nato.news.count, 1);
  assert.equal(nato.news.latest[0].title, 'NATO ministers meet on Monday');
  assert.equal(
    france.news.main.some((item) => item.title.startsWith('NATO')),
    false,
  );
  assert.equal(
    france.ties[0].news.count > 0,
    true,
    'ties with news come first',
  );
  assert.equal(france.tieCounts.everything, france.ties.length);

  const heavy = await grid.cell('FRA', { mode: 'heavy' });
  assert.equal(heavy.mode, 'heavy');
  assert.ok(heavy.ties.length < france.ties.length);
  assert.ok(heavy.ties.every((tie) => tie.heavy));
  assert.equal(heavy.news.counts.main, 2, 'the mode filters ties, never news');
  assert.equal(await grid.cell('XXX'), null);
});

test('two countries in the news together without a tie on file are shown as that', async (t) => {
  const { grid } = await gridWithNews(t);
  const pair = await grid.pair('PER', 'CHL');
  assert.equal(pair.pair, 'CHL|PER');
  assert.equal(pair.news.count, 1);
  assert.equal(pair.onlyInTheNewsTogether, pair.ties.length === 0);
  const allies = await grid.pair('USA', 'JPN', { mode: 'heavy' });
  assert.equal(allies.news.count, 1);
  assert.ok(allies.ties.some((tie) => tie.kind === 'alliance'));
  assert.ok(allies.tieCounts.everything > allies.tieCounts.heavy);
  assert.equal(await grid.pair('PER', 'PER'), null);
  assert.equal(await grid.pair('PER', 'nowhere'), null);
});

test('the overview counts what was placed and what was not', async (t) => {
  const { grid } = await gridWithNews(t);
  const overview = await grid.overview();
  assert.deepEqual(
    {
      headlines: overview.totals.headlines,
      placed: overview.totals.placed,
      notPlaced: overview.totals.notPlaced,
      inside: overview.totals.insideOneCountry,
      between: overview.totals.betweenCountries,
    },
    { headlines: 8, placed: 7, notPlaced: 1, inside: 2, between: 4 },
  );
  assert.deepEqual(
    overview.notPlaced.map((item) => item.title),
    ['Markets drift ahead of the holiday'],
  );
  assert.equal(overview.cells.length, cells.list.length);
  assert.deepEqual(overview.pairs[0].pair, 'DEU|FRA');
  assert.equal(overview.pairs[0].count, 2);
  assert.deepEqual(
    overview.groups.map((group) => group.name),
    ['NATO'],
  );
  assert.equal(overview.modes.everything.ties, ties.current.length);
  assert.equal(overview.marks[0].k, 'b');
  const status = await grid.status();
  assert.equal(status.cells, cells.list.length);
  assert.equal(status.record.days, 1);
  assert.equal(status.savedBoard, false);
  assert.ok(status.notes.length >= 1);
});

test('headlines the filer set aside are kept on record and left out of the views', async (t) => {
  const { grid, store } = await gridWithNews(t);
  const peru = store
    .list()
    .find((item) => item.title.startsWith('Peru declares'));
  store.setFiling(peru.id, { keep: false, area: null, area2: null });
  const france = store
    .list()
    .find((item) => item.title.startsWith('France and'));
  store.setFiling(france.id, {
    keep: true,
    area: 'diplomacy',
    area2: 'logistics',
  });
  const outcome = grid.sortStore({ theaterId: 'world', store });
  assert.deepEqual([outcome.sorted, outcome.filed], [0, 2]);
  await outcome.written;
  const cell = await grid.cell('PER');
  assert.equal(cell.news.counts.main, 1);
  assert.equal(cell.setAsideInWindow, 1);
  assert.deepEqual((await grid.cell('FRA')).news.byArea, {
    diplomacy: 1,
    logistics: 1,
  });
  assert.equal((await grid.overview()).totals.setAsideByFiler, 1);
});

test('placing a headline by its outlet can be switched off', async (t) => {
  const { store } = await gridWithNews(t, { env: { GRID_HOME_DESKS: 'off' } });
  const item = store.list().find((entry) => entry.sourceId === 'thehindu');
  assert.deepEqual(item.grid.cells, []);
});

test('a change in the table of ties is written to the record', async (t) => {
  const { grid, dir } = await gridWithNews(t);
  await grid.idle();
  const seenFile = path.join(dir, 'grid', 'ties-seen.json');
  const seen = JSON.parse(await readFile(seenFile, 'utf8'));
  await writeFile(
    seenFile,
    JSON.stringify({ ids: [...seen.ids.slice(1), 'tie_that_was_withdrawn'] }),
  );
  const later = createGrid({ cacheDir: dir, now: () => NOW + DAY });
  await later.ready();
  await later.idle();
  const marks = (await later.overview()).marks;
  const change = marks.at(-1);
  assert.equal(change.k, 't');
  assert.equal(change.addedCount, 1);
  assert.deepEqual(change.removed, ['tie_that_was_withdrawn']);
  assert.equal(change.added[0].id, seen.ids[0]);
});

// ---- Through the news provider --------------------------------------------

test('the news provider sorts as it collects and answers for the grid', async (t) => {
  const cacheDir = await temporaryFolder(t, 'gev-grid-news-');
  t.mock.method(console, 'warn', () => {});
  const titles = [
    'France and Germany agree a border deal',
    'Peru declares a state of emergency',
  ];
  const fetchImpl = async (raw) => {
    const url = new URL(raw);
    if (url.hostname.endsWith('gdeltproject.org') || url.hostname === 't.me')
      return new Response('', { status: 404 });
    return new Response(
      `<rss><channel>${titles
        .map(
          (title, n) =>
            `<item><title>${title} (${url.hostname})</title><link>https://${url.hostname}/${n}</link><pubDate>Mon, 21 Dec 2026 09:00:00 GMT</pubDate></item>`,
        )
        .join('')}</channel></rss>`,
    );
  };
  const news = createNewsService({
    cacheDir,
    now: () => NOW,
    env: { NEWS_DIGEST_AGENT: 'perplexity' },
    fetchImpl,
    gdeltQueue: createGdeltQueue({ sleep: async () => {} }),
    gdeltFiles: createGdeltFileFeed({ log: () => {} }),
    timers: { setInterval: () => ({}), clearInterval() {} },
    log: () => {},
  });
  t.after(() => news.stop());
  await news.snapshot('world');
  await (await news.context('world')).collector.collectAll();
  const snapshot = await news.snapshot('world');
  assert.ok(snapshot.items.length > 10);
  assert.ok(snapshot.items.every((item) => item.grid?.v === sorter.version));

  const overview = await news.grid('overview');
  assert.equal(overview.status, 200);
  assert.equal(overview.body.totals.headlines, snapshot.items.length);
  assert.equal(overview.body.pairs[0].pair, 'DEU|FRA');
  const cell = await news.grid('cell', { iso3: 'PER', mode: 'heavy' });
  assert.equal(cell.body.mode, 'heavy');
  assert.ok(cell.body.news.counts.main > 5);
  assert.equal((await news.grid('cell', { iso3: 'nowhere' })).status, 404);
  assert.equal(
    (await news.grid('pair', { a: 'FRA', b: 'DEU' })).body.pair,
    'DEU|FRA',
  );
  assert.equal((await news.grid('status')).body.record.days, 1);
  await news.stop();
  const record = await readdir(path.join(cacheDir, 'grid', 'record'));
  assert.deepEqual(record, ['2026-12-21.jsonl']);
});
