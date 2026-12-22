import { pairKey } from './cells.js';
import { MAX_PAIR_CELLS } from './landing.js';

/**
 * What the grid shows for a headline once the model has read it: the code
 * sorter's placement and the model's reading, set side by side. Nothing is
 * stored here. The record keeps the two as they were made, and this joins
 * them each time the grid is read. Pure: no I/O.
 *
 * Every placement of a read headline says who made it:
 *   both   the code sorter and the model both named the country
 *   model  the model alone named it
 *   code   the code sorter alone named it; the model read the headline and
 *          did not
 * A headline the model has not read keeps the code sorter's placement as it
 * is, with no mark.
 */

export const PLACED_BY = Object.freeze(['both', 'model', 'code']);

/** How a country the model alone named is said to have been found. */
export const VIA_MODEL = 'model';

/**
 * @param {{
 *   cells: Array<[string, string, string]>,
 *   pairs?: string[],
 *   scope?: string,
 *   reading?: ?{codes: string[]},
 * }} line A record line: where the code sorter placed a headline, and the
 *   model's reading when there is one.
 * @param {{maxPairCells?: number}} [options]
 * @returns {{
 *   read: boolean,
 *   cells: Array<[string, string, string, string?]>,
 *   pairs: string[],
 *   scope: string,
 * }} `cells` rows are `[iso3, role, via, by]`; `by` is set on the main
 *   placements of a read headline only.
 */
export function placementsOf(line, { maxPairCells = MAX_PAIR_CELLS } = {}) {
  const codeCells = Array.isArray(line?.cells) ? line.cells : [];
  const codes = line?.reading?.codes;
  if (!Array.isArray(codes))
    return {
      read: false,
      cells: codeCells,
      pairs: line?.pairs || [],
      scope: line?.scope || 'none',
    };
  const named = new Set(codes);
  const seen = new Set();
  const cells = [];
  for (const [iso3, role, via] of codeCells) {
    seen.add(iso3);
    if (role === 'main')
      cells.push([iso3, 'main', via, named.has(iso3) ? 'both' : 'code']);
    // Named by the code only in the text under the headline, and by the
    // model from the headline itself: the placement is the model's.
    else if (named.has(iso3)) cells.push([iso3, 'main', VIA_MODEL, 'model']);
    else cells.push([iso3, role, via]);
  }
  for (const iso3 of codes)
    if (!seen.has(iso3)) {
      seen.add(iso3);
      cells.push([iso3, 'main', VIA_MODEL, 'model']);
    }
  const main = cells
    .filter(([, role]) => role === 'main')
    .map(([iso3]) => iso3)
    .sort();
  const pairs = [];
  if (main.length >= 2 && main.length <= maxPairCells)
    for (let i = 0; i < main.length; i++)
      for (let j = i + 1; j < main.length; j++)
        pairs.push(pairKey(main[i], main[j]));
  return {
    read: true,
    cells,
    pairs,
    scope:
      main.length === 0 ? 'none' : main.length === 1 ? 'inside' : 'between',
  };
}

/** The countries a headline is shown as being about, with who placed each. */
export function shownPlacements(line, options) {
  return placementsOf(line, options)
    .cells.filter(([, role]) => role === 'main')
    .map(([iso3, , via, by]) => ({ iso3, via, ...(by && { by }) }));
}
