<!--
What this file is. The instructions given, word for word, to the two labellers of the
country-sorter test and to the small model of the trial
(docs/superpowers/plans/2026-12-21-country-grid-plan.md, sections 4 and 8). It holds no
headlines. The reader of section 9 of that plan uses the part headed "2. countries", with its
two lists, unchanged. The keep question and the parts about files and output were for the
labellers only. Everything below this comment is the tested text.
-->

# Labelling task: which countries is each headline about?

You are one of two labellers working apart. Do not look for, open or read any file other than the three in this folder (instructions.md, cells.json, headlines.json). Do not use the web. Do not write or run a program that decides labels: read every headline yourself and judge its meaning.

## Input

- headlines.json: a list of real news headlines. Each has an id, the headline, and the name of the outlet that published it.
- cells.json: the list of cells. Each is a country, a territory or a disputed area, with a three-letter code. Use only these codes.

## For each headline, decide two things

### 1. keep (true or false)

Would a daily digest of world affairs keep this item? Apply this rule word for word:

Keep an item when it is news about how a country or the world is governed, secured, supplied or held together: politics, conflict, diplomacy, the economy at national scale, crises, rights. Drop an item when it is sport, entertainment, lifestyle, a human-interest piece, an obituary without political weight, routine municipal or local administration, a single ordinary crime, company or product news without national weight, or weather without a crisis.

### 2. countries (a list of codes, possibly empty)

The cells the headline is ABOUT. Judge from the headline alone, plus common knowledge of who a named leader, minister, capital or seat of government stands for.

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
- Label the headline for countries even when keep is false.

## Output

Write one file in this folder: labels.json. It must be a JSON array with exactly one object per headline, in the same order, of this form:

[{"id": "T001", "keep": true, "countries": ["USA", "CHN"]}, {"id": "T002", "keep": false, "countries": []}]

Work through the headlines in order, in batches of about 50, so that none is skipped. Before you finish, check that the file parses as JSON, that it has exactly as many entries as headlines.json, that every id matches, and that every code is in cells.json. Then reply with one line: the number of headlines labelled, how many you kept, and how many have an empty countries list. Do not include any headline text in your reply.
