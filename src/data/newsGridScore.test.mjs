import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  askModel,
  GRID_PASS_MARKS,
  readingsFromList,
  readingsFromRecord,
  scoreGrid,
  scoreSorter,
} from '../../scripts/score-country-sorter.mjs';
import { READER_RESENDS } from '../../server/providers/news/grid/reader.js';
import { COUNTRY_RULE } from '../../server/providers/news/grid/reader-instructions.js';

// Every headline here is made up.

/** A stand-in sorter: the made-up headline says where the code puts it. */
const sort = (item) => ({
  cells: (item.code || []).map((iso3) => ({ iso3, role: 'main', via: 'name' })),
});

const headline = (id, code = [], extra = {}) => ({
  id,
  title: `Made-up headline ${id}`,
  code,
  ...extra,
});

/** Both labellers keep each headline and give it the same countries. */
const agreed = (wanted) => {
  const rows = Object.entries(wanted).map(([id, countries]) => ({
    id,
    keep: true,
    countries,
  }));
  return [rows, rows];
};

const score = (headlines, wanted, readings, secondReadings) =>
  scoreGrid(headlines, ...agreed(wanted), {
    sort,
    readings: new Map(Object.entries(readings)),
    ...(secondReadings && {
      secondReadings: new Map(Object.entries(secondReadings)),
    }),
  });

test('the grid marks keep those of the sorter test and add S and T', () => {
  assert.deepEqual(
    { ...GRID_PASS_MARKS },
    { A: 90, B: 85, C: 75, D: 90, E: 70, S: 98, T: 95 },
  );
});

test('a placement by both readers counts for A, B and S', () => {
  const { marks, counts, passed, details } = score(
    [headline('1', ['KEN'])],
    { 1: ['KEN'] },
    { 1: ['KEN'] },
  );
  assert.deepEqual([marks.A, marks.B, marks.C, marks.S], [100, 100, 100, 100]);
  assert.equal(passed.S, true);
  assert.deepEqual(counts.kinds.both, { shown: 1, right: 1 });
  assert.deepEqual(details.scored, [
    {
      id: '1',
      title: 'Made-up headline 1',
      labellers: ['KEN'],
      shown: [{ iso3: 'KEN', by: 'both' }],
      exact: true,
    },
  ]);
});

test('a placement by the model alone counts for A and B and not for S', () => {
  const { marks, counts, passed } = score(
    [headline('1')],
    { 1: ['KEN'] },
    { 1: ['KEN'] },
  );
  assert.deepEqual([marks.A, marks.B, marks.S], [100, 100, null]);
  assert.equal(passed.S, null);
  assert.deepEqual(counts.kinds.model, { shown: 1, right: 1 });
});

test('a wrong placement by the code alone lowers A and leaves S alone', () => {
  const { marks, counts } = score(
    [headline('1', ['KEN', 'PER'])],
    { 1: ['KEN'] },
    { 1: ['KEN'] },
  );
  assert.deepEqual([marks.A, marks.B, marks.S], [50, 100, 100]);
  assert.deepEqual(counts.kinds.code, { shown: 1, right: 0 });
});

test('a wrong placement by both readers lowers S', () => {
  const { marks, passed } = score(
    [headline('1', ['KEN']), headline('2', ['PER'])],
    { 1: ['KEN'], 2: [] },
    { 1: ['KEN'], 2: ['PER'] },
  );
  assert.equal(marks.S, 50);
  assert.equal(passed.S, false);
});

test('a headline Jev set aside shows nothing', () => {
  const { marks, counts, details } = score(
    [
      headline('1', ['KEN'], { filing: { keep: false } }),
      headline('2', ['PER'], { filing: { keep: true } }),
    ],
    { 1: ['KEN'], 2: ['PER'] },
    { 2: ['PER'] },
  );
  assert.deepEqual([marks.A, marks.B], [100, 50]);
  assert.equal(counts.setAside, 1);
  assert.equal(counts.noReading, 0);
  assert.deepEqual(details.scored[0].shown, []);
});

test('an unread headline is scored on the code sorter alone', () => {
  const { marks, counts, details } = score(
    [headline('1', ['KEN'])],
    { 1: ['KEN', 'PER'] },
    {},
  );
  assert.deepEqual([marks.A, marks.B, marks.S], [100, 50, null]);
  assert.equal(counts.noReading, 1);
  assert.deepEqual(counts.kinds.unread, { shown: 1, right: 1 });
  assert.deepEqual(details.scored[0].shown, [{ iso3: 'KEN' }]);
});

