#!/usr/bin/env node
/**
 * Score the country sorter against two labellers.
 *
 *   node scripts/score-country-sorter.mjs --headlines <file> --labels-a <file> --labels-b <file>
 *        [--people <file>] [--details <file>] [--no-home-desks]
 *
 * headlines: a JSON array of {id, title, snippet?, sourceId?}. `sourceId` is
 *   the app's id of the outlet (`outlet` is read as the same thing). The
 *   app's own saved file
 *   (%LOCALAPPDATA%\GlobalEyeView\data\cache\news\world.json) also works: its
 *   `items` are read.
 * labels: a JSON array of {id, keep, countries: [codes]} per labeller, made by
 *   the rule in docs/superpowers/plans/2026-12-21-country-grid-plan.md.
 * people: optional JSON array of {name, role, country}: office holders, as the
 *   board's People data would give them.
 * details: optional path for a private file listing every scored headline.
 *   It holds headline text: keep it out of the repository.
 *
 * With the model reader (section 9.5 of the plan), what the grid shows is the
 * code sorter and the model's reading joined. To score that:
 *
 *   node scripts/score-country-sorter.mjs --grid --headlines <file> --labels-a <file> --labels-b <file>
 *        (--readings <file> | --record <folder>) [--second-readings <file>]
 *        [--people <file>] [--details <file>] [--no-home-desks]
 *
 * readings: a JSON array of {id, countries: [codes]}.
 * record: the app's record folder (<news cache>/grid/record), in place of
 *   `readings`: the readings the app itself kept.
 * second-readings: the same shape as `readings`, from asking the model again,
 *   for mark T. To make that file:
 *
 *   node scripts/score-country-sorter.mjs --headlines <file> --ask-model <file>
 *        [--allow-claude-runs]
 *
 * That starts Claude runs on your Claude plan, so without --allow-claude-runs
 * it starts nothing and only says how many it would start.
 *
 * The marks and their pass levels were fixed in the plan before any result
 * was seen. This script only counts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadGridSorter } from '../server/providers/news/grid/build.js';
import { shownPlacements } from '../server/providers/news/grid/placement.js';
import { createClaudeGridReader } from '../server/providers/news/grid/reader-claude.js';
import {
  READER_SCHEMA,
  readerInput,
  readerInstructions,
} from '../server/providers/news/grid/reader-instructions.js';
import {
  checkAnswer,
  READER_RESENDS,
  READER_ROUND_SIZE,
  readerSettings,
} from '../server/providers/news/grid/reader.js';

export const PASS_MARKS = Object.freeze({
  A: 90,
  B: 85,
  C: 75,
  D: 90,
  E: 70,
  F: 100,
});

/** A to E are the sorter's marks. S and T are those of section 9.5. */
export const GRID_PASS_MARKS = Object.freeze({
  A: 90,
  B: 85,
  C: 75,
  D: 90,
  E: 70,
  S: 98,
  T: 95,
});

const sameSet = (a, b) =>
  a.length === b.length && a.every((code) => b.includes(code));
const unique = (list) => [...new Set(Array.isArray(list) ? list : [])].sort();
const byId = (rows) => new Map(rows.map((row) => [row.id, row]));
const share = (part, whole) =>
  whole ? Math.round((part / whole) * 1000) / 10 : null;
const verdicts = (marks, passMarks) =>
  Object.fromEntries(
    Object.entries(marks).map(([mark, value]) => [
      mark,
      value === null ? null : value >= passMarks[mark],
    ]),
  );

/**
 * The labellers' countries for a headline, or null when it is not scored.
 * Both scores use this, so they are taken on the same headlines.
 */
function agreedCountries(item, a, b, counts, disagreed) {
  const rowA = a.get(item.id);
  const rowB = b.get(item.id);
  if (!rowA || !rowB) return null;
  if (rowA.keep !== rowB.keep) {
    counts.keepDisagreed++;
    disagreed.push({
      id: item.id,
      title: item.title,
      on: 'keep',
      a: rowA,
      b: rowB,
    });
    return null;
  }
  if (!rowA.keep) return null;
  counts.bothKeep++;
  const want = unique(rowA.countries);
  const wantB = unique(rowB.countries);
  if (!sameSet(want, wantB)) {
    counts.countriesDisagreed++;
    disagreed.push({
      id: item.id,
      title: item.title,
      on: 'countries',
      a: want,
      b: wantB,
    });
    return null;
  }
  counts.scored++;
  return want;
}

