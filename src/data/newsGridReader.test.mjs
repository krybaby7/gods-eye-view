import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  claudeSlot,
  createClaudeSlot,
} from '../../server/providers/common/claude-slot.js';
import { createGdeltQueue } from '../../server/providers/news/fetchers/gdeltDomain.js';
import { createGdeltFileFeed } from '../../server/providers/news/fetchers/gdeltFiles.js';
import { loadGridSorter } from '../../server/providers/news/grid/build.js';
import { createGrid } from '../../server/providers/news/grid/index.js';
import {
  placementsOf,
  shownPlacements,
} from '../../server/providers/news/grid/placement.js';
import {
  createClaudeGridReader,
  READER_MAX_OUTPUT_TOKENS,
} from '../../server/providers/news/grid/reader-claude.js';
import {
  COUNTRY_RULE,
  COUNTRY_RULE_HEADING,
  READER_SCHEMA,
  readerInput,
  readerInstructions,
} from '../../server/providers/news/grid/reader-instructions.js';
import {
  checkAnswer,
  READER_DEFAULT_DAILY_ROUNDS,
  READER_FIRST_HEADLINES,
  READER_RESENDS,
  READER_ROUND_GAP_MS,
  READER_ROUND_SIZE,
  readerSettings,
  unreadHeadlines,
} from '../../server/providers/news/grid/reader.js';
import { createGridRecord } from '../../server/providers/news/grid/record.js';
import { createNewsService } from '../../server/providers/news/index.js';
import { createNewsItemStore } from '../../server/providers/news/store.js';
import { createSearchAgents } from '../../server/providers/search/agents/index.js';
import { createSearchService } from '../../server/providers/search/index.js';

/**
 * The model reader of the country grid, section 9 of
 * docs/superpowers/plans/2026-12-21-country-grid-plan.md. No test here runs
 * Claude. Where the app would start Claude Code, a stand-in answers: a
 * function, or the small program the Search tests use in its place.
 */

const NOW = Date.parse('2026-12-22T12:00:00Z');
const HOUR = 3600_000;
const DAY = 24 * HOUR;
const ON = { GRID_READER: 'on' };

const { cells, outletNames } = await loadGridSorter();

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

/** A made-up headline; a lower `n` is newer. */
const made = (
  n,
  title = `Peru opens talks, round ${n}`,
  sourceId = 'reuters',
) => ({
  sourceId,
  title,
  url: `https://example.org/reader-${n}`,
  snippet: `Text under the headline ${n}.`,
  publishedAt: new Date(NOW - n * 60_000).toISOString(),
});
const many = (length, from = 1) =>
  Array.from({ length }, (_, index) => made(from + index));

const USAGE = Object.freeze({
  durationMs: 4000,
  inputTokens: 12,
  outputTokens: 340,
  cacheWriteTokens: 5200,
  cacheReadTokens: 0,
  costUsd: 0.006,
});
const READY = { installed: true, signedIn: true, disabledReason: null };

/**
 * A stand-in for the model. `answer(headline, row)` gives the codes for one
 * headline, or nothing to leave it without an answer.
 */
function standIn({ answer = () => [], status = READY, extra = [] } = {}) {
  const calls = [];
  return {
    calls,
    sent: (call = 0) => JSON.parse(calls[call].input),
    status: async () => status,
    async read(request) {
      calls.push(request);
      const labels = [...extra];
      for (const row of JSON.parse(request.input)) {
        const countries = answer(row.headline, row);
        if (countries) labels.push({ id: row.id, countries });
      }
      return { json: { labels }, model: 'stand-in-haiku', usage: USAGE };
    },
  };
}

/** A stand-in that never answers: its run ends only when it is stopped. */
function hanging() {
  const calls = [];
  return {
    calls,
    status: async () => READY,
    read(request) {
      calls.push(request);
      return new Promise((_, reject) => {
        const stop = () =>
          reject(
            Object.assign(new Error('stopped'), {
              reason: 'The round was stopped.',
            }),
          );
        if (request.signal.aborted) stop();
        else request.signal.addEventListener('abort', stop, { once: true });
      });
    },
  };
}

