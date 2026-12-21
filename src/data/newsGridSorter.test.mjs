import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildCells,
  pairKey,
  PLACE_COUNTRY_CODES,
} from '../../server/providers/news/grid/cells.js';
import { buildLexicon } from '../../server/providers/news/grid/lexicon.js';
import {
  createSorter,
  SORTER_VERSION,
  stripOutlet,
} from '../../server/providers/news/grid/sorter.js';
import { normalizePlaceName } from '../../server/providers/news/geocode.js';
import { loadWorldRegistry } from '../../server/providers/world/registry.js';

const json = (relative) =>
  JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'));

const registry = await loadWorldRegistry();
const cells = buildCells(registry.countries);
const gazetteer = json('../../public/news/theaters/world.json').gazetteer;
const words = json('../../public/news/grid/lexicon.json');
const outlets = json('../../public/news/sources.json').sources;
const outletKeys = new Set(outlets.map((o) => normalizePlaceName(o.name)));

const lexicon = buildLexicon({ cells, gazetteer, words, outlets });
const sorter = createSorter(lexicon, { outletKeys });

/** The main cells of a made-up headline, in code order. */
const main = (title, snippet) =>
  sorter
    .sort({ title, snippet })
    .cells.filter((cell) => cell.role === 'main')
    .map((cell) => cell.iso3)
    .sort();

test('every country on the place list is one cell on the board', () => {
  const countries = gazetteer.filter((row) => row.precision === 'country');
  assert.ok(countries.length > 200);
  for (const row of countries) {
    const codes = cells.codesOfPlaceCountry(row.country);
    assert.equal(codes.length, 1, `${row.name} resolves to one cell`);
    assert.ok(cells.byCode.has(codes[0]));
  }
  for (const [name, iso3] of Object.entries(PLACE_COUNTRY_CODES))
    assert.equal(cells.codeOfName(name), iso3);
});

test('a shared place belongs to each country it names and waters to none', () => {
  assert.deepEqual(cells.codesOfPlaceCountry('India and Pakistan').sort(), [
    'IND',
    'PAK',
  ]);
  assert.deepEqual(cells.codesOfPlaceCountry('Regional Waters'), []);
  assert.deepEqual(cells.codesOfPlaceCountry('Disputed'), []);
  assert.deepEqual(cells.codesOfPlaceCountry(''), []);
  assert.deepEqual(cells.codesOfPlaceCountry(null), []);
});

test('a pair of cells has one key whatever the order', () => {
  assert.equal(pairKey('USA', 'CHN'), 'CHN|USA');
  assert.equal(pairKey('CHN', 'USA'), 'CHN|USA');
});

test('the outlet at the end of a page title is dropped', () => {
  assert.equal(
    stripOutlet('Talks resume in Doha - BBC News'),
    'Talks resume in Doha',
  );
  assert.equal(
    stripOutlet('Flood warning for the coast | Jamaica Observer'),
    'Flood warning for the coast',
  );
  assert.equal(
    stripOutlet('Budget passes – a long night in parliament'),
    'Budget passes – a long night in parliament',
  );
  assert.deepEqual(main('Flood warning for the coast | Jamaica Observer'), []);
});

test('a headline lands on the countries it names', () => {
  assert.deepEqual(main('France and Germany agree a border deal'), [
    'DEU',
    'FRA',
  ]);
  assert.deepEqual(main('Kenya starts buying power from Ethiopia'), [
    'ETH',
    'KEN',
  ]);
  assert.deepEqual(main("Brazil's senate votes on the budget"), ['BRA']);
  assert.deepEqual(main('A quiet week on the markets'), []);
});

test('an adjective, a seat of government and a place inside count', () => {
  assert.deepEqual(main('Polish farmers block the motorway'), ['POL']);
  assert.deepEqual(main('The Kremlin rejects the report'), ['RUS']);
  assert.deepEqual(main('Texas declares an emergency after floods'), ['USA']);
  assert.deepEqual(main('Thousands rally in Lagos over fuel prices'), ['NGA']);
  assert.deepEqual(main('Swedes vote on Sunday'), ['SWE']);
});

test('a group of countries is kept as a group and never spread onto members', () => {
  const sorted = sorter.sort({ title: 'NATO and the EU meet on Monday' });
  assert.deepEqual(sorted.cells, []);
  assert.deepEqual(sorted.groups.sort(), ['EU', 'NATO']);
  assert.equal(sorted.scope, 'none');
  assert.deepEqual(sorter.sort({ title: 'Nato chief visits Poland' }).groups, [
    'NATO',
  ]);
});