/**
 * The counts behind marks B to E, for one scored headline. The two counts for
 * mark A are kept by the caller, which names them for what it scores.
 */
function tally(counts, got, want) {
  const right = got.filter((code) => want.includes(code));
  counts.labelLandings += want.length;
  counts.labelLandingsFound += right.length;
  const exact = sameSet(got, want);
  if (exact) counts.exact++;
  if (!want.length) {
    counts.labelledNone++;
    if (!got.length) counts.labelledNoneLeft++;
  }
  if (want.length >= 2) {
    counts.several++;
    if (want.every((code) => got.includes(code))) counts.severalAllFound++;
  }
  return { right: right.length, exact };
}

/**
 * @param {Array<{id: string, title: string, snippet?: string}>} headlines
 * @param {Array<{id: string, keep: boolean, countries: string[]}>} labelsA
 * @param {Array<{id: string, keep: boolean, countries: string[]}>} labelsB
 * @param {(item: object) => {cells: Array<{iso3: string, role: string}>}} sort
 */
export function scoreSorter(headlines, labelsA, labelsB, sort) {
  const a = byId(labelsA);
  const b = byId(labelsB);
  const counts = {
    headlines: headlines.length,
    bothKeep: 0,
    keepDisagreed: 0,
    countriesDisagreed: 0,
    scored: 0,
    sorterLandings: 0,
    sorterLandingsRight: 0,
    labelLandings: 0,
    labelLandingsFound: 0,
    exact: 0,
    labelledNone: 0,
    labelledNoneLeft: 0,
    several: 0,
    severalAllFound: 0,
    stable: 0,
    sortedTwice: 0,
  };
  const details = { scored: [], disagreed: [] };
  for (const item of headlines) {
    const first = sort(item);
    const second = sort(item);
    counts.sortedTwice++;
    if (JSON.stringify(first) === JSON.stringify(second)) counts.stable++;
    const want = agreedCountries(item, a, b, counts, details.disagreed);
    if (!want) continue;
    const got = unique(
      first.cells
        .filter((cell) => cell.role === 'main')
        .map((cell) => cell.iso3),
    );
    const { right, exact } = tally(counts, got, want);
    counts.sorterLandings += got.length;
    counts.sorterLandingsRight += right;
    details.scored.push({
      id: item.id,
      title: item.title,
      labellers: want,
      sorter: got,
      exact,
    });
  }
  const marks = {
    A: share(counts.sorterLandingsRight, counts.sorterLandings),
    B: share(counts.labelLandingsFound, counts.labelLandings),
    C: share(counts.exact, counts.scored),
    D: share(counts.labelledNoneLeft, counts.labelledNone),
    E: share(counts.severalAllFound, counts.several),
    F: share(counts.stable, counts.sortedTwice),
  };
  return { counts, marks, passed: verdicts(marks, PASS_MARKS), details };
}

/**
 * Score what the grid shows: the sorter's placement joined with the model's
 * reading, the way the app joins them.
 *
 * @param {Array<{id: string, title: string, snippet?: string, filing?: {keep?: boolean}}>} headlines
 * @param {Array<{id: string, keep: boolean, countries: string[]}>} labelsA
 * @param {Array<{id: string, keep: boolean, countries: string[]}>} labelsB
 * @param {{
 *   sort: (item: object) => {cells: Array<{iso3: string, role: string, via: string}>},
 *   readings: Map<string, string[]>,
 *   secondReadings?: ?Map<string, string[]>,
 * }} known `readings` is what the app kept. `secondReadings` is what the
 *   model said when asked again.
 */
