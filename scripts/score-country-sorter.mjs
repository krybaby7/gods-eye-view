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
 * The marks and their pass levels were fixed in the plan before any result
 * was seen. This script only counts.
 */
import fs from 'node:fs';
import { loadGridSorter } from '../server/providers/news/grid/build.js';

export const PASS_MARKS = Object.freeze({
  A: 90,
  B: 85,
  C: 75,
  D: 90,
  E: 70,
  F: 100,
});

const sameSet = (a, b) =>
  a.length === b.length && a.every((code) => b.includes(code));
const unique = (list) => [...new Set(Array.isArray(list) ? list : [])].sort();

/**
 * @param {Array<{id: string, title: string, snippet?: string}>} headlines
 * @param {Array<{id: string, keep: boolean, countries: string[]}>} labelsA
 * @param {Array<{id: string, keep: boolean, countries: string[]}>} labelsB
 * @param {(item: object) => {cells: Array<{iso3: string, role: string}>}} sort
 */
export function scoreSorter(headlines, labelsA, labelsB, sort) {
  const a = new Map(labelsA.map((row) => [row.id, row]));
  const b = new Map(labelsB.map((row) => [row.id, row]));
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
    const rowA = a.get(item.id);
    const rowB = b.get(item.id);
    if (!rowA || !rowB) continue;
    if (rowA.keep !== rowB.keep) {
      counts.keepDisagreed++;
      details.disagreed.push({
        id: item.id,
        title: item.title,
        on: 'keep',
        a: rowA,
        b: rowB,
      });
      continue;
    }
    if (!rowA.keep) continue;
    counts.bothKeep++;
    const want = unique(rowA.countries);
    const wantB = unique(rowB.countries);
    if (!sameSet(want, wantB)) {
      counts.countriesDisagreed++;
      details.disagreed.push({
        id: item.id,
        title: item.title,
        on: 'countries',
        a: want,
        b: wantB,
      });
      continue;
    }
    counts.scored++;
    const got = unique(
      first.cells
        .filter((cell) => cell.role === 'main')
        .map((cell) => cell.iso3),
    );
    const right = got.filter((code) => want.includes(code));
    counts.sorterLandings += got.length;
    counts.sorterLandingsRight += right.length;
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
    details.scored.push({
      id: item.id,
      title: item.title,
      labellers: want,
      sorter: got,
      exact,
    });
  }
  const share = (part, whole) =>
    whole ? Math.round((part / whole) * 1000) / 10 : null;
  const marks = {
    A: share(counts.sorterLandingsRight, counts.sorterLandings),
    B: share(counts.labelLandingsFound, counts.labelLandings),
    C: share(counts.exact, counts.scored),
    D: share(counts.labelledNoneLeft, counts.labelledNone),
    E: share(counts.severalAllFound, counts.several),
    F: share(counts.stable, counts.sortedTwice),
  };
  const passed = Object.fromEntries(
    Object.entries(marks).map(([mark, value]) => [
      mark,
      value === null ? null : value >= PASS_MARKS[mark],
    ]),
  );
  return { counts, marks, passed, details };
}

function argument(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? null : process.argv[index + 1];
}

async function main() {
  const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  const headlinesFile = argument('headlines');
  const fileA = argument('labels-a');
  const fileB = argument('labels-b');
  if (!headlinesFile || !fileA || !fileB) {
    console.error(
      'usage: node scripts/score-country-sorter.mjs --headlines <file> --labels-a <file> --labels-b <file> [--people <file>] [--details <file>] [--no-home-desks]',
    );
    process.exit(2);
  }
  const raw = readJson(headlinesFile);
  const headlines = Array.isArray(raw) ? raw : Object.values(raw.items || {});
  const peopleFile = argument('people');
  const people = peopleFile ? readJson(peopleFile) : [];
  // --no-home-desks scores the sorter with its outlet rule switched off, so
  // both numbers can be reported side by side.
  const homeDesks = !process.argv.includes('--no-home-desks');
  const { sorter } = await loadGridSorter({ people, homeDesks });
  const result = scoreSorter(
    headlines,
    readJson(fileA),
    readJson(fileB),
    (item) => sorter.sort({ ...item, sourceId: item.sourceId || item.outlet }),
  );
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
  const line = (mark, text, part, whole) =>
    console.log(
      `${mark}  ${marks[mark] === null ? 'no cases' : `${marks[mark]}%`.padEnd(8)} pass ${PASS_MARKS[mark]}%  ${passed[mark] === null ? '-' : passed[mark] ? 'PASSED' : 'MISSED'}  ${text} (${part} of ${whole})`,
    );
  line(
    'A',
    "sorter's landings the labellers also made",
    counts.sorterLandingsRight,
    counts.sorterLandings,
  );
  line(
    'B',
    "labellers' landings the sorter found",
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
    'no-country headlines the sorter also left',
    counts.labelledNoneLeft,
    counts.labelledNone,
  );
  line(
    'E',
    'several-country headlines found in full',
    counts.severalAllFound,
    counts.several,
  );
  line('F', 'same answer when sorted twice', counts.stable, counts.sortedTwice);
  const detailsFile = argument('details');
  if (detailsFile) {
    fs.writeFileSync(detailsFile, JSON.stringify(result, null, 2));
    console.log(
      `Details written to ${detailsFile} (holds headline text: keep it out of the repository).`,
    );
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
