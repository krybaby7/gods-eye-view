import { pairKey } from './cells.js';

/**
 * Where a sorted headline lands. A headline lands on each country it names
 * in its own words, on the pair when it names two, three or four, and on any
 * group it names. Which standing ties a pair holds is looked up when the
 * grid is read, never stored: the ties are the slow clock and may change
 * under old news without the news being rewritten.
 */

/** With more countries than this, a headline is a list, not a meeting of pairs. */
export const MAX_PAIR_CELLS = 4;

/**
 * @param {ReturnType<ReturnType<import('./sorter.js').createSorter>['sort']>} sorted
 * @param {{maxPairCells?: number}} [options]
 */
export function landHeadline(sorted, { maxPairCells = MAX_PAIR_CELLS } = {}) {
  const cells = (sorted?.cells || []).map(({ iso3, role, via }) => ({
    iso3,
    role,
    via,
  }));
  const main = cells
    .filter((cell) => cell.role === 'main')
    .map((cell) => cell.iso3)
    .sort();
  const pairs = [];
  if (main.length >= 2 && main.length <= maxPairCells)
    for (let i = 0; i < main.length; i++)
      for (let j = i + 1; j < main.length; j++)
        pairs.push(pairKey(main[i], main[j]));
  const landing = {
    v: sorted?.v ?? null,
    cells,
    pairs,
    groups: [...(sorted?.groups || [])],
    places: [...(sorted?.places || [])],
    scope: sorted?.scope || 'none',
  };
  if (main.length > maxPairCells) landing.manyCountries = true;
  if (sorted?.unplaced?.length) landing.unplaced = [...sorted.unplaced];
  return landing;
}

/** Whether a landing reached any cell or group at all. */
export function isPlaced(landing) {
  return Boolean(landing?.cells?.length || landing?.groups?.length);
}
