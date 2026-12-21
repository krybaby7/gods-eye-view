import { normalizePlaceName } from '../geocode.js';

/**
 * The grid's cells. A cell is one of the World Board's country records, keyed
 * by its three-letter code: a state, a territory or a disputed area. The
 * place list names countries in words, so this module also holds the one key
 * between the two lists. Pure: no I/O.
 */

/**
 * Place-list country names that do not equal the board's name for the record.
 * Checked against the two lists on 2026-12-21; a test fails if a place-list
 * country stops resolving.
 */
export const PLACE_COUNTRY_CODES = Object.freeze({
  Bahamas: 'BHS',
  "Côte d'Ivoire": 'CIV',
  'Falkland Islands / Malvinas': 'FLK',
  'Hong Kong': 'HKG',
  Macao: 'MAC',
  Micronesia: 'FSM',
  Serbia: 'SRB',
  Tanzania: 'TZA',
  'Timor-Leste': 'TLS',
  'United States': 'USA',
});

/** Place-list `country` values that are not a country at all. */
const NO_COUNTRY = new Set(['regional waters', 'disputed']);

/**
 * @param {Array<{iso3: string, name: string, kind: string}>} countries The board registry's records.
 * @returns {{
 *   list: Array<{iso3: string, name: string, kind: string}>,
 *   byCode: Map<string, {iso3: string, name: string, kind: string}>,
 *   codeOfName: (name: unknown) => ?string,
 *   codesOfPlaceCountry: (value: unknown) => string[],
 * }}
 */
export function buildCells(countries) {
  const list = (countries || [])
    .filter(
      (c) => c && typeof c.iso3 === 'string' && typeof c.name === 'string',
    )
    .map(({ iso3, name, kind }) => ({ iso3, name, kind: kind || 'state' }));
  const byCode = new Map(list.map((cell) => [cell.iso3, cell]));
  const byName = new Map();
  for (const cell of list) {
    const key = normalizePlaceName(cell.name);
    if (key && !byName.has(key)) byName.set(key, cell.iso3);
  }
  for (const [name, iso3] of Object.entries(PLACE_COUNTRY_CODES))
    if (byCode.has(iso3)) byName.set(normalizePlaceName(name), iso3);

  function codeOfName(name) {
    return byName.get(normalizePlaceName(name)) ?? null;
  }

  /**
   * The cells a place-list row belongs to. One country gives one code. A
   * shared place ("India and Pakistan") gives each country it names. Waters
   * and places marked disputed give none: the grid never decides whose they
   * are.
   */
  function codesOfPlaceCountry(value) {
    if (typeof value !== 'string' || !value.trim()) return [];
    const single = codeOfName(value);
    if (single) return [single];
    if (NO_COUNTRY.has(normalizePlaceName(value))) return [];
    const codes = value
      .split(/,| and /)
      .map((part) => codeOfName(part.trim()))
      .filter(Boolean);
    return [...new Set(codes)];
  }

  return { list, byCode, codeOfName, codesOfPlaceCountry };
}

/** The key of a pair of cells: the two codes in alphabetical order. */
export function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
