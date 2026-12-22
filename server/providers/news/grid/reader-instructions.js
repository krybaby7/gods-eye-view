/**
 * What the model is told when it reads the countries of headlines
 * (docs/superpowers/plans/2026-12-21-country-grid-plan.md, section 9).
 *
 * COUNTRY_RULE is the rule the two labellers and the small model of the trial
 * were given, word for word: the part headed "2. countries" of
 * docs/superpowers/specs/2026-12-22-country-reader-instructions.md, with its
 * two lists. A test fails if a single character differs. Its last line speaks
 * of "keep", a question the labellers were also asked; the reader is not
 * asked it, and the line stays because the text is used unchanged.
 *
 * The sentences around the rule say what is handed over and what shape the
 * answer has. They take the place of the labellers' notes about files, which
 * do not apply here, and they were not part of the trial. Pure: no I/O.
 */

export const COUNTRY_RULE_HEADING =
  'countries (a list of codes, possibly empty)';

export const COUNTRY_RULE = `The cells the headline is ABOUT. Judge from the headline alone, plus common knowledge of who a named leader, minister, capital or seat of government stands for.

A cell counts when the country or territory, its government, its leader or officials acting for it, its armed forces, its people as a nation, or a place inside it (a city, state, province or region) is a main party to the news in the headline, or is where the event happened.

Do NOT count:
- the outlet (its name often appears at the end of the headline, as in "... - BBC News"; ignore it, and ignore the country in its name);
- a country named only in passing: for comparison, as the home of a quoted expert or company, as part of a product, team nickname or brand name, or in a byline;
- international bodies and groups of countries (UN, EU, NATO, African Union, BRICS, G7 and the like): never expand a group into its members. A headline about the EU alone has an empty list unless a country is also a party;
- armed groups, movements, companies and private persons: do not replace them with a country. Count the place only if the headline names it or the event clearly happens there by what the headline says.

More guidance:
- A national leader or minister named in the headline stands for their country (the President of the United States acting stands for USA). A former leader does not, unless the news is clearly about that country.
- A capital or seat of government used for the government ("Moscow says", "the White House", "the Kremlin") stands for that country.
- News inside one country that names only a state, province or city counts for the country that contains it (Texas is USA, Lagos is NGA, Kerala is IND).
- A territory or disputed area that has its own cell in cells.json is labelled with its own code, not the state that governs or claims it (Hong Kong is HKG, Greenland is GRL, Palestine including Gaza and the West Bank is PSE, Taiwan is TWN, Kosovo is KOS, Western Sahara is SAH, Puerto Rico is PRI).
- If the headline is about two or more countries, list each one.
- If the headline is about no particular country (science, markets in general, a global report, sport with no nation, a company), give an empty list.
- When you cannot tell from the headline which country it is about, give an empty list. Do not guess from the outlet.
- Label the headline for countries even when keep is false.`;

/** The fixed shape the answer is held to. Bounds are checked in code. */
export const READER_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['labels'],
  properties: {
    labels: {
      type: 'array',
      description: 'One entry per headline, in the order given.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'countries'],
        properties: {
          id: {
            type: 'string',
            description: 'The id of the headline, exactly as given.',
          },
          countries: {
            type: 'array',
            description:
              'The three-letter codes of the cells the headline is about. Empty when it is about none.',
            items: { type: 'string' },
          },
        },
      },
    },
  },
});

const KIND = Object.freeze({
  territory: 'territory',
  disputed: 'disputed area',
});

/** One line per cell: its code, its name, and its kind when not a state. */
export function cellLines(cells) {
  return cells
    .map(
      ({ iso3, name, kind }) =>
        `${iso3} ${name}${KIND[kind] ? ` (${KIND[kind]})` : ''}`,
    )
    .join('\n');
}

/**
 * The instructions for one round: the task, the tested rule, the cells and
 * the shape of the answer.
 * @param {Array<{iso3: string, name: string, kind?: string}>} cells
 */
export function readerInstructions(cells) {
  return [
    '# Which countries is each headline about?',
    'You are given a list of real news headlines as JSON. Each has an id, the headline, and the name of the outlet that published it. For each headline, decide which cells it is about, by the rule below. Read every headline yourself and judge its meaning.',
    `## ${COUNTRY_RULE_HEADING}`,
    COUNTRY_RULE,
    '## The cells',
    'Each line is a cell: a country, a territory or a disputed area, with a three-letter code. Use only these codes.',
    cellLines(cells),
    '## Your answer',
    'Give one entry for every headline, with its id exactly as given and its list of codes, like this: {"labels": [{"id": "H001", "countries": ["USA", "CHN"]}, {"id": "H002", "countries": []}]}. Leave no headline out, and do not repeat any headline text.',
  ].join('\n\n');
}

/**
 * What the model is handed for one round: for each headline its id, its
 * headline and the name of its outlet. No link and no text under the
 * headline.
 * @param {Array<{id: string, headline: string, outlet: string}>} headlines
 */
export function readerInput(headlines) {
  return JSON.stringify(
    headlines.map(({ id, headline, outlet }) => ({ id, headline, outlet })),
  );
}