test('a territory or disputed area with its own cell keeps its own code', () => {
  assert.deepEqual(main('Hong Kong court jails activist'), ['HKG']);
  assert.deepEqual(main('Storm nears Turks and Caicos'), ['TCA']);
  assert.deepEqual(main('Aid trucks enter Gaza'), ['PSE']);
  assert.deepEqual(main("Greenland's premier rejects the offer"), ['GRL']);
  assert.deepEqual(main('Taiwan scrambles jets'), ['TWN']);
});

test('names inside other names land nowhere', () => {
  assert.deepEqual(main('Storm crosses the Indian Ocean'), []);
  assert.deepEqual(main('Bank of America posts record profit'), []);
  assert.deepEqual(main('Report in the Times of India draws criticism'), []);
  assert.deepEqual(main('Jordan Peterson cancels his tour'), []);
  assert.deepEqual(main('Unrest spreads across the Middle East'), []);
});

test('a label is not a party to the news', () => {
  assert.deepEqual(main('London-based fund buys the port operator'), []);
  assert.deepEqual(main('Panama-flagged tanker runs aground'), []);
  assert.deepEqual(main('Fine of US$3m for the refinery'), []);
});

test('goods made in a country do count for it', () => {
  assert.deepEqual(main('Ghana-made cloth to sell across the region'), ['GHA']);
});

test('a word that is also a name needs a second sign', () => {
  assert.deepEqual(main('Farmers Hail New Subsidy Plan In Cabinet Vote'), []);
  assert.deepEqual(main('Lebanon man jailed for fraud'), []);
  assert.deepEqual(main('Lebanon man jailed in Beirut for fraud'), ['LBN']);
});

test('a bare Georgia is placed only when the headline says which', () => {
  assert.deepEqual(main('Georgia protesters gather in Tbilisi'), ['GEO']);
  assert.deepEqual(main('Georgia governor signs the election bill'), ['USA']);
  const unclear = sorter.sort({ title: 'Georgia reports record harvest' });
  assert.deepEqual(unclear.cells, []);
  assert.deepEqual(unclear.unplaced, [
    'Georgia: country or US state not clear',
  ]);
});

test('the owner named before a town says which country the town is in', () => {
  assert.deepEqual(main("Chile's San Francisco estuary is closed"), ['CHL']);
});

test('a shared region lands on each country the place list names for it', () => {
  const shared = gazetteer.find(
    (row) => cells.codesOfPlaceCountry(row.country).length > 1,
  );
  assert.ok(shared, 'the place list has a shared place');
  const sorted = sorter.sort({ title: `Clashes reported in ${shared.name}` });
  assert.deepEqual(
    sorted.cells.map((cell) => cell.iso3).sort(),
    cells.codesOfPlaceCountry(shared.country).sort(),
  );
  assert.ok(sorted.places.includes(shared.name));
  assert.ok(sorted.cells.every((cell) => cell.via === 'shared'));
});

test('the text under a headline only adds mentions', () => {
  const sorted = sorter.sort({
    title: 'Peru declares a state of emergency',
    snippet: 'Neighbouring Bolivia closed two crossings.',
  });
  assert.deepEqual(
    sorted.cells.map(({ iso3, role }) => [iso3, role]),
    [
      ['PER', 'main'],
      ['BOL', 'mentioned'],
    ],
  );
  assert.equal(sorted.scope, 'inside');
});

test('scope says none, inside one country, or between countries', () => {
  assert.equal(sorter.sort({ title: 'A quiet week' }).scope, 'none');
  assert.equal(sorter.sort({ title: 'Peru votes' }).scope, 'inside');
  assert.equal(
    sorter.sort({ title: 'Peru and Chile sign a pact' }).scope,
    'between',
  );
});

test('each landing says what in the headline put it there', () => {
  const sorted = sorter.sort({ title: 'Iranian envoy arrives in Cairo' });
  const byCode = Object.fromEntries(sorted.cells.map((c) => [c.iso3, c]));
  assert.equal(byCode.IRN.via, 'adjective');
  assert.equal(byCode.IRN.hit, 'Iranian');
  assert.equal(byCode.EGY.via, 'place');
  assert.equal(byCode.EGY.hit, 'Cairo');
  assert.equal(sorted.v, SORTER_VERSION);
});

