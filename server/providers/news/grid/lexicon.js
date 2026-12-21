import { normalizePlaceName } from '../geocode.js';

/**
 * The sorter's dictionary: every spelling that points a headline at a cell, a
 * group or a shared place. Built once from the place list, the board's cells
 * and the hand-written word lists in public/news/grid/lexicon.json. Pure.
 *
 * An entry says what a spelling is, never whether a headline is true.
 */

const LATIN_TEXT = /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}\p{M}\p{S}]+$/u;
const HAN_TEXT = /^[\p{Script=Han}]+$/u;
const ACRONYM = /^(?:[A-Z]\.?){2,6}\+?$|^[A-Z]\d{1,2}$|^[A-Z]-\d{1,2}$/;
/** English nouns and adjectives that take no plural in -s. */
const NO_PLURAL = /(?:s|sh|ch|ese|x|z|men|man|woman|women)$/i;

/** How strongly a kind holds its spelling when two kinds claim it. */
const RANK = Object.freeze({
  blocker: 9,
  georgia: 8,
  country: 7,
  group: 6,
  shared: 5,
  water: 5,
  region: 4,
  seat: 4,
  adjective: 3,
  person: 2,
  city: 1,
});

const forms = (value) =>
  String(value || '')
    .split('|')
    .map((form) => form.trim())
    .filter(Boolean);

/**
 * @param {{
 *   cells: ReturnType<import('./cells.js').buildCells>,
 *   gazetteer?: Array<object>,
 *   words?: object,
 *   outlets?: Array<{name?: string}>,
 *   people?: Array<{name: string, country: string}>,
 * }} input
 */
export function buildLexicon({
  cells,
  gazetteer = [],
  words = {},
  outlets = [],
  people = [],
}) {
  /** @type {Map<string, object>} */
  const entries = new Map();
  /** Han spellings are matched as substrings: Chinese has no word spaces. */
  const han = [];
  let maxTokens = 1;

  function add(spelling, entry) {
    if (typeof spelling !== 'string') return;
    const key = normalizePlaceName(spelling);
    if (!key) return;
    const latin = LATIN_TEXT.test(spelling);
    const full = {
      ...entry,
      spelling,
      latin,
      acronym: latin && ACRONYM.test(spelling.trim()),
    };
    if (!latin && HAN_TEXT.test(spelling.trim())) {
      if (spelling.trim().length >= 2)
        han.push({ text: spelling.trim(), ...full });
      return;
    }
    const existing = entries.get(key);
    if (existing && RANK[existing.kind] >= RANK[full.kind]) {
      // "NATO" and "Nato" are one key: once a plain spelling is listed, the
      // upper-case rule for acronyms no longer applies to it.
      if (existing.kind === full.kind && !full.acronym)
        existing.acronym = false;
      return;
    }
    entries.set(key, full);
    maxTokens = Math.max(maxTokens, key.split(' ').length);
  }

  // Cells by the board's own names.
  for (const cell of cells.list)
    add(cell.name, { kind: 'country', iso3: cell.iso3 });

  // The place list: countries, cities, regions, waters, in every script.
  for (const row of gazetteer) {
    if (!row || typeof row.name !== 'string') continue;
    const codes = cells.codesOfPlaceCountry(row.country);
    const spellings = [
      row.name,
      ...(Array.isArray(row.aliases) ? row.aliases : []),
    ];
    let entry;
    if (row.precision === 'country') {
      if (codes.length !== 1) continue;
      entry = { kind: 'country', iso3: codes[0] };
    } else if (row.precision === 'water') {
      entry = { kind: 'water', place: row.name, codes: [] };
    } else if (codes.length === 1) {
      entry = {
        kind: row.precision === 'region' ? 'region' : 'city',
        iso3: codes[0],
        place: row.name,
      };
    } else {
      entry = { kind: 'shared', place: row.name, codes };
    }
    for (const spelling of spellings) add(spelling, entry);
  }
  // A bare "Georgia" is the country or the US state. The place list leaves
  // it out on purpose; the sorter decides from the rest of the headline.
  if (cells.byCode.has('GEO') && cells.byCode.has('USA'))
    add('Georgia', { kind: 'georgia' });

  const known = (iso3) => cells.byCode.has(iso3);
  for (const [iso3, value] of Object.entries(words.names || {}))
    if (known(iso3))
      for (const form of forms(value)) add(form, { kind: 'country', iso3 });
  for (const [iso3, value] of Object.entries(words.regions || {}))
    if (known(iso3))
      for (const form of forms(value))
        add(form, { kind: 'region', iso3, place: form });
  for (const [iso3, value] of Object.entries(words.seats || {}))
    if (known(iso3))
      for (const form of forms(value))
        add(form, { kind: 'seat', iso3, place: form });
  for (const [iso3, value] of Object.entries(words.adjectives || {}))
    if (known(iso3))
      for (const form of forms(value)) {
        add(form, { kind: 'adjective', iso3 });
        if (!NO_PLURAL.test(form)) add(`${form}s`, { kind: 'adjective', iso3 });
      }
  for (const [group, value] of Object.entries(words.groups || {}))
    for (const form of forms(value)) add(form, { kind: 'group', group });
  for (const form of forms(words.blockers)) add(form, { kind: 'blocker' });
  for (const outlet of outlets)
    if (outlet?.name) add(outlet.name, { kind: 'blocker' });
  for (const name of NAMES_NOT_PLACES) add(name, { kind: 'blocker' });

  // People who hold a national office, when the board's list is at hand: the
  // full name, and the family name too unless it is a common one or two
  // people on the list share it. A head of state or government is known by a
  // shorter family name than a minister is.
  const family = new Map();
  for (const person of people) {
    if (!person?.name || !known(person.country)) continue;
    add(person.name, {
      kind: 'person',
      iso3: person.country,
      place: person.name,
    });
    const parts = person.name.trim().split(/\s+/);
    if (parts.length < 2) continue;
    // "el-Sisi" is written "Sisi" in a headline.
    const last = parts.at(-1).replace(/^(?:al|el|ul|bin|ben)-/i, '');
    const key = normalizePlaceName(last);
    const shortest = !person.role || HEAD_ROLES.has(person.role) ? 4 : 5;
    if (last.length < shortest || COMMON_FAMILY_NAMES.has(key)) continue;
    family.set(key, family.has(key) ? null : { last, person });
  }
  for (const [key, value] of family)
    if (value && !entries.has(key))
      add(value.last, {
        kind: 'person',
        iso3: value.person.country,
        place: value.person.name,
      });

  const keyed = (value) =>
    new Set(forms(value).map((form) => normalizePlaceName(form)));
  const georgia = Object.fromEntries(
    Object.entries(words.georgia || {}).map(([iso3, value]) => [
      iso3,
      forms(value),
    ]),
  );

  const homeDesks = new Map(
    Object.entries(words.homeDesks || {}).filter(([, iso3]) => known(iso3)),
  );

  return {
    entries,
    han,
    maxTokens: Math.min(maxTokens, 9),
    confirm: keyed(words.confirm),
    personLike: keyed(words.personLike),
    georgia,
    homeDesks,
  };
}