async function until(check, what = 'the awaited state') {
  for (let i = 0; i < 800; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail(`timed out waiting for ${what}`);
}

async function temporaryFolder(t, prefix = 'gev-grid-reader-') {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

/** A World list with made-up headlines, sorted by the code, and a reader. */
async function setup(
  t,
  {
    env = ON,
    candidates = many(3),
    model = standIn(),
    slot = createClaudeSlot(),
    cacheDir,
    clock = { ms: NOW },
    reader,
  } = {},
) {
  const dir = cacheDir || (await temporaryFolder(t));
  const store = createNewsItemStore({
    theaterId: 'world',
    cacheDir: dir,
    now: () => clock.ms,
    perSourceCap: 1000,
  });
  await store.load();
  const grid = createGrid({
    cacheDir: dir,
    env,
    now: () => clock.ms,
    reader: reader ?? { model, slot },
  });
  t.after(() => grid.stop());
  await grid.ready();
  const add = async (list) => {
    store.ingest(list, SOURCES);
    await grid.sortStore({ theaterId: 'world', store }).written;
    await store.save();
  };
  await add(candidates);
  const round = (options = {}) =>
    grid.considerRound({ collecting: true, ...options });
  const reader_ = async () => (await grid.status()).reader;
  const titled = (title) => store.list().find((item) => item.title === title);
  return {
    grid,
    store,
    dir,
    clock,
    model,
    slot,
    round,
    add,
    readerStatus: reader_,
    titled,
  };
}

// ---- Switched off as built --------------------------------------------------

test('the reader is off unless GRID_READER is on, with haiku and 30 rounds a day', () => {
  assert.deepEqual(readerSettings({}), {
    on: false,
    model: 'haiku',
    dailyRounds: 30,
  });
  assert.equal(READER_DEFAULT_DAILY_ROUNDS, 30);
  assert.equal(readerSettings({ GRID_READER: ' ON ' }).on, true);
  for (const value of ['', 'off', 'true', '1', 'yes'])
    assert.equal(readerSettings({ GRID_READER: value }).on, false, value);
  assert.deepEqual(
    readerSettings({
      GRID_READER: 'on',
      GRID_READER_MODEL: 'claude-haiku-4-5',
      GRID_READER_DAILY_ROUNDS: '12',
    }),
    { on: true, model: 'claude-haiku-4-5', dailyRounds: 12 },
  );
  for (const value of ['-1', '2.5', 'many'])
    assert.equal(
      readerSettings({ GRID_READER_DAILY_ROUNDS: value }).dailyRounds,
      30,
      value,
    );
  assert.equal(
    readerSettings({ GRID_READER_DAILY_ROUNDS: '0' }).dailyRounds,
    0,
  );
});

test('off means no run, no check of Claude Code and nothing written', async (t) => {
  const model = standIn();
  let checks = 0;
  model.status = async () => {
    checks++;
    return READY;
  };
  const { round, dir, readerStatus, grid } = await setup(t, { env: {}, model });
  assert.deepEqual(await round(), { started: false, reason: 'off' });
  assert.deepEqual(await round({ afterRefresh: true }), {
    started: false,
    reason: 'off',
  });
  await grid.idle();
  assert.equal(model.calls.length, 0);
  assert.equal(checks, 0);
  const status = await readerStatus();
  assert.equal(status.on, false);
  assert.equal(status.waiting, null);
  assert.equal(status.roundsToday, 0);
  assert.equal(status.lastRound, null);
  assert.equal(existsSync(path.join(dir, 'grid', 'reader.json')), false);
  // The sheet looks as it did before the reader existed.
  const peru = await grid.cell('PER');
  assert.deepEqual(peru.reader, { on: false, readUpTo: null, waiting: null });
  assert.ok(peru.news.main.every((item) => !item.read));
  assert.ok(peru.news.main.every((item) => item.cells.every((c) => !c.by)));
  assert.deepEqual(peru.news.counts.placedBy, {
    both: 0,
    model: 0,
    code: 0,
    unread: 3,
  });
});

test('nothing runs when the app is not collecting', async (t) => {
  const { grid, model } = await setup(t);
  assert.deepEqual(await grid.considerRound({ collecting: false }), {
    started: false,
    reason: 'not_collecting',
  });
  assert.deepEqual(await grid.considerRound({ afterRefresh: true }), {
    started: false,
    reason: 'not_collecting',
  });
  assert.equal(model.calls.length, 0);
});

// ---- What a round reads -----------------------------------------------------

test('a round reads only kept, unread headlines, newest first, at most 100', async (t) => {
  const { store, round, model, clock, readerStatus, titled } = await setup(t, {
    candidates: many(130),
  });
  const filed = (n, keep) =>
    store.setFiling(titled(`Peru opens talks, round ${n}`).id, {
      keep,
      area: keep ? 'diplomacy' : null,
      area2: null,
    });
  // Jev set aside the two newest and kept the third. The rest are unfiled,
  // which the app treats as kept.
  filed(1, false);
  filed(2, false);
  filed(3, true);
  assert.equal((await readerStatus()).waiting, 128);

  const first = await round();
  assert.equal(first.started, true);
  assert.equal(first.round.outcome, 'ok');
  assert.equal(first.round.sent, READER_ROUND_SIZE);
  assert.equal(first.round.read, 100);
  const sent = model.sent(0);
  assert.equal(sent.length, 100);
  assert.deepEqual(
    sent.slice(0, 3).map((row) => row.headline),
    [3, 4, 5].map((n) => `Peru opens talks, round ${n}`),
  );
  assert.equal(sent.at(-1).headline, 'Peru opens talks, round 102');
  assert.deepEqual(
    sent.map((row) => row.id),
    Array.from({ length: 100 }, (_, i) => `H${String(i + 1).padStart(3, '0')}`),
  );
  // The rest wait for the next round.
  assert.equal((await readerStatus()).waiting, 28);
  clock.ms += HOUR;
  assert.equal((await round()).round.read, 28);
  assert.deepEqual(
    model.sent(1).map((row) => row.headline),
    Array.from({ length: 28 }, (_, i) => `Peru opens talks, round ${i + 103}`),
  );
  clock.ms += HOUR;
  assert.deepEqual(await round(), {
    started: false,
    reason: 'nothing_to_read',
  });
  // Set aside after it was read or not, a headline Jev drops is never sent.
  const everySent = model.calls.flatMap((_, call) => model.sent(call));
  assert.equal(everySent.length, 128);
  assert.ok(everySent.every((row) => !/round (1|2)$/.test(row.headline)));
});

test('the model is given the id, the headline and the outlet name, and nothing else', async (t) => {
  const { round, model } = await setup(t, {
    candidates: [made(1, 'Peru declares a state of emergency')],
  });
  await round();
  const [request] = model.calls;
  assert.deepEqual(JSON.parse(request.input), [
    {
      id: 'H001',
      headline: 'Peru declares a state of emergency',
      outlet: outletNames.get('reuters'),
    },
  ]);
  assert.equal(request.input.includes('example.org'), false);
  assert.equal(request.input.includes('Text under the headline'), false);
  assert.equal(request.instructions, readerInstructions(cells.list));
  assert.equal(request.schema, READER_SCHEMA);
  assert.equal(request.model, 'haiku');
});

test('the rule for countries is the tested text, word for word', async () => {
  const spec = await readFile(
    new URL(
      '../../docs/superpowers/specs/2026-12-22-country-reader-instructions.md',
      import.meta.url,
    ),
    'utf8',
  );
  const heading = `### 2. ${COUNTRY_RULE_HEADING}\n`;
  const start = spec.indexOf(heading);
  const end = spec.indexOf('\n## Output');
  assert.ok(start > 0 && end > start);
  assert.equal(COUNTRY_RULE, spec.slice(start + heading.length, end).trim());
  // Its two lists are whole.
  assert.equal((COUNTRY_RULE.match(/^- /gm) || []).length, 12);
  assert.match(COUNTRY_RULE, /^The cells the headline is ABOUT\./);
  assert.match(COUNTRY_RULE, /Do not guess from the outlet\./);

  const instructions = readerInstructions(cells.list);
  assert.ok(instructions.includes(COUNTRY_RULE));
  assert.equal(cells.list.length, 256);
  for (const { iso3, name } of cells.list)
    assert.ok(instructions.includes(`\n${iso3} ${name}`), iso3);
  // A plain country carries no note; a territory and a disputed area do.
  assert.ok(instructions.includes('\nFRA France\n'));
  assert.ok(instructions.includes('\nHKG Hong Kong S.A.R. (territory)'));
  assert.ok(instructions.includes('\nSAH Western Sahara (disputed area)'));
  // No keep question is asked: the word appears only in the tested rule.
  assert.equal(
    instructions.split(COUNTRY_RULE).join('').includes('keep'),
    false,
  );
  assert.deepEqual(READER_SCHEMA.required, ['labels']);
  assert.deepEqual(READER_SCHEMA.properties.labels.items.required, [
    'id',
    'countries',
  ]);
  assert.equal(
    readerInput([
      {
        id: 'H001',
        headline: 'A',
        outlet: 'B',
        url: 'https://x',
        snippet: 's',
      },
    ]),
    '[{"id":"H001","headline":"A","outlet":"B"}]',
  );
});

test('when first switched on it reads the newest 300 in three rounds and nothing older', async (t) => {
  const { round, model, clock, readerStatus, add } = await setup(t, {
    candidates: many(350),
  });
  assert.equal((await readerStatus()).waiting, READER_FIRST_HEADLINES);
  for (let n = 0; n < 3; n++) {
    const outcome = await round();
    assert.equal(outcome.round.read, 100, `round ${n + 1}`);
    clock.ms += HOUR;
  }
  assert.deepEqual(await round(), {
    started: false,
    reason: 'nothing_to_read',
  });
  const sent = model.calls.flatMap((_, call) => model.sent(call));
  assert.equal(sent.length, 300);
  assert.equal(sent[0].headline, 'Peru opens talks, round 1');
  assert.equal(sent.at(-1).headline, 'Peru opens talks, round 300');
  const status = await readerStatus();
  assert.equal(status.waiting, 0);
  assert.equal(status.firstOnAt, new Date(NOW).toISOString());

  // What is collected from then on is read, even when its date is old.
  clock.ms += HOUR;
  await add([made(900, 'Chile reports an old story late')]);
  assert.equal((await readerStatus()).waiting, 1);
  assert.equal((await round()).round.read, 1);
  assert.equal(model.sent(3)[0].headline, 'Chile reports an old story late');
});

// ---- When a round runs ------------------------------------------------------

test('a round starts when the last one began at least an hour ago, and right after a Refresh', async (t) => {
  const { round, model, clock } = await setup(t, { candidates: many(450) });
  assert.equal((await round()).started, true);
  clock.ms += READER_ROUND_GAP_MS - 1;
  assert.deepEqual(await round(), { started: false, reason: 'too_soon' });
  assert.equal(model.calls.length, 1);
  // A Refresh does not wait for the hour.
  const afterRefresh = await round({ afterRefresh: true });
  assert.equal(afterRefresh.started, true);
  assert.equal(afterRefresh.round.afterRefresh, true);
  // The hour is counted from the round that began last.
  clock.ms += 1;
  assert.deepEqual(await round(), { started: false, reason: 'too_soon' });
  clock.ms += READER_ROUND_GAP_MS;
  assert.equal((await round()).started, true);
  assert.equal(model.calls.length, 3);
});

test('at most 30 rounds run in a day, and the count starts again the next day', async (t) => {
  const { round, model, clock, readerStatus, add, dir } = await setup(t, {
    candidates: [made(1)],
  });
  for (let n = 1; n <= READER_DEFAULT_DAILY_ROUNDS; n++) {
    assert.equal((await round({ afterRefresh: true })).started, true, `${n}`);
    await add([made(1000 + n)]);
  }
  assert.deepEqual(await round({ afterRefresh: true }), {
    started: false,
    reason: 'daily_cap',
  });
  assert.equal(model.calls.length, 30);
  const status = await readerStatus();
  assert.equal(status.roundsToday, 30);
  assert.equal(status.dailyRounds, 30);
  assert.equal(status.waiting, 1);

  // A restart does not forget the day's count.
  const again = standIn();
  const restarted = await setup(t, { cacheDir: dir, clock, model: again });
  assert.deepEqual(await restarted.round({ afterRefresh: true }), {
    started: false,
    reason: 'daily_cap',
  });
  assert.equal(again.calls.length, 0);

  clock.ms += DAY;
  assert.equal((await restarted.round()).started, true);
  assert.equal((await restarted.readerStatus()).roundsToday, 1);
});

test('the cap can be set, and 0 runs nothing', async (t) => {
  const two = await setup(t, {
    env: { ...ON, GRID_READER_DAILY_ROUNDS: '2' },
    candidates: many(250),
  });
  assert.equal((await two.round({ afterRefresh: true })).started, true);
  assert.equal((await two.round({ afterRefresh: true })).started, true);
  assert.equal((await two.round({ afterRefresh: true })).reason, 'daily_cap');
  const none = await setup(t, {
    env: { ...ON, GRID_READER_DAILY_ROUNDS: '0' },
  });
  assert.equal((await none.round()).reason, 'daily_cap');
  assert.equal(none.model.calls.length, 0);
});

test('a round the app was closed in still counts toward the day', async (t) => {
  const dir = await temporaryFolder(t);
  await mkdir(path.join(dir, 'grid'), { recursive: true });
  await writeFile(
    path.join(dir, 'grid', 'reader.json'),
    JSON.stringify({
      v: 1,
      firstOnAt: new Date(NOW - HOUR).toISOString(),
      lastBeganAt: new Date(NOW - 60_000).toISOString(),
      misses: {},
      rounds: [
        {
          startedAt: new Date(NOW - 60_000).toISOString(),
          outcome: 'running',
          sent: 40,
          read: 0,
          missing: 0,
        },
      ],
    }),
  );
  const { readerStatus, round } = await setup(t, { cacheDir: dir });
  const status = await readerStatus();
  assert.equal(status.roundsToday, 1);
  assert.equal(status.lastRound.outcome, 'interrupted');
  assert.equal((await round()).reason, 'too_soon');
});

// ---- What is checked --------------------------------------------------------

test('an answer for a headline not sent, a repeat and a code that is not a cell are dropped', async (t) => {
  const sent = new Map([
    ['H001', 'a'],
    ['H002', 'b'],
    ['H003', 'c'],
    ['H004', 'd'],
  ]);
  const checked = checkAnswer(
    {
      labels: [
        { id: 'H001', countries: ['USA', 'XXX', 'usa', ' chn ', 7, 'EU'] },
        { id: 'H001', countries: ['RUS'] },
        { id: 'H999', countries: ['FRA'] },
        { id: 'H002', countries: [] },
        { id: 'H003', countries: 'PER' },
        { countries: ['PER'] },
      ],
    },
    sent,
    cells.byCode,
  );
  assert.deepEqual(
    [...checked.readings],
    [
      ['a', ['USA', 'CHN']],
      ['b', []],
    ],
  );
  assert.deepEqual(checked.missing, ['c', 'd']);
  assert.deepEqual(checked.dropped, { notSent: 2, repeated: 1, notACell: 3 });
  for (const nothing of [null, {}, { labels: 'none' }, []])
    assert.deepEqual(checkAnswer(nothing, sent, cells.byCode).missing, [
      'a',
      'b',
      'c',
      'd',
    ]);

  // The same through a round: what is kept is only what passed the checks.
  const model = standIn({
    answer: () => ['PER', 'NOPE', 'per'],
    extra: [{ id: 'H777', countries: ['USA'] }],
  });
  const { round, grid } = await setup(t, { model, candidates: many(2) });
  const outcome = await round();
  assert.deepEqual(outcome.round.dropped, {
    notSent: 1,
    repeated: 0,
    notACell: 2,
  });
  const peru = await grid.cell('PER');
  assert.equal(peru.news.counts.placedBy.both, 2);
  assert.equal((await grid.cell('USA')).news.counts.main, 0);
});

test('a headline with no answer is sent again three times and no more', async (t) => {
  const silentOn = 'Peru opens talks, round 2';
  const answer = (headline) => (headline === silentOn ? null : ['PER']);
  const first = await setup(t, {
    candidates: many(3),
    model: standIn({ answer }),
  });
  const { clock, dir } = first;
  const one = await first.round();
  assert.deepEqual(
    [one.round.sent, one.round.read, one.round.missing],
    [3, 2, 1],
  );
  assert.equal((await first.readerStatus()).waiting, 1);
  clock.ms += HOUR;
  const two = await first.round();
  assert.deepEqual([two.round.sent, two.round.read], [1, 0]);
  assert.equal(two.round.outcome, 'failed');
  assert.equal(
    (await first.readerStatus()).lastFailure.message,
    'Claude gave no answer for the one headline sent.',
  );

  // The count of sendings is kept across a restart.
  const model = standIn({ answer });
  const later = await setup(t, { cacheDir: dir, clock, model, candidates: [] });
  for (let n = 0; n < 4; n++) {
    clock.ms += HOUR;
    await later.round();
  }
  const sendings = first.model.calls.length + model.calls.length;
  assert.equal(sendings, 1 + READER_RESENDS);
  assert.ok(
    model.calls.every((_, call) => model.sent(call)[0].headline === silentOn),
  );
  clock.ms += HOUR;
  assert.equal((await later.round()).reason, 'nothing_to_read');
  const status = await later.readerStatus();
  assert.equal(status.waiting, 0);
  assert.equal(status.gaveUp, 1);
  // It stays as the code sorter placed it, with no mark.
  const item = (await later.grid.cell('PER')).news.main.find(
    (entry) => entry.title === silentOn,
  );
  assert.equal(item.read, undefined);
  assert.deepEqual(item.cells, [{ iso3: 'PER', role: 'main', via: 'name' }]);
});

test('a round that fails is told in plain words and its headlines wait', async (t) => {
  const model = standIn();
  let failing = true;
  const read = model.read.bind(model);
  model.read = async (request) => {
    if (!failing) return read(request);
    model.calls.push(request);
    throw Object.assign(new Error('private'), {
      reason: 'Claude Code took too long and the round was stopped.',
      usage: { durationMs: 300_000, inputTokens: 9, outputTokens: 0 },
    });
  };
  const { round, clock, readerStatus } = await setup(t, { model });
  // More failures than a headline may go unanswered: a failed round is not
  // the headline's fault, so none is given up.
  for (let n = 0; n <= READER_RESENDS + 1; n++) {
    const outcome = await round();
    assert.equal(outcome.round.outcome, 'failed');
    assert.equal(outcome.round.read, 0);
    clock.ms += HOUR;
  }
  let status = await readerStatus();
  assert.equal(
    status.lastFailure.message,
    'Claude Code took too long and the round was stopped.',
  );
  assert.equal(status.lastRound.tokens.input, 9);
  assert.equal(status.roundsToday >= 1, true);
  assert.equal(status.waiting, 3);
  assert.equal(status.gaveUp, 0);
  assert.equal(status.readUpTo, null);
  failing = false;
  assert.equal((await round()).round.read, 3);
  status = await readerStatus();
  assert.equal(status.waiting, 0);
  assert.equal(status.lastRound.outcome, 'ok');
});

test('when Claude Code is not signed in nothing is run and the status says why', async (t) => {
  const model = standIn({
    status: {
      installed: true,
      signedIn: false,
      disabledReason:
        'Sign in with your Claude subscription using claude auth login.',
    },
  });
  const { round, clock, readerStatus } = await setup(t, { model });
  assert.deepEqual(await round(), { started: false, reason: 'not_ready' });
  assert.equal(model.calls.length, 0);
  const status = await readerStatus();
  assert.equal(
    status.lastFailure.message,
    'Claude Code is not ready. Sign in with your Claude subscription using claude auth login.',
  );
  assert.equal(status.lastFailure.at, new Date(NOW).toISOString());
  // No Claude run began, so the day's count is untouched.
  assert.equal(status.roundsToday, 0);
  assert.equal(status.waiting, 3);
  // It is tried again by the same rhythm, not at every pass.
  clock.ms += 10 * 60_000;
  assert.equal((await round()).reason, 'too_soon');
});

// ---- What is kept -----------------------------------------------------------

test('a reading is kept across a restart and never asked again', async (t) => {
  const first = await setup(t, {
    candidates: [
      made(1, 'Peru and Chile open trade talks'),
      made(2, 'Markets drift ahead of the holiday'),
    ],
    model: standIn({
      answer: (headline) =>
        headline.startsWith('Markets') ? ['USA'] : ['PER', 'CHL'],
    }),
  });
  const { clock, dir } = first;
  await first.round();
  const seen = async (grid) => {
    const usa = await grid.cell('USA');
    const peru = await grid.cell('PER');
    return JSON.stringify([usa.news, peru.news, peru.together, peru.reader]);
  };
  const before = await seen(first.grid);
  await first.grid.idle();
  const lines = (
    await readFile(path.join(dir, 'grid', 'record', '2026-12-22.jsonl'), 'utf8')
  )
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  const readings = lines.filter((line) => line.k === 'r');
  assert.equal(readings.length, 2);
  for (const line of readings) {
    assert.equal(line.model, 'stand-in-haiku');
    assert.equal(line.at, new Date(NOW).toISOString());
    assert.ok(Array.isArray(line.codes));
  }
  // The code sorter's own lines are as they were.
  assert.deepEqual(
    lines.filter((line) => line.k === 'h').map((line) => line.cells),
    [
      [
        ['PER', 'main', 'name'],
        ['CHL', 'main', 'name'],
      ],
      [],
    ],
  );

  // After a restart a model that would now answer otherwise is never asked.
  clock.ms += 2 * HOUR;
  const changed = standIn({ answer: () => ['FRA'] });
  const later = await setup(t, {
    cacheDir: dir,
    clock,
    model: changed,
    candidates: [],
  });
  assert.equal((await later.round()).reason, 'nothing_to_read');
  assert.equal((await later.round({ afterRefresh: true })).started, false);
  assert.equal(changed.calls.length, 0);
  assert.equal(await seen(later.grid), before);
  assert.equal(
    (await later.readerStatus()).readUpTo,
    new Date(NOW).toISOString(),
  );
});

test('the record keeps the first reading of a headline, also when it is sorted again', async (t) => {
  const dir = await temporaryFolder(t);
  const line = {
    id: 'h1',
    list: 'world',
    src: 'reuters',
    title: 'Made-up headline',
    pub: new Date(NOW - HOUR).toISOString(),
    v: 2,
    cells: [['PER', 'main', 'name']],
    pairs: [],
    groups: [],
    places: [],
    scope: 'inside',
  };
  const record = createGridRecord({ dir, now: () => NOW });
  await record.load();
  await record.addHeadlines([line]);
  await record.addReadings([
    { id: 'h1', codes: ['PER', 'CHL'], model: 'stand-in-haiku' },
    { id: 'not-on-record', codes: ['USA'], model: 'stand-in-haiku' },
  ]);
  await record.addReadings([{ id: 'h1', codes: ['FRA'], model: 'another' }]);
  await record.addHeadlines([{ ...line, v: 3, cells: [] }]);
  const expected = {
    codes: ['PER', 'CHL'],
    model: 'stand-in-haiku',
    at: new Date(NOW).toISOString(),
  };
  assert.deepEqual(record.get('h1').reading, expected);
  assert.equal(record.get('h1').v, 3);
  assert.equal(record.state().readingsInMemory, 1);

  const reloaded = createGridRecord({ dir, now: () => NOW + HOUR });
  await reloaded.load();
  assert.deepEqual(reloaded.get('h1').reading, expected);
  assert.equal(reloaded.get('not-on-record'), null);
  const kinds = (await readFile(path.join(dir, '2026-12-22.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .map((raw) => JSON.parse(raw).k);
  assert.deepEqual(kinds, ['h', 'r', 'h']);
});

// ---- Who made each placement ------------------------------------------------

test('a placement says whether both readers, the model alone or the code alone made it', () => {
  const line = {
    cells: [
      ['PER', 'main', 'name'],
      ['CHL', 'main', 'adjective'],
      ['BOL', 'mentioned', 'name'],
      ['ARG', 'mentioned', 'name'],
    ],
    pairs: ['CHL|PER'],
    scope: 'between',
  };
  // Not read: exactly the code sorter's placement, with no mark.
  assert.deepEqual(placementsOf(line), {
    read: false,
    cells: line.cells,
    pairs: ['CHL|PER'],
    scope: 'between',
  });
  const read = placementsOf({
    ...line,
    reading: { codes: ['PER', 'BOL', 'USA'] },
  });
  assert.equal(read.read, true);
  assert.deepEqual(read.cells, [
    ['PER', 'main', 'name', 'both'],
    ['CHL', 'main', 'adjective', 'code'],
    ['BOL', 'main', 'model', 'model'],
    ['ARG', 'mentioned', 'name'],
    ['USA', 'main', 'model', 'model'],
  ]);
  assert.deepEqual(read.pairs, [
    'BOL|CHL',
    'BOL|PER',
    'BOL|USA',
    'CHL|PER',
    'CHL|USA',
    'PER|USA',
  ]);
  assert.equal(read.scope, 'between');
  assert.deepEqual(shownPlacements({ ...line, reading: { codes: ['PER'] } }), [
    { iso3: 'PER', via: 'name', by: 'both' },
    { iso3: 'CHL', via: 'adjective', by: 'code' },
  ]);
  // The model read it and named nothing: the code's placement stands alone.
  assert.deepEqual(
    placementsOf({
      cells: [['IND', 'main', 'outlet']],
      scope: 'inside',
      reading: { codes: [] },
    }).cells,
    [['IND', 'main', 'outlet', 'code']],
  );
  // The model alone places a headline the code left nowhere.
  assert.deepEqual(
    placementsOf({ cells: [], scope: 'none', reading: { codes: ['USA'] } }),
    {
      read: true,
      cells: [['USA', 'main', 'model', 'model']],
      pairs: [],
      scope: 'inside',
    },
  );
  // More than four countries is a list, not a meeting of pairs.
  assert.deepEqual(
    placementsOf({
      cells: [],
      reading: { codes: ['USA', 'CHN', 'RUS', 'FRA', 'DEU'] },
    }).pairs,
    [],
  );
});

test('the grid shows the code sorter and the model side by side, with a mark on each placement', async (t) => {
  const titles = {
    border: 'France and Germany agree a border deal',
    emergency: 'Peru declares a state of emergency',
    markets: 'Markets drift ahead of the holiday',
    trade: 'Peru and Chile open trade talks',
    drought: 'Legislators ask for action on the drought',
    aid: 'Japan thanks the United States for flood aid',
  };
  const answers = {
    [titles.border]: ['FRA', 'DEU'],
    [titles.emergency]: [],
    [titles.markets]: ['USA'],
    [titles.trade]: ['PER', 'CHL', 'BOL'],
    [titles.drought]: ['IND'],
    // The newest headline gets no answer: it stays unread.
    [titles.aid]: null,
  };
  const { round, grid, store } = await setup(t, {
    candidates: [
      made(1, titles.aid),
      made(2, titles.border),
      made(3, titles.emergency),
      made(4, titles.markets),
      made(5, titles.trade),
      made(6, titles.drought, 'thehindu'),
    ],
    model: standIn({ answer: (headline) => answers[headline] }),
  });
  const before = JSON.stringify(store.list().map((item) => item.grid));
  await round();
  // The code sorter's own placement on each item is untouched.
  assert.equal(JSON.stringify(store.list().map((item) => item.grid)), before);

  const marks = async (iso3) => {
    const answer = await grid.cell(iso3);
    return Object.fromEntries(
      answer.news.main.map((item) => [
        item.title,
        item.cells.find((cell) => cell.iso3 === iso3).by ?? null,
      ]),
    );
  };
  assert.deepEqual(await marks('FRA'), { [titles.border]: 'both' });
  assert.deepEqual(await marks('PER'), {
    [titles.emergency]: 'code',
    [titles.trade]: 'both',
  });
  assert.deepEqual(await marks('USA'), {
    [titles.aid]: null,
    [titles.markets]: 'model',
  });
  assert.deepEqual(await marks('BOL'), { [titles.trade]: 'model' });
  // Placed by its outlet and named by the model too: both readers.
  assert.deepEqual(await marks('IND'), { [titles.drought]: 'both' });

  const usa = await grid.cell('USA');
  assert.deepEqual(usa.news.counts.placedBy, {
    both: 0,
    model: 1,
    code: 0,
    unread: 1,
  });
  const [unread, modelOnly] = usa.news.main;
  assert.equal(unread.read, undefined);
  assert.deepEqual(unread.cells, [
    { iso3: 'JPN', role: 'main', via: 'name' },
    { iso3: 'USA', role: 'main', via: 'name' },
  ]);
  assert.equal(modelOnly.read, true);
  assert.deepEqual(modelOnly.cells, [
    { iso3: 'USA', role: 'main', via: 'model', by: 'model' },
  ]);
  assert.deepEqual(usa.reader, {
    on: true,
    readUpTo: new Date(NOW).toISOString(),
    waiting: 1,
  });

  // A country only the model named is in the news with the others, and on
  // the pair.
  const bolivia = await grid.cell('BOL');
  assert.deepEqual(bolivia.together.map((partner) => partner.iso3).sort(), [
    'CHL',
    'PER',
  ]);
  const pair = await grid.pair('BOL', 'PER');
  assert.equal(pair.news.count, 1);
  assert.deepEqual(
    pair.news.items[0].cells.map((cell) => [cell.iso3, cell.by]),
    [
      ['PER', 'both'],
      ['CHL', 'both'],
      ['BOL', 'model'],
    ],
  );

  const overview = await grid.overview();
  assert.equal(overview.totals.readByModel, 5);
  assert.deepEqual(overview.totals.placedBy, { both: 5, model: 2, code: 1 });
  assert.equal(overview.totals.notPlaced, 0);
  assert.ok(overview.pairs.some((entry) => entry.pair === 'BOL|CHL'));
});

test('unread headlines are chosen by what the record and the filer say', () => {
  const item = (id, minutes, extra = {}) => ({
    id,
    publishedAt: new Date(NOW - minutes * 60_000).toISOString(),
    collectedAt: new Date(NOW).toISOString(),
    ...extra,
  });
  const onRecord = new Map([
    ['kept', {}],
    ['unfiled', {}],
    ['aside', {}],
    ['read', { reading: { codes: [] } }],
    ['tried', {}],
    ['gone', {}],
  ]);
  const ids = unreadHeadlines(
    [
      item('unfiled', 5),
      item('kept', 1, { filing: { keep: true } }),
      item('aside', 2, { filing: { keep: false } }),
      item('read', 3),
      item('unsorted', 4),
      item('tried', 6),
      item('gone', 7),
    ],
    {
      lineOf: (id) => onRecord.get(id) || null,
      misses: { tried: READER_RESENDS, gone: READER_RESENDS + 1 },
    },
  ).map((entry) => entry.id);
  assert.deepEqual(ids, ['kept', 'unfiled', 'tried']);
});

// ---- One Claude at a time ---------------------------------------------------

test('a claim that gives way holds the slot only until a Search or a Refresh claims it', () => {
  const slot = createClaudeSlot();
  const told = [];
  const release = slot.claimYielding('grid-reader', (by) => told.push(by));
  assert.equal(typeof release, 'function');
  // To a Search or a Refresh the slot still reads as free.
  assert.equal(slot.owner(), null);
  assert.equal(slot.yielding(), 'grid-reader');
  assert.equal(
    slot.claimYielding('grid-reader', () => {}),
    null,
  );

  const releaseSearch = slot.claim('search');
  assert.equal(typeof releaseSearch, 'function');
  assert.deepEqual(told, ['search']);
  assert.equal(slot.owner(), 'search');
  assert.equal(slot.yielding(), null);
  // The holder that gave way cannot free a slot it no longer has.
  release();
  assert.equal(slot.owner(), 'search');
  // Held by a Search: neither kind of claim gets it.
  assert.equal(
    slot.claimYielding('grid-reader', () => {}),
    null,
  );
  assert.equal(slot.claim('news'), null);
  releaseSearch();
  assert.equal(slot.owner(), null);

  // A holder that fails to stop does not refuse the claim.
  slot.claimYielding('grid-reader', () => {
    throw new Error('could not stop');
  });
  assert.equal(typeof slot.claim('news'), 'function');
  assert.equal(slot.owner(), 'news');

  // Released in the ordinary way, it is simply free again.
  const other = createClaudeSlot();
  const done = other.claimYielding('grid-reader', () => told.push('never'));
  done();
  assert.equal(other.yielding(), null);
  assert.equal(typeof other.claimYielding('grid-reader', () => {}), 'function');
  assert.deepEqual(told, ['search']);
});

test('a round takes the slot only when it is free', async (t) => {
  const { round, slot, model, readerStatus } = await setup(t);
  const release = slot.claim('search');
  assert.deepEqual(await round(), { started: false, reason: 'claude_busy' });
  assert.equal(model.calls.length, 0);
  assert.equal((await readerStatus()).roundsToday, 0);
  // Being refused does not use up the hour: it runs at the next pass.
  release();
  assert.equal((await round()).round.read, 3);
  assert.equal(slot.yielding(), null);
});

test('a round gives way to a Refresh at once, and its headlines wait', async (t) => {
  const model = hanging();
  const { round, slot, readerStatus, grid } = await setup(t, { model });
  const pending = round();
  await until(() => model.calls.length === 1, 'the round to begin');
  assert.equal((await readerStatus()).running, true);
  assert.equal(slot.owner(), null);
  assert.equal(slot.yielding(), 'grid-reader');

  const release = slot.claim('news');
  assert.equal(typeof release, 'function', 'the Refresh is not refused');
  assert.equal(model.calls[0].signal.aborted, true, 'stopped at once');
  const outcome = await pending;
  assert.equal(outcome.round.outcome, 'gave_way');
  assert.equal(outcome.round.gaveWayTo, 'news');
  assert.equal(
    outcome.round.message,
    'Stopped at once to give way to a Refresh.',
  );
  assert.equal(slot.owner(), 'news', 'the Refresh keeps the slot');
  let status = await readerStatus();
  assert.equal(status.running, false);
  assert.equal(status.waiting, 3);
  assert.equal(status.gaveUp, 0);
  assert.equal(status.lastFailure, null);
  assert.equal(status.readUpTo, null);
  // The allowance it had used is spent, so the stopped round counts.
  assert.equal(status.roundsToday, 1);
  assert.ok((await grid.cell('PER')).news.main.every((item) => !item.read));

  // While the Refresh runs nothing starts; right after it, a round does.
  assert.equal((await round({ afterRefresh: true })).reason, 'claude_busy');
  release();
  const next = round({ afterRefresh: true });
  await until(() => model.calls.length === 2, 'the round after the Refresh');
  slot.claim('search');
  const stopped = await next;
  assert.equal(stopped.round.gaveWayTo, 'search');
  assert.equal(
    stopped.round.message,
    'Stopped at once to give way to a Search.',
  );
  status = await readerStatus();
  assert.equal(status.roundsToday, 2);
  assert.equal(status.waiting, 3);
});

test('closing the app stops a round', async (t) => {
  const model = hanging();
  const { round, grid, slot } = await setup(t, { model });
  const pending = round();
  await until(() => model.calls.length === 1, 'the round to begin');
  grid.stop();
  const outcome = await pending;
  assert.equal(outcome.round.outcome, 'stopped');
  assert.equal(slot.yielding(), null);
  assert.equal((await round()).reason, 'off');
});

// ---- How Claude is run (a small program stands in for Claude Code) ----------

const standInProgram = fileURLToPath(
  new URL(
    '../../server/providers/search/agents/fixtures/fake-cli.mjs',
    import.meta.url,
  ),
);
const programInPlaceOfClaude = (options) => ({
  executable: process.execPath,
  executableArgs: [standInProgram, JSON.stringify(options)],
  env: process.env,
});
const claudeResult = (structured_output) =>
  JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    structured_output,
    duration_ms: 4000,
    usage: {
      input_tokens: 12,
      output_tokens: 340,
      cache_creation_input_tokens: 5200,
      cache_read_input_tokens: 800,
    },
    total_cost_usd: 0.006,
    modelUsage: { 'claude-haiku-stand-in': {} },
    session_id: 'private-session',
  });

test('a round runs Claude Code the way the digest does: restricted, no tools, a private file, a fixed shape', async (t) => {
  const dir = await temporaryFolder(t);
  const reply = path.join(dir, 'reply.json');
  const log = path.join(dir, 'claude-call.json');
  await writeFile(
    reply,
    claudeResult({ labels: [{ id: 'H001', countries: ['PER'] }] }),
  );
  const { round, readerStatus, grid } = await setup(t, {
    cacheDir: dir,
    candidates: [made(1, 'Peru declares a state of emergency')],
    reader: {
      slot: createClaudeSlot(),
      claudeOptions: programInPlaceOfClaude({ reply, log }),
    },
  });
  const outcome = await round();
  assert.equal(outcome.round.outcome, 'ok');
  assert.equal(outcome.round.read, 1);
  const status = await readerStatus();
  assert.deepEqual(status.lastRound.tokens, {
    input: 12,
    output: 340,
    cacheWrite: 5200,
    cacheRead: 800,
    total: 6352,
  });
  assert.equal(status.lastRound.costUsd, 0.006);
  assert.equal(status.lastRound.claudeMs, 4000);
  assert.equal(status.lastRound.model, 'claude-haiku-stand-in');
  assert.deepEqual(status.today.tokens, {
    input: 12,
    output: 340,
    cacheWrite: 5200,
    cacheRead: 800,
  });
  assert.equal((await grid.cell('PER')).news.counts.placedBy.both, 1);

  const call = JSON.parse(await readFile(log, 'utf8'));
  const flag = (name) => call.args[call.args.indexOf(name) + 1];
  assert.ok(call.args.includes('-p'));
  assert.ok(call.args.includes('--restricted'));
  assert.ok(call.args.includes('--no-session-persistence'));
  assert.equal(flag('--tools'), '');
  assert.equal(flag('--model'), 'haiku');
  assert.equal(flag('--output-format'), 'json');
  assert.deepEqual(call.mcpConfig, { mcpServers: {} });
  assert.deepEqual(JSON.parse(flag('--json-schema')).required, ['labels']);
  assert.equal(call.systemPrompt, readerInstructions(cells.list));
  assert.deepEqual(JSON.parse(call.prompt), [
    {
      id: 'H001',
      headline: 'Peru declares a state of emergency',
      outlet: 'Reuters',
    },
  ]);
  assert.equal(call.maxOutputTokens, String(READER_MAX_OUTPUT_TOKENS));
  assert.deepEqual(call.files, ['instructions.txt']);
  assert.equal(call.cwd.startsWith(path.resolve(dir)), false);
  // Only the operating system's own variables reach Claude Code.
  assert.equal(call.apiKey, undefined);
  assert.equal(existsSync(call.cwd), false, 'the private folder is removed');
});

test('GRID_READER_MODEL chooses the model', async (t) => {
  const dir = await temporaryFolder(t);
  const reply = path.join(dir, 'reply.json');
  const log = path.join(dir, 'claude-call.json');
  await writeFile(reply, claudeResult({ labels: [] }));
  const { round } = await setup(t, {
    cacheDir: dir,
    env: { ...ON, GRID_READER_MODEL: 'claude-haiku-4-5' },
    reader: {
      slot: createClaudeSlot(),
      claudeOptions: programInPlaceOfClaude({ reply, log }),
    },
  });
  await round();
  const { args } = JSON.parse(await readFile(log, 'utf8'));
  assert.equal(args[args.indexOf('--model') + 1], 'claude-haiku-4-5');
});

test('the Claude runner says in plain words why a run failed, and reads the sign-in', async (t) => {
  const dir = await temporaryFolder(t);
  const reply = path.join(dir, 'reply.json');
  await writeFile(reply, 'not json');
  // The program ends with a failure of its own.
  const failing = createClaudeGridReader(
    programInPlaceOfClaude({ reply, exitCode: 2 }),
  );
  const request = {
    instructions: 'i',
    input: '[]',
    schema: READER_SCHEMA,
    model: 'haiku',
  };
  await assert.rejects(failing.read(request), {
    reason: 'Claude Code did not finish the round.',
  });
  const missing = createClaudeGridReader({
    executable: 'gev-missing-claude-fixture',
  });
  await assert.rejects(missing.read(request), {
    reason: 'Claude Code could not be started on this machine.',
  });
  assert.match((await missing.status()).disabledReason, /Install Claude Code/);
  const garbled = createClaudeGridReader(programInPlaceOfClaude({ reply }));
  await assert.rejects(garbled.read(request), {
    reason: 'Claude Code answered in a form the app could not read.',
  });
  const slow = createClaudeGridReader({
    ...programInPlaceOfClaude({ mode: 'hang' }),
    timeoutMs: 300,
  });
  await assert.rejects(slow.read(request), {
    reason: 'Claude Code took too long and the round was stopped.',
  });
  const apiKeyOnly = createClaudeGridReader(
    programInPlaceOfClaude({ authMethod: 'api_key' }),
  );
  assert.match(
    (await apiKeyOnly.status()).disabledReason,
    /Sign in with your Claude subscription/,
  );
  assert.equal(
    (await createClaudeGridReader(programInPlaceOfClaude({})).status())
      .disabledReason,
    null,
  );
});

test('giving way stops the Claude Code program itself', async (t) => {
  const dir = await temporaryFolder(t);
  const log = path.join(dir, 'claude-call.json');
  const slot = createClaudeSlot();
  const { round, readerStatus } = await setup(t, {
    cacheDir: dir,
    reader: {
      slot,
      claudeOptions: programInPlaceOfClaude({ mode: 'hang', log }),
    },
  });
  const pending = round();
  // The program writes its call down when the model run itself begins.
  await until(() => {
    try {
      return Boolean(JSON.parse(readFileSync(log, 'utf8')).args);
    } catch {
      return false;
    }
  }, 'the stand-in program to start');
  const began = Date.now();
  assert.equal(typeof slot.claim('news'), 'function');
  const outcome = await pending;
  assert.ok(Date.now() - began < 5000, 'the program ended at once');
  assert.equal(outcome.round.outcome, 'gave_way');
  assert.equal((await readerStatus()).waiting, 3);
});

// ---- Through the news provider ---------------------------------------------

const feedTitles = [
  'France and Germany agree a border deal',
  'Peru declares a state of emergency',
];
const feeds = async (raw) => {
  const url = new URL(raw);
  if (url.hostname.endsWith('gdeltproject.org') || url.hostname === 't.me')
    return new Response('', { status: 404 });
  return new Response(
    `<rss><channel>${feedTitles
      .map(
        (title, n) =>
          `<item><title>${title} (${url.hostname})</title><link>https://${url.hostname}/${n}</link><pubDate>Tue, 22 Dec 2026 09:00:00 GMT</pubDate></item>`,
      )
      .join('')}</channel></rss>`,
  );
};

async function newsWithReader(t, { env = {}, gridReader, claudeOptions } = {}) {
  const cacheDir = await temporaryFolder(t, 'gev-grid-reader-news-');
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'log', () => {});
  const news = createNewsService({
    cacheDir,
    now: () => NOW,
    env: { NEWS_DIGEST_AGENT: 'perplexity', ...env },
    fetchImpl: feeds,
    gdeltQueue: createGdeltQueue({ sleep: async () => {} }),
    gdeltFiles: createGdeltFileFeed({ log: () => {} }),
    timers: { setInterval: () => ({}), clearInterval() {} },
    log: () => {},
    gridReader,
    claudeOptions,
  });
  t.after(() => news.stop());
  const collect = async () => {
    await news.snapshot('world');
    await (await news.context('world')).collector.collectAll();
  };
  const readerStatus = async () => (await news.grid('status')).body.reader;
  return { news, cacheDir, collect, readerStatus };
}

test('as installed, collecting and reading the grid start no Claude run', async (t) => {
  const dir = await temporaryFolder(t);
  const log = path.join(dir, 'claude-call.log');
  const { collect, readerStatus, cacheDir, news } = await newsWithReader(t, {
    gridReader: { claudeOptions: programInPlaceOfClaude({ log }) },
  });
  await collect();
  await news.readerIdle();
  const status = await readerStatus();
  assert.equal(status.on, false);
  assert.equal(status.roundsToday, 0);
  assert.equal(status.waiting, null);
  await news.grid('cell', { iso3: 'PER' });
  // The program standing in for Claude Code was never started, not even to
  // ask its version.
  assert.equal(existsSync(log), false);
  assert.equal(existsSync(path.join(cacheDir, 'grid', 'reader.json')), false);
});

test('switched on, a round follows a collection pass and the status and the sheet show it', async (t) => {
  const model = standIn({
    answer: (headline) => (headline.startsWith('Peru') ? ['PER'] : ['FRA']),
  });
  const { collect, readerStatus, news } = await newsWithReader(t, {
    env: ON,
    gridReader: { model },
  });
  await collect();
  await until(() => model.calls.length === 1, 'the first round');
  await news.readerIdle();
  const status = await readerStatus();
  assert.equal(status.on, true);
  assert.equal(status.model, 'haiku');
  assert.equal(status.list, 'world');
  assert.equal(status.roundsToday, 1);
  assert.ok(status.lastRound.read > 10);
  assert.equal(status.lastRound.read, model.sent(0).length);
  assert.equal(status.lastRound.outcome, 'ok');
  assert.equal(status.lastRound.startedAt, new Date(NOW).toISOString());
  assert.equal(status.lastRound.tokens.total, 5552);
  assert.equal(status.lastRound.durationMs, 0);
  assert.equal(status.today.read, status.lastRound.read);
  assert.equal(status.lastFailure, null);
  assert.equal(status.readUpTo, new Date(NOW).toISOString());
  // The status holds no headline.
  assert.equal(JSON.stringify(status).includes('border deal'), false);

  const peru = (await news.grid('cell', { iso3: 'PER' })).body;
  assert.ok(peru.news.main.length > 5);
  assert.ok(
    peru.news.main.every(
      (item) => item.cells.find((cell) => cell.iso3 === 'PER').by === 'both',
    ),
  );
  assert.equal(peru.reader.on, true);
  // France and Germany: the code names both, the model named France only.
  const germany = (await news.grid('cell', { iso3: 'DEU' })).body;
  assert.equal(germany.news.counts.placedBy.code, germany.news.counts.main);
  // Another pass within the hour starts nothing.
  await collect();
  await news.readerIdle();
  assert.equal(model.calls.length, 1);
});

test('a Refresh stops a running round at once, is not told Claude is busy, and a round follows it', async (t) => {
  const model = hanging();
  const { collect, readerStatus, news } = await newsWithReader(t, {
    env: { ...ON, NEWS_DIGEST_AGENT: 'claude' },
    gridReader: { model },
    claudeOptions: programInPlaceOfClaude({}),
  });
  await collect();
  await until(() => model.calls.length === 1, 'the round to begin');
  assert.equal(claudeSlot.yielding(), 'grid-reader');
  assert.equal((await news.snapshot('world')).digest.disabledReason, null);

  const { status, body } = await news.requestDigest('world');
  // The program standing in for Claude Code answered with something that is
  // not a digest, so the Refresh itself fails; it was run, not refused.
  assert.equal(status, 502);
  assert.notEqual(body.error, 'agent_busy');
  await until(() => model.calls.length === 2, 'the round after the Refresh');
  const reader = await readerStatus();
  const [stopped, next] = reader.recentRounds;
  assert.equal(stopped.outcome, 'gave_way');
  assert.equal(stopped.gaveWayTo, 'news');
  assert.equal(stopped.read, 0);
  assert.equal(next.afterRefresh, true);
  assert.equal(next.outcome, 'running');
  assert.equal(reader.running, true);
  assert.equal(reader.roundsToday, 2);
});

test('a Search stops a running round at once and is not refused', async (t) => {
  const model = hanging();
  const { collect, readerStatus, cacheDir } = await newsWithReader(t, {
    env: ON,
    gridReader: { model },
  });
  const search = createSearchService({
    cacheDir,
    agents: createSearchAgents({
      cacheDir,
      ...programInPlaceOfClaude({ mode: 'hang' }),
    }),
  });
  t.after(() => search.dispose());
  await collect();
  await until(() => model.calls.length === 1, 'the round to begin');
  assert.equal((await search.snapshot()).agents.claude.busy, false);

  const { id } = await search.ask({ question: 'What happened at the port?' });
  assert.equal(model.calls[0].signal.aborted, true);
  await until(
    async () => (await readerStatus()).lastRound.outcome === 'gave_way',
    'the round to end',
  );
  const reader = await readerStatus();
  assert.equal(reader.lastRound.gaveWayTo, 'search');
  assert.equal(claudeSlot.owner(), 'search');
  await search.cancel(id);
});