test('marks D and E are taken on the joined placements', () => {
  const { marks, counts } = score(
    [headline('none'), headline('two', ['KEN'])],
    { none: [], two: ['KEN', 'PER'] },
    { none: ['FRA'], two: ['PER'] },
  );
  assert.equal(marks.D, 0);
  assert.equal(marks.E, 100);
  assert.equal(counts.labelledNone, 1);
  assert.equal(counts.several, 1);
});

test('T compares two readings as sets and leaves out one-off readings', () => {
  const { marks, counts, passed } = score(
    [headline('1'), headline('2'), headline('3'), headline('4')],
    {},
    { 1: ['KEN', 'PER'], 2: ['KEN'], 3: [] },
    { 1: ['PER', 'KEN', 'PER'], 2: ['PER'], 4: ['KEN'] },
  );
  assert.equal(marks.T, 50);
  assert.equal(passed.T, false);
  assert.equal(counts.readTwice, 2);
  assert.equal(counts.noSecondReading, 1);
});

test('T has no cases without second readings', () => {
  const { marks, passed } = score([headline('1')], {}, { 1: [] });
  assert.equal(marks.T, null);
  assert.equal(passed.T, null);
});

test('the grid score takes the same headlines as the sorter score', () => {
  const headlines = ['1', '2', '3', '4', '5'].map((id) => headline(id));
  const row = (id, keep, countries = []) => ({ id, keep, countries });
  const labelsA = [
    row('1', true, ['KEN']),
    row('2', true, ['KEN']),
    row('3', false),
    row('4', false),
  ];
  const labelsB = [
    row('1', true, ['KEN']),
    row('2', true, ['PER']),
    row('3', true),
    row('4', false),
  ];
  const sorterOnly = scoreSorter(headlines, labelsA, labelsB, sort);
  const grid = scoreGrid(headlines, labelsA, labelsB, {
    sort,
    readings: new Map(),
  });
  for (const key of [
    'headlines',
    'bothKeep',
    'keepDisagreed',
    'countriesDisagreed',
    'scored',
  ])
    assert.equal(grid.counts[key], sorterOnly.counts[key], key);
  assert.equal(grid.counts.scored, 1);
  assert.deepEqual(grid.details.disagreed, sorterOnly.details.disagreed);
});

test("the record's first reading of a headline is the one kept", () => {
  const readings = readingsFromRecord([
    { k: 'h', id: '1', codes: ['FRA'] },
    { k: 'r', id: '1', codes: ['KEN'] },
    { k: 'r', id: '1', codes: ['PER'] },
    { k: 'f', id: '2' },
    { k: 'r', id: '3' },
    { k: 'r', codes: ['KEN'] },
    null,
  ]);
  assert.deepEqual([...readings], [['1', ['KEN']]]);
});

test('a list of readings: first row wins, bad rows are skipped', () => {
  const readings = readingsFromList([
    { id: '1', countries: ['KEN'] },
    { id: '1', countries: ['PER'] },
    { id: 2, countries: ['KEN'] },
    { id: '3', countries: 'KEN' },
    null,
    { id: '4', countries: [] },
  ]);
  assert.deepEqual(
    [...readings],
    [
      ['1', ['KEN']],
      ['4', []],
    ],
  );
});

const cellList = [
  { iso3: 'KEN', name: 'Kenya', kind: 'state' },
  { iso3: 'PER', name: 'Peru', kind: 'state' },
];
const cells = {
  list: cellList,
  byCode: new Map(cellList.map((cell) => [cell.iso3, cell])),
};

/**
 * A stand-in model. `answer(row, call)` gives the countries for one headline
 * sent, or nothing to leave it without an answer.
 */
function standIn(answer, { extra = [] } = {}) {
  const requests = [];
  return {
    requests,
    async read(request) {
      requests.push(request);
      const labels = JSON.parse(request.input).flatMap((row) => {
        const countries = answer(row, requests.length);
        return countries ? [{ id: row.id, countries }] : [];
      });
      return {
        json: { labels: [...labels, ...extra] },
        usage: { inputTokens: 10, outputTokens: 5, costUsd: 0.01 },
      };
    },
  };
}

const ask = (headlines, model, options) =>
  askModel(headlines, {
    cells,
    outletNames: new Map([['made-up-paper', 'The Made-up Paper']]),
    model,
    modelName: 'haiku',
    ...options,
  });