const HEAD_ROLES = new Set(['head-of-state', 'head-of-government']);

/**
 * Family names too common to stand for one office holder: a headline that
 * says "Singh" or "Sanchez" is rarely about the minister or the president.
 */
const COMMON_FAMILY_NAMES = new Set(
  (
    'singh|khan|ali|ahmed|ahmad|ibrahim|hassan|hussein|hussain|mohammed|mohamed|muhammad|abdullah|salman|sharif|' +
    'martin|smith|jones|brown|johnson|williams|miller|davis|wilson|anderson|taylor|thomas|moore|white|clark|lewis|' +
    'king|scott|green|baker|adams|nelson|hill|campbell|mitchell|roberts|carter|phillips|evans|turner|parker|collins|' +
    'edwards|stewart|morris|murphy|cook|rogers|morgan|cooper|peterson|peters|reed|bailey|bell|kelly|howard|ward|wood|' +
    'watson|brooks|bennett|gray|james|hughes|price|long|foster|ross|powell|russell|perry|butler|barnes|fisher|' +
    'coleman|simmons|jordan|reynolds|hamilton|graham|garcia|rodriguez|martinez|hernandez|lopez|gonzalez|perez|' +
    'sanchez|ramirez|torres|flores|rivera|gomez|diaz|reyes|cruz|silva|santos|fernandez|costa|pereira|kumar|sharma|' +
    'patel|gupta|yadav|reddy|wong|chen|wang|zhang|yang|huang|nguyen|tran|anand|young|allen|wright|walker|hall|' +
    'robinson|lee|park|choi|michel|simon|david|george|paul|john|rose|grant|ford|west|stone|rice|rama|holness|browne'
  ).split('|'),
);

