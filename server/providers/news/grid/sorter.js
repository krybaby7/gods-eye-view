import { normalizePlaceName } from '../geocode.js';

/**
 * The country sorter: which cells a headline is about. Code only, no model
 * and no request. It reads the headline and, as a weaker sign, the short text
 * under it.
 *
 * A country is **main** when the headline itself names it, its adjective, a
 * seat of its government, or a place inside it. A headline that names nothing
 * and comes from one country's home desk is placed on that country, and says
 * so (`via: 'outlet'`). A country is **mentioned** when only the short text
 * names it. A sorting says where a headline belongs, never
 * whether it is true.
 *
 * What code cannot see is whether a named country is a main party or a
 * passing mention. The cases it can see are removed: an outlet's own name, a
 * brand, "London-based". The rest is what the sorter test measures.
 */

export const SORTER_VERSION = 2;

const TOKEN = /[\p{L}\p{M}\p{N}]+(?:['’ʼ][\p{L}\p{M}]+)*/gu;
const POSSESSIVE = /['’ʼ]s$/i;
const SEGMENT_BREAK = /\s+(?:\||-|–|—|::|»|·)\s+/;
/** Words that mark a short trailing or leading segment as a publisher. */
const PUBLISHER =
  /\b(?:news|times|post|herald|daily|tribune|gazette|journal|observer|guardian|standard|express|mail|telegraph|chronicle|star|sun|press|radio|tv|online|today|independent|review|monitor|voice|agency|network|magazine|weekly|dispatch|courier|sentinel|examiner|inquirer|bulletin|ledger|globe|mirror|insider|reuters|bloomberg|politico|newsweek|forbes|xinhua|wire|media|broadcasting|nation|citizen|punch|vanguard|report|reporter|live|blog|digest|economist|diplomat|conversation|yahoo|msn|channel|fm|bbc|cnn|npr|pbs|afp|ap|upi|abc|cbs|nbc|cbc|rte|dw|rfi|aljazeera|jazeera)\b|\.(?:com|org|net|co|uk|ng|za|in|au|ca|ie|nz)\b/i;
const CALL_SIGN = /^[KW][A-Z]{2,3}(?:-(?:TV|FM|AM))?$/;
/** "London-based", "Liberian-flagged": the country is a label, not a party. */
const LABEL_SUFFIX =
  /^-(?:based|born|flagged|style|styled|registered|listed|headquartered|language|speaking|educated|trained|inspired)\b/i;
/**
 * "Lebanon man jailed", "Angola woman charged": local news from a town that
 * shares a country's name. The country is counted only if the headline points
 * to it another way.
 */
const LOCAL_PERSON = /^ (?:man|woman|teen|teenager|native|resident|couple)\b/;
const SMALL_WORDS = new Set(['the', 'of', 'de', 'la', 'el', 'al', 'and', 'du']);

/**
 * Drop a publisher's name from the ends of a page title, as in
 * "Talks resume in Doha - BBC News". Only short segments that look like a
 * publisher, or are a known outlet, are dropped.
 * @param {string} title
 * @param {Set<string>} [outletKeys] Normalised names of known outlets.
 */
export function stripOutlet(title, outletKeys = new Set()) {
  const text = String(title || '').trim();
  const breaks = [...text.matchAll(new RegExp(SEGMENT_BREAK, 'g'))];
  if (!breaks.length) return text;
  const isOutlet = (segment) => {
    const words = segment.trim().split(/\s+/);
    if (!segment.trim() || words.length > 6) return false;
    if (outletKeys.has(normalizePlaceName(segment))) return true;
    return PUBLISHER.test(segment) || CALL_SIGN.test(segment.trim());
  };
  let start = 0;
  let end = text.length;
  let kept = breaks;
  while (kept.length) {
    const last = kept[kept.length - 1];
    const tail = text.slice(last.index + last[0].length, end);
    if (!isOutlet(tail)) break;
    end = last.index;
    kept = kept.slice(0, -1);
  }
  if (kept.length) {
    const first = kept[0];
    const head = text.slice(start, first.index);
    if (isOutlet(head)) start = first.index + first[0].length;
  }
  return text.slice(start, end).trim();
}

function tokenize(text) {
  const tokens = [];
  for (const match of text.matchAll(TOKEN)) {
    const word = match[0];
    const possessive = POSSESSIVE.test(word);
    const base = possessive ? word.slice(0, -2) : word;
    tokens.push({
      word,
      raw: normalizePlaceName(word),
      base: normalizePlaceName(base),
      possessive,
      start: match.index,
      end: match.index + word.length,
      cap: /^\p{Lu}/u.test(word),
      upper: /\p{L}/u.test(base) && base === base.toUpperCase(),
    });
  }
  return tokens;
}

/** Most longer words capitalised: every word looks like a name. */
function isTitleCase(tokens) {
  const long = tokens.filter((t) => t.raw.length >= 4 && /\p{L}/u.test(t.word));
  if (long.length < 4) return false;
  return long.filter((t) => t.cap).length / long.length >= 0.8;
}

function isAllCaps(tokens) {
  const letters = tokens.filter((t) => /\p{L}/u.test(t.word));
  return letters.length >= 3 && letters.every((t) => t.upper);
}

/**
 * Every dictionary spelling found in one text, longest first, left to right.
 * @returns {Array<{entry: object, from: number, to: number, tokens: object[], text: string}>}
 */
function findMatches(text, lexicon, flags) {
  const tokens = tokenize(text);
  flags.titleCase = isTitleCase(tokens);
  flags.allCaps = isAllCaps(tokens);
  const matches = [];
  for (let index = 0; index < tokens.length;) {
    let found = null;
    const longest = Math.min(lexicon.maxTokens, tokens.length - index);
    for (let length = longest; length >= 1 && !found; length--) {
      const span = tokens.slice(index, index + length);
      // Tokens of one spelling sit close together: a space, a hyphen, a dot.
      let tight = true;
      for (let k = 1; k < span.length && tight; k++)
        tight = /^[\s.\-–'’]{1,3}$/u.test(
          text.slice(span[k - 1].end, span[k].start),
        );
      if (!tight) continue;
      const head = span.slice(0, -1).map((t) => t.raw);
      const last = span[span.length - 1];
      for (const tail of last.possessive ? [last.base, last.raw] : [last.raw]) {
        const entry = lexicon.entries.get([...head, tail].join(' '));
        if (entry && caseFits(entry, span, flags)) {
          found = { entry, from: index, to: index + length, tokens: span };
          break;
        }
      }
    }
    if (found) {
      found.text = text.slice(found.tokens[0].start, found.tokens.at(-1).end);
      found.after = text.slice(found.tokens.at(-1).end);
      matches.push(found);
      index = found.to;
    } else index++;
  }
  for (const item of lexicon.han)
    if (text.includes(item.text))
      matches.push({
        entry: item,
        from: -1,
        to: -1,
        tokens: [],
        text: item.text,
        after: '',
      });
  return { matches, tokens };
}

/** A Latin spelling must look like a name: capitalised, or upper case for an acronym. */
function caseFits(entry, span, flags) {
  if (!entry.latin) return true;
  if (flags.allCaps) return true;
  if (entry.acronym)
    return span.every((t) => t.upper || !/\p{L}/u.test(t.word));
  const lead = span.find((t) => !SMALL_WORDS.has(t.raw)) || span[0];
  return lead.cap;
}

function cueFound(text, cues) {
  return cues.some((cue) =>
    new RegExp(
      `(?<![\\p{L}\\p{N}])${cue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
      'u',
    ).test(text),
  );
}

/**
 * @param {ReturnType<import('./lexicon.js').buildLexicon>} lexicon
 * @param {{outletKeys?: Set<string>, homeDesks?: boolean}} [options]
 *   `homeDesks: false` switches off placing a headline by its outlet's home
 *   desk; words in the headline are then the only way onto a cell.
 */
export function createSorter(
  lexicon,
  { outletKeys = new Set(), homeDesks = true } = {},
) {
  /**
   * The findings of one text.
   * @returns {{cells: Map<string, {via: string, hit: string}>, groups: Set<string>, places: Set<string>, unplaced: string[]}}
   */
  function read(text) {
    const flags = {};
    const { matches, tokens } = findMatches(text, lexicon, flags);
    const used = new Set();
    for (const match of matches)
      for (let i = match.from; i < match.to; i++) used.add(i);
    const cells = new Map();
    const groups = new Set();
    const places = new Set();
    const unplaced = [];
    const pending = [];

    const land = (iso3, via, hit) => {
      if (!cells.has(iso3)) cells.set(iso3, { via, hit });
    };
    const matchEndingAt = new Map();
    for (const match of matches)
      if (match.to > 0) matchEndingAt.set(match.to - 1, match);

    for (const match of matches) {
      const { entry } = match;
      if (entry.kind === 'blocker') continue;
      if (LABEL_SUFFIX.test(match.after)) continue;
      // "US$360k": a currency, not a country.
      if (/^\.?\$/.test(match.after)) continue;
      const before = tokens[match.from - 1];
      const directlyBefore =
        before && text.slice(before.end, match.tokens[0]?.start) === ' '
          ? before.raw
          : '';
      // "Lake Ontario": the lake, not the province it is named after.
      if (directlyBefore === 'lake' && before.cap) continue;
      // "like Venezuela's Maduro": a comparison, not a party to the news.
      if (directlyBefore === 'like' || directlyBefore === 'unlike') continue;
      if (entry.kind === 'group') {
        groups.add(entry.group);
        continue;
      }
      if (entry.kind === 'water') {
        places.add(entry.place);
        continue;
      }
      if (entry.kind === 'shared') {
        places.add(entry.place);
        for (const iso3 of entry.codes) land(iso3, 'shared', match.text);
        continue;
      }
      if (entry.kind === 'georgia') {
        const isCountry = cueFound(text, lexicon.georgia.GEO || []);
        const isState = cueFound(text, lexicon.georgia.USA || []);
        if (isCountry && !isState) land('GEO', 'name', match.text);
        else if (isState && !isCountry) land('USA', 'place', match.text);
        else pending.push({ match, georgia: true });
        continue;
      }
      const key = normalizePlaceName(entry.spelling);
      const single = match.tokens.length === 1;
      // A given name or surname: "Jordan Peterson", "Michael Jordan".
      if (
        single &&
        lexicon.personLike.has(key) &&
        !flags.titleCase &&
        !match.tokens[0].possessive &&
        besideUnknownName(match, tokens, used, text)
      )
        continue;
      // "Burhan Gafoor", "Ivanka Trump": another person with the same name.
      if (
        entry.kind === 'person' &&
        single &&
        !flags.titleCase &&
        isAnotherPerson(match, tokens, used, text)
      )
        continue;
      if (lexicon.confirm.has(key)) {
        pending.push({ match });
        continue;
      }
      if (entry.kind === 'country' && LOCAL_PERSON.test(match.after)) {
        pending.push({ match });
        continue;
      }
      // "Chile's San Francisco estuary": the owner named just before a town
      // says which country the town is in.
      if (entry.kind === 'city' || entry.kind === 'region') {
        const owner = matchEndingAt.get(match.from - 1);
        if (
          owner?.tokens.at(-1)?.possessive &&
          owner.entry.iso3 &&
          owner.entry.iso3 !== entry.iso3 &&
          text.slice(owner.tokens.at(-1).end, match.tokens[0].start) === ' '
        )
          continue;
      }
      const via =
        entry.kind === 'country'
          ? 'name'
          : entry.kind === 'adjective'
            ? 'adjective'
            : entry.kind === 'seat'
              ? 'seat'
              : entry.kind === 'person'
                ? 'person'
                : 'place';
      land(entry.iso3, via, match.text);
      if (entry.place && entry.kind !== 'seat' && entry.kind !== 'person')
        places.add(entry.place);
    }

    // A name that is also an ordinary word counts only when the headline
    // points to the same country another way.
    for (const { match, georgia } of pending) {
      if (georgia) {
        if (cells.has('GEO') && !cells.has('USA')) continue;
        if (cells.has('USA') && !cells.has('GEO')) continue;
        unplaced.push('Georgia: country or US state not clear');
        continue;
      }
      if (cells.has(match.entry.iso3) && match.entry.place)
        places.add(match.entry.place);
    }
    return { cells, groups, places, unplaced };
  }

  /**
   * Sort one headline.
   * @param {{title?: string, snippet?: string, sourceId?: string}} item
   * @returns {{v: number, cells: Array<{iso3: string, role: 'main'|'mentioned', via: string, hit: string}>, groups: string[], places: string[], scope: 'none'|'inside'|'between', unplaced?: string[]}}
   */
  function sort(item) {
    const title = stripOutlet(item?.title, outletKeys);
    const main = read(title);
    // A home desk's headline that names nothing is home news. The same desk
    // settles a bare Georgia when the desk is American or Georgian.
    const home = homeDesks ? lexicon.homeDesks?.get(item?.sourceId) : undefined;
    if (home && title && !main.cells.size) {
      const georgiaOnly = main.unplaced.length > 0;
      if (georgiaOnly && (home === 'USA' || home === 'GEO')) {
        main.cells.set(home, {
          via: home === 'USA' ? 'place' : 'name',
          hit: 'Georgia',
        });
        main.unplaced.length = 0;
      } else if (!georgiaOnly && !main.groups.size && !main.places.size) {
        main.cells.set(home, { via: 'outlet', hit: String(item.sourceId) });
      }
    }
    const cells = [...main.cells].map(([iso3, found]) => ({
      iso3,
      role: 'main',
      ...found,
    }));
    const groups = new Set(main.groups);
    const places = new Set(main.places);
    const snippet = String(item?.snippet || '').trim();
    if (snippet) {
      const more = read(snippet);
      for (const [iso3, found] of more.cells)
        if (!main.cells.has(iso3))
          cells.push({ iso3, role: 'mentioned', ...found });
      for (const group of more.groups) groups.add(group);
    }
    const mainCount = main.cells.size;
    const result = {
      v: SORTER_VERSION,
      cells,
      groups: [...groups],
      places: [...places],
      scope: mainCount === 0 ? 'none' : mainCount === 1 ? 'inside' : 'between',
    };
    if (main.unplaced.length) result.unplaced = main.unplaced;
    return result;
  }

  return { sort, version: SORTER_VERSION };
}

const TITLE_BEFORE_NAME =
  /^(?:president|prime|pm|premier|chancellor|minister|secretary|king|queen|prince|princess|sheikh|emir|sultan|pope|ayatollah|gen|general|sen|senator|gov|governor|vice|fm|eam|mr|mrs|ms|dr|chairman|leader|pres|ex|former)$/i;

/**
 * Whether a family name on the people list is here someone else's name: a
 * surname follows it, or a first name that is not a title comes before it.
 */
function isAnotherPerson(match, tokens, used, text) {
  const here = match.from;
  const unknownName = (other) =>
    other &&
    other.cap &&
    !used.has(tokens.indexOf(other)) &&
    /\p{L}/u.test(other.word);
  const next = tokens[here + 1];
  if (
    !match.tokens[0].possessive &&
    unknownName(next) &&
    text.slice(tokens[here].end, next.start) === ' '
  )
    return true;
  const prev = tokens[here - 1];
  return Boolean(
    here - 1 > 0 &&
    unknownName(prev) &&
    !TITLE_BEFORE_NAME.test(prev.word) &&
    text.slice(prev.end, tokens[here].start) === ' ',
  );
}

/**
 * Whether a one-word match sits directly beside a capitalised word the
 * dictionary does not know, as a first name or a surname would.
 */
function besideUnknownName(match, tokens, used, text) {
  const here = match.from;
  const beside = (other, gapFrom, gapTo) =>
    other &&
    other.cap &&
    !used.has(tokens.indexOf(other)) &&
    /\p{L}/u.test(other.word) &&
    text.slice(gapFrom, gapTo) === ' ';
  const next = tokens[here + 1];
  const prev = tokens[here - 1];
  if (next && beside(next, tokens[here].end, next.start)) return true;
  // The first word of a headline is capitalised whatever it is.
  if (prev && here - 1 > 0 && beside(prev, prev.end, tokens[here].start))
    return true;
  return false;
}