test('the model is asked about kept headlines only, in batches', async () => {
  const headlines = [
    headline('a', [], {
      sourceId: 'made-up-paper',
      url: 'https://example.invalid/a',
      snippet: 'Text under the headline',
    }),
    headline('b', [], { filing: { keep: false } }),
    headline('c', [], { outlet: 'another-paper' }),
    headline('d'),
  ];
  const model = standIn(() => ['KEN']);
  const result = await ask(headlines, model, { roundSize: 2 });
  assert.equal(model.requests.length, 2);
  assert.deepEqual(JSON.parse(model.requests[0].input), [
    { id: 'H001', headline: 'Made-up headline a', outlet: 'The Made-up Paper' },
    { id: 'H002', headline: 'Made-up headline c', outlet: 'another-paper' },
  ]);
  assert.deepEqual(JSON.parse(model.requests[1].input), [
    { id: 'H001', headline: 'Made-up headline d', outlet: '' },
  ]);
  for (const { input, instructions, model: name } of model.requests) {
    assert.doesNotMatch(input, /example\.invalid|under the headline/);
    assert.ok(instructions.includes(COUNTRY_RULE));
    assert.equal(name, 'haiku');
  }
  assert.deepEqual(result.readings, [
    { id: 'a', countries: ['KEN'] },
    { id: 'c', countries: ['KEN'] },
    { id: 'd', countries: ['KEN'] },
  ]);
  assert.deepEqual(result.unanswered, []);
  assert.equal(result.rounds.length, 2);
  const [first] = result.rounds;
  assert.equal(typeof first.ms, 'number');
  assert.deepEqual(
    { ...first, ms: 0 },
    {
      sent: 2,
      read: 2,
      missing: 0,
      ms: 0,
      tokens: { input: 10, output: 5, cacheWrite: null, cacheRead: null },
      costUsd: 0.01,
    },
  );
});

test('an answer not asked for and a code that is no cell are dropped', async () => {
  const model = standIn(() => ['KEN', 'ZZZ'], {
    extra: [{ id: 'H999', countries: ['PER'] }],
  });
  const result = await ask([headline('a')], model);
  assert.deepEqual(result.readings, [{ id: 'a', countries: ['KEN'] }]);
});

test('a headline with no answer is sent again, then given up', async () => {
  const model = standIn((row) =>
    row.headline.endsWith(' b') ? null : ['KEN'],
  );
  const result = await ask([headline('a'), headline('b')], model);
  assert.equal(model.requests.length, 1 + READER_RESENDS);
  assert.deepEqual(result.unanswered, ['b']);
  assert.deepEqual(result.readings, [{ id: 'a', countries: ['KEN'] }]);
  assert.deepEqual(
    result.rounds.map(({ sent, read, missing }) => [sent, read, missing]),
    [
      [2, 1, 1],
      [1, 0, 1],
      [1, 0, 1],
      [1, 0, 1],
    ],
  );
});

test('a batch that fails is reported and its headlines sent again', async () => {
  const model = standIn((row, call) => {
    if (call === 1)
      throw Object.assign(new Error('boom'), {
        reason: 'Claude Code did not finish the round.',
      });
    return ['PER'];
  });
  const lines = [];
  const result = await ask([headline('a')], model, {
    log: (line) => lines.push(line),
  });
  assert.equal(
    result.rounds[0].failed,
    'Claude Code did not finish the round.',
  );
  assert.equal(result.rounds[0].missing, 1);
  assert.equal(result.rounds[1].failed, undefined);
  assert.deepEqual(result.readings, [{ id: 'a', countries: ['PER'] }]);
  assert.equal(lines.length, 2);
  assert.doesNotMatch(lines.join('\n'), /Made-up headline/);
});

test('the command line starts no Claude run without being allowed to', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'grid-score-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const headlinesFile = path.join(dir, 'headlines.json');
  const out = path.join(dir, 'readings.json');
  writeFileSync(
    headlinesFile,
    JSON.stringify(
      Array.from({ length: 101 }, (_, index) => headline(`n${index}`)),
    ),
  );
  const script = fileURLToPath(
    new URL('../../scripts/score-country-sorter.mjs', import.meta.url),
  );
  const run = spawnSync(
    process.execPath,
    [script, '--headlines', headlinesFile, '--ask-model', out],
    // No PATH: if the refusal ever broke, there is no Claude Code to start.
    { encoding: 'utf8', env: { PATH: dir } },
  );
  assert.equal(run.status, 2);
  assert.equal(existsSync(out), false);
  assert.match(run.stdout + run.stderr, /--allow-claude-runs/);
  assert.match(run.stdout + run.stderr, /2 Claude runs/);
});