export function scoreGrid(
  headlines,
  labelsA,
  labelsB,
  { sort, readings, secondReadings = null },
) {
  const a = byId(labelsA);
  const b = byId(labelsB);
  const none = () => ({ shown: 0, right: 0 });
  const counts = {
    headlines: headlines.length,
    bothKeep: 0,
    keepDisagreed: 0,
    countriesDisagreed: 0,
    scored: 0,
    landings: 0,
    landingsRight: 0,
    labelLandings: 0,
    labelLandingsFound: 0,
    exact: 0,
    labelledNone: 0,
    labelledNoneLeft: 0,
    several: 0,
    severalAllFound: 0,
    kinds: { both: none(), model: none(), code: none(), unread: none() },
    setAside: 0,
    noReading: 0,
    readTwice: 0,
    readSame: 0,
    noSecondReading: 0,
  };
  const details = { scored: [], disagreed: [] };
  for (const item of headlines) {
    // Mark T needs no labels, so it is taken on every headline read.
    const reading = readings.get(item.id);
    const again = secondReadings?.get(item.id);
    if (reading && again) {
      counts.readTwice++;
      if (sameSet(unique(reading), unique(again))) counts.readSame++;
    } else if (reading) counts.noSecondReading++;

    const want = agreedCountries(item, a, b, counts, details.disagreed);
    if (!want) continue;
    let shown = [];
    if (item.filing?.keep === false) counts.setAside++;
    else {
      if (!reading) counts.noReading++;
      shown = shownPlacements({
        cells: sort(item).cells.map((cell) => [cell.iso3, cell.role, cell.via]),
        reading: reading ? { codes: reading } : undefined,
      });
    }
    for (const { iso3, by } of shown) {
      const kind = counts.kinds[by || 'unread'];
      kind.shown++;
      if (want.includes(iso3)) kind.right++;
    }
    const got = unique(shown.map((row) => row.iso3));
    const { right, exact } = tally(counts, got, want);
    counts.landings += got.length;
    counts.landingsRight += right;
    details.scored.push({
      id: item.id,
      title: item.title,
      labellers: want,
      shown: shown.map(({ iso3, by }) => ({ iso3, ...(by && { by }) })),
      exact,
    });
  }
  const marks = {
    A: share(counts.landingsRight, counts.landings),
    B: share(counts.labelLandingsFound, counts.labelLandings),
    C: share(counts.exact, counts.scored),
    D: share(counts.labelledNoneLeft, counts.labelledNone),
    E: share(counts.severalAllFound, counts.several),
    S: share(counts.kinds.both.right, counts.kinds.both.shown),
    T: share(counts.readSame, counts.readTwice),
  };
  return { counts, marks, passed: verdicts(marks, GRID_PASS_MARKS), details };
}

/** Readings from rows of {id, countries}. The first row for an id wins. */
export function readingsFromList(rows) {
  const readings = new Map();
  for (const row of rows)
    if (
      typeof row?.id === 'string' &&
      Array.isArray(row.countries) &&
      !readings.has(row.id)
    )
      readings.set(row.id, row.countries);
  return readings;
}

/**
 * Readings from the lines of the app's forward record. The first reading of a
 * headline wins, which is the rule the app applies.
 */
export function readingsFromRecord(lines) {
  return readingsFromList(
    lines
      .filter((line) => line?.k === 'r')
      .map(({ id, codes }) => ({ id, countries: codes })),
  );
}

/**
 * Ask the model for a reading of each headline Jev did not set aside, in
 * rounds and with the checks the app's reader uses. Each round is one Claude
 * run when `model` is the real one.
 *
 * @param {Array<{id: string, title: string, sourceId?: string, outlet?: string, filing?: {keep?: boolean}}>} headlines
 * @param {{
 *   cells: {list: Array<object>, byCode: Map<string, object>},
 *   outletNames: Map<string, string>,
 *   model: {read: (request: object) => Promise<{json: unknown, usage?: ?object}>},
 *   modelName: string,
 *   roundSize?: number,
 *   log?: (line: string) => void,
 * }} options `log` gets one line per round, with no headline text.
 * @returns {Promise<{
 *   readings: Array<{id: string, countries: string[]}>,
 *   unanswered: string[],
 *   rounds: Array<object>,
 * }>}
 */
export async function askModel(
  headlines,
  {
    cells,
    outletNames,
    model,
    modelName,
    roundSize = READER_ROUND_SIZE,
    log = () => {},
  },
) {
  const queue = headlines.filter((item) => item.filing?.keep !== false);
  const misses = new Map();
  const readings = [];
  const unanswered = [];
  const rounds = [];
  const measured = (n) => (Number.isFinite(n) && n >= 0 ? n : null);
  while (queue.length) {
    const batch = queue.splice(0, roundSize);
    const rows = batch.map((item, index) => ({
      id: `H${String(index + 1).padStart(3, '0')}`,
      headline: item.title,
      outlet:
        outletNames.get(item.sourceId || item.outlet) ||
        item.sourceId ||
        item.outlet ||
        '',
    }));
    const sent = new Map(rows.map((row, index) => [row.id, batch[index].id]));
    const started = Date.now();
    let answered = new Map();
    let usage;
    let failed;
    try {
      const result = await model.read({
        instructions: readerInstructions(cells.list),
        input: readerInput(rows),
        schema: READER_SCHEMA,
        model: modelName,
      });
      usage = result?.usage;
      answered = checkAnswer(result?.json, sent, cells.byCode).readings;
    } catch (error) {
      usage = error?.usage;
      failed = String(
        error?.reason || 'Claude Code did not finish the round.',
      ).slice(0, 200);
    }
    const round = {
      sent: batch.length,
      read: answered.size,
      missing: batch.length - answered.size,
      ms: Date.now() - started,
      tokens: {
        input: measured(usage?.inputTokens),
        output: measured(usage?.outputTokens),
        cacheWrite: measured(usage?.cacheWriteTokens),
        cacheRead: measured(usage?.cacheReadTokens),
      },
      costUsd: measured(usage?.costUsd),
      ...(failed && { failed }),
    };
    rounds.push(round);
    log(roundLine(round, rounds.length));
    for (const item of batch) {
      const countries = answered.get(item.id);
      if (countries) {
        readings.push({ id: item.id, countries });
        continue;
      }
      const times = (misses.get(item.id) || 0) + 1;
      misses.set(item.id, times);
      if (times > READER_RESENDS) unanswered.push(item.id);
      else queue.push(item);
    }
  }
  return { readings, unanswered, rounds };
}