test('the same headline sorts the same way every time', () => {
  const titles = [
    'France and Germany agree a border deal',
    'Georgia reports record harvest',
    'NATO and the EU meet on Monday',
    'Iranian envoy arrives in Cairo - Daily Example',
    '',
  ];
  for (const title of titles)
    assert.deepEqual(sorter.sort({ title }), sorter.sort({ title }));
  const again = createSorter(
    buildLexicon({ cells, gazetteer, words, outlets }),
    {
      outletKeys,
    },
  );
  for (const title of titles)
    assert.deepEqual(again.sort({ title }), sorter.sort({ title }));
});

test('missing or odd input sorts to nothing and never throws', () => {
  for (const item of [undefined, null, {}, { title: 42 }, { title: '   ' }])
    assert.deepEqual(sorter.sort(item).cells, []);
});

test('office holders stand for their country when the board lists them', () => {
  const people = [
    { name: 'Ana Example', role: 'head-of-state', country: 'PER' },
    { name: 'Tomas Singh', role: 'head-of-government', country: 'FJI' },
    { name: 'Lena Sample', role: 'foreign-minister', country: 'CHL' },
    { name: 'Otto Rolf', role: 'defence-minister', country: 'DNK' },
  ];
  const withPeople = createSorter(
    buildLexicon({ cells, gazetteer, words, outlets, people }),
    { outletKeys },
  );
  const codes = (title) =>
    withPeople
      .sort({ title })
      .cells.map((cell) => cell.iso3)
      .sort();
  assert.deepEqual(codes('Ana Example signs the decree'), ['PER']);
  assert.deepEqual(codes('President Example signs the decree'), ['PER']);
  assert.deepEqual(codes("Critics reject Example's plan"), ['PER']);
  // Another person with the same family name.
  assert.deepEqual(codes('Critics say Maria Example was wrong'), []);
  assert.deepEqual(codes('Then Example Morales spoke'), []);
  // A common family name never stands for one office holder.
  assert.deepEqual(codes('Singh opens the summit'), []);
  // A minister is known by full name, and by a family name of five letters or more.
  assert.deepEqual(codes('Lena Sample lands for talks'), ['CHL']);
  assert.deepEqual(codes('Critics reject the Sample plan'), ['CHL']);
  assert.deepEqual(codes('Then Rolf spoke'), []);
  // Without the list, the same headline lands nowhere.
  assert.deepEqual(main('Ana Example signs the decree'), []);
});

test('a home desk headline that names nothing is placed on the home country', () => {
  const title = 'Legislators ask the government to act on the drought';
  const placed = sorter.sort({ title, sourceId: 'thehindu' });
  assert.deepEqual(
    placed.cells.map(({ iso3, role, via }) => [iso3, role, via]),
    [['IND', 'main', 'outlet']],
  );
  assert.equal(placed.scope, 'inside');
  // No outlet, an outlet that is not a home desk, or an unknown one: nowhere.
  assert.deepEqual(sorter.sort({ title }).cells, []);
  assert.deepEqual(sorter.sort({ title, sourceId: 'reuters' }).cells, []);
  assert.deepEqual(
    sorter.sort({ title, sourceId: 'no-such-outlet' }).cells,
    [],
  );
  // Words in the headline always come first.
  assert.deepEqual(
    sorter
      .sort({ title: 'Nepal closes two border posts', sourceId: 'thehindu' })
      .cells.map((cell) => cell.iso3),
    ['NPL'],
  );
  // A headline about a group or a sea is not home news.
  assert.deepEqual(
    sorter.sort({ title: 'NATO meets on Monday', sourceId: 'nprpolitics' })
      .cells,
    [],
  );
  // An American desk settles a bare Georgia.
  assert.deepEqual(
    sorter
      .sort({
        title: 'Georgia reports record harvest',
        sourceId: 'nprpolitics',
      })
      .cells.map(({ iso3, via }) => [iso3, via]),
    [['USA', 'place']],
  );
});

test('every home desk is an outlet on the list and a cell on the board', () => {
  const ids = new Set(outlets.map((outlet) => outlet.id));
  const desks = Object.entries(words.homeDesks);
  assert.ok(desks.length > 10);
  for (const [sourceId, iso3] of desks) {
    assert.ok(ids.has(sourceId), `${sourceId} is on the outlet list`);
    assert.ok(cells.byCode.has(iso3), `${iso3} is a cell`);
  }
  assert.equal(lexicon.homeDesks.size, desks.length);
});

test('a lake and a comparison do not put news on a country', () => {
  assert.deepEqual(main('Towns sue over the renaming of Lake Ontario'), []);
  assert.deepEqual(
    main("Greenland feared a raid like Venezuela's last winter"),
    ['GRL'],
  );
});