/**
 * Outlets and companies whose own name holds a country or city word. Inside
 * a headline the name is the teller or a brand, not the subject. The app's
 * own outlets are added from its source list; these are others that appear
 * in headlines and page titles.
 */
export const NAMES_NOT_PLACES = Object.freeze([
  'South China Morning Post',
  'Times of India',
  'Hindustan Times',
  'India Today',
  'Indian Express',
  'The Hindu',
  'Russia Today',
  'Jerusalem Post',
  'Times of Israel',
  'Israel Hayom',
  'Israel National News',
  'Iran International',
  'Tehran Times',
  'Kyiv Independent',
  'Kyiv Post',
  'Moscow Times',
  'Korea Herald',
  'Korea Times',
  'Korea JoongAng Daily',
  'Japan Times',
  'Japan Today',
  'China Daily',
  'Straits Times',
  'Bangkok Post',
  'Jakarta Post',
  'Jakarta Globe',
  'Manila Times',
  'Manila Bulletin',
  'Philippine Daily Inquirer',
  'Philippine Star',
  'Sydney Morning Herald',
  'New Zealand Herald',
  'Irish Times',
  'Irish Independent',
  'Irish Examiner',
  'Washington Post',
  'Washington Times',
  'Washington Examiner',
  'New York Times',
  'New York Post',
  'Los Angeles Times',
  'Chicago Tribune',
  'Boston Globe',
  'Miami Herald',
  'Houston Chronicle',
  'Arab News',
  'Saudi Gazette',
  'Gulf News',
  'Jordan Times',
  'Egypt Independent',
  'Egypt Today',
  'Libya Observer',
  'Libya Herald',
  'Sudan Tribune',
  'Nigerian Tribune',
  'Ghana News Agency',
  'Kenya News Agency',
  'Times of Malta',
  'Malta Today',
  'Cyprus Mail',
  'Greek Reporter',
  'France 24',
  'Voice of America',
  'Radio Free Europe',
  'Radio Free Asia',
  'Pakistan Today',
  'Pakistan Observer',
  'Nepali Times',
  'Kathmandu Post',
  'Vietnam News',
  'Taipei Times',
  'Taiwan News',
  'Focus Taiwan',
  'Hong Kong Free Press',
  'Mexico News Daily',
  'Buenos Aires Times',
  'Buenos Aires Herald',
  'Colombia Reports',
  'Havana Times',
  'Jamaica Observer',
  'Jamaica Gleaner',
  'Trinidad Express',
  'Trinidad Guardian',
  'Barbados Today',
  'Toronto Star',
  'Toronto Sun',
  'Vancouver Sun',
  'Montreal Gazette',
  'Ottawa Citizen',
  'Calgary Herald',
  'Australian Financial Review',
  'The Australian',
  'The West Australian',
  'Canberra Times',
  'Fiji Times',
  'Fiji Sun',
  'Samoa Observer',
  'Radio New Zealand',
  'Radio Poland',
  'Romania Insider',
  'Hungary Today',
  'Budapest Times',
  'Radio Prague',
  'Slovak Spectator',
  'Baltic Times',
  'Helsinki Times',
  'Brussels Times',
  'Dutch News',
  'Luxembourg Times',
  'Portugal News',
  'Portugal Resident',
  'Turkish Minute',
  'Georgia Today',
  'Civil Georgia',
  'Astana Times',
  'Times of Central Asia',
  'Kabul Times',
  'Afghanistan International',
  'Iraqi News',
  'Kurdistan 24',
  'Syria Direct',
  'Syrian Observer',
  'Oman Observer',
  'Times of Oman',
  'Qatar Tribune',
  'Kuwait Times',
  'Morocco World News',
  'Zambia Daily Mail',
  'Zimbabwe Independent',
  'The Namibian',
  'Lesotho Times',
  'Times of Swaziland',
  'Liberian Observer',
  'Sierra Leone Telegraph',
  'Cameroon Tribune',
  'Bank of America',
  'American Airlines',
  'American Express',
  'British Airways',
  'Air France',
  'Air India',
  'Air Canada',
  'Air China',
  'Singapore Airlines',
  'Turkish Airlines',
  'Qatar Airways',
  'Emirates airline',
  'Royal Dutch Shell',
  'British Petroleum',
  'British American Tobacco',
  'Deutsche Bank',
  'Bank of China',
  'China Evergrande',
]);