function roundLine({ sent, read, ms, tokens, failed }, number) {
  const said = (n) => (n === null ? 'not reported' : n);
  return `Round ${number}: ${sent} headlines sent, ${read} read, ${(ms / 1000).toFixed(1)} seconds. Tokens: ${said(tokens.input)} in, ${said(tokens.output)} out, ${said(tokens.cacheWrite)} cache written, ${said(tokens.cacheRead)} cache read.${failed ? ` Failed: ${failed}` : ''}`;
}

function argument(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? null : process.argv[index + 1];
}

const USAGE = [
  'usage: node scripts/score-country-sorter.mjs --headlines <file> --labels-a <file> --labels-b <file> [--people <file>] [--details <file>] [--no-home-desks]',
  '       node scripts/score-country-sorter.mjs --grid --headlines <file> --labels-a <file> --labels-b <file> (--readings <file> | --record <folder>) [--second-readings <file>] [--people <file>] [--details <file>] [--no-home-desks]',
  '       node scripts/score-country-sorter.mjs --headlines <file> --ask-model <file> [--allow-claude-runs]',
].join('\n');

function usage() {
  console.error(USAGE);
  process.exit(2);
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function readHeadlines(file) {
  const raw = readJson(file);
  return Array.isArray(raw) ? raw : Object.values(raw.items || {});
}

/** Every line of the record's day files, oldest day first. */
function recordLines(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .sort()
    .flatMap((name) =>
      fs.readFileSync(path.join(dir, name), 'utf8').split('\n'),
    )
    .flatMap((text) => {
      if (!text.trim()) return [];
      // A line cut short when the app closed is left out.
      try {
        return [JSON.parse(text)];
      } catch {
        return [];
      }
    });
}

async function askMain(headlinesFile) {
  const out = argument('ask-model');
  if (!out || !headlinesFile) usage();
  const headlines = readHeadlines(headlinesFile);
  if (!process.argv.includes('--allow-claude-runs')) {
    const asked = headlines.filter((item) => item.filing?.keep !== false);
    const runs = Math.ceil(asked.length / READER_ROUND_SIZE);
    console.error(
      `Nothing was started. Asking about ${asked.length} headlines would start ${runs} Claude runs on your Claude plan, and more if some come back without an answer (each is sent again up to ${READER_RESENDS} times). To go ahead, add --allow-claude-runs.`,
    );
    process.exitCode = 2;
    return;
  }
  const model = createClaudeGridReader();
  // Checked first, and at no cost: rounds that cannot work are not started.
  const { disabledReason } = await model.status();
  if (disabledReason) {
    console.error(`Claude Code is not ready. ${disabledReason}`);
    process.exitCode = 1;
    return;
  }
  const { cells, outletNames } = await loadGridSorter();
  const result = await askModel(headlines, {
    cells,
    outletNames,
    model,
    modelName: readerSettings(process.env).model,
    log: (line) => console.log(line),
  });
  fs.writeFileSync(out, JSON.stringify(result.readings, null, 2));
  console.log(
    `Readings for ${result.readings.length} headlines written to ${out}. Without an answer: ${result.unanswered.length}.`,
  );
}

async function main() {
  const headlinesFile = argument('headlines');
  if (process.argv.includes('--ask-model')) return askMain(headlinesFile);
  const grid = process.argv.includes('--grid');
  const fileA = argument('labels-a');
  const fileB = argument('labels-b');
  const readingsFile = argument('readings');
  const recordDir = argument('record');
  if (!headlinesFile || !fileA || !fileB) usage();
  // One source of readings, so it is never in doubt which was scored.
  if (grid && Boolean(readingsFile) === Boolean(recordDir)) usage();
  const headlines = readHeadlines(headlinesFile);
  const peopleFile = argument('people');
  const people = peopleFile ? readJson(peopleFile) : [];
  // --no-home-desks scores the sorter with its outlet rule switched off, so
  // both numbers can be reported side by side.
  const homeDesks = !process.argv.includes('--no-home-desks');
  const { sorter } = await loadGridSorter({ people, homeDesks });
  const sort = (item) =>
    sorter.sort({ ...item, sourceId: item.sourceId || item.outlet });
  const labelsA = readJson(fileA);
  const labelsB = readJson(fileB);
  let result;
  if (grid) {
    const secondFile = argument('second-readings');
    result = scoreGrid(headlines, labelsA, labelsB, {
      sort,
      readings: readingsFile
        ? readingsFromList(readJson(readingsFile))
        : readingsFromRecord(recordLines(recordDir)),
      secondReadings: secondFile
        ? readingsFromList(readJson(secondFile))
        : null,
    });
  } else result = scoreSorter(headlines, labelsA, labelsB, sort);
  const { counts, marks, passed } = result;
  console.log(
    `Headlines: ${counts.headlines}. Both labellers keep: ${counts.bothKeep}. They disagree on keep: ${counts.keepDisagreed}.`,
  );
  console.log(
    `Of those kept by both, they disagree on the countries of ${counts.countriesDisagreed}. Scored: ${counts.scored}.`,
  );
  console.log(
    `Leaders' names: ${people.length ? `${people.length} office holders supplied` : 'none supplied'}. Outlet rule: ${homeDesks ? 'on' : 'off'}.`,
  );
  const passMarks = grid ? GRID_PASS_MARKS : PASS_MARKS;
  const line = (mark, text, part, whole) =>
    console.log(
      `${mark}  ${marks[mark] === null ? 'no cases' : `${marks[mark]}%`.padEnd(8)} pass ${passMarks[mark]}%  ${passed[mark] === null ? '-' : passed[mark] ? 'PASSED' : 'MISSED'}  ${text} (${part} of ${whole})`,
    );
  const placed = grid ? 'placements shown' : "sorter's landings";
  const placer = grid ? 'the grid' : 'the sorter';
  line(
    'A',
    `${placed} the labellers also made`,
    grid ? counts.landingsRight : counts.sorterLandingsRight,
    grid ? counts.landings : counts.sorterLandings,
  );
  line(
    'B',
    `labellers' landings ${grid ? 'shown' : 'the sorter found'}`,
    counts.labelLandingsFound,
    counts.labelLandings,
  );
  line(
    'C',
    'headlines with exactly the same countries',
    counts.exact,
    counts.scored,
  );
  line(
    'D',
    `no-country headlines ${placer} also left`,
    counts.labelledNoneLeft,
    counts.labelledNone,
  );
  line(
    'E',
    'several-country headlines found in full',
    counts.severalAllFound,
    counts.several,
  );
  if (grid) {
    const { both, model, code, unread } = counts.kinds;
    line(
      'S',
      'sure placements the labellers also made',
      both.right,
      both.shown,
    );
    line(
      'T',
      'headlines named the same when read again',
      counts.readSame,
      counts.readTwice,
    );
    const also = ({ shown, right }) => `${right} of ${shown}`;
    console.log(
      `Placements the labellers also made, by who placed them: both readers ${also(both)}; the model alone ${also(model)}; the code alone ${also(code)}; not read by the model ${also(unread)}.`,
    );
    console.log(
      `Scored headlines set aside by the filer: ${counts.setAside}. With no reading: ${counts.noReading}.`,
    );
    console.log(
      `Headlines with a first reading and no second one, left out of T: ${counts.noSecondReading}.`,
    );
  } else
    line(
      'F',
      'same answer when sorted twice',
      counts.stable,
      counts.sortedTwice,
    );
  const detailsFile = argument('details');
  if (detailsFile) {
    fs.writeFileSync(detailsFile, JSON.stringify(result, null, 2));
    console.log(
      `Details written to ${detailsFile} (holds headline text: keep it out of the repository).`,
    );
  }
}

// pathToFileURL, so this also matches a Windows path on the owner's PC.
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
