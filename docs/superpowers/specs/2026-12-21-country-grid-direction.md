# The country grid: an engine behind the globe that sorts the news onto countries and their ties

Date: 2026-12-21. Status: direction agreed with the owner in a brainstorm on 2026-12-21. Nothing is
built, no implementation plan exists yet, and several premises are still open (section 6). This note
records the direction in the owner's words, what was agreed, what was only suggested, and what the
code already holds, so that a later session can write the implementation plan from it.

Written on branch `claude/focused-sagan-gei9sr`, cut from `main` at `5970e38`. The roadmap this
builds on is `docs/superpowers/plans/2026-11-11-board-first-roadmap.md` on branch
`claude/gods-eye-view-refinement-6hykqb` (decisions 1 to 44). This direction is not yet recorded
there.

## 0. Shape in one paragraph

Build a standing picture of the world first, then let the news sort itself onto it. The picture is
a **grid**: one **cell** for every country, and **ties** between cells. Ties are of two kinds: the
ones countries choose (coalitions, rivalries, sanctions) and the ones they depend on (food, energy
and other supply). The news feeds the app already collects are sorted automatically, so that every
headline lands on the countries it is about and on the tie between them. The grid starts from a
basic picture of the world as it is known on day one, and from then on keeps a record of what lands
and what changes, so that the world's plot can be followed forward. The grid is the engine behind
the existing globe. It is not a new screen.

This turns the earlier approaches round. World Monitor and the app's own story cards take the news
first and try to make sense of the pile afterwards. Here the structure exists first and the news
lights it up.

## 1. Why this direction: the struggle it answers

The owner's goal has been the same throughout: "a news website that presents the news visually and
that anyone, regardless of education level, could look at it and still understand something of
what's going on in the news" (2026-11-19), and a system that "helps understand what's going on in
the world (that "video game" type of system), in which when I try with the actual real news, it
gives us something coherent and accurate" (2026-11-28, roadmap decision 42).

What was tried, in order. The working files named here are on the owner's PC under
`qa-artifacts/`, which is ignored by git.

1. **19 November, the redesign brainstorm** (roadmap decision 37). After the restyle the app
   "doesn't feel like an app that I would go to to get my news". The owner felt lost on opening it,
   found the globe after a search "raw and its sort of empty", and wanted "a clear plot to follow,
   systematically updated by the agent who searches the news".
2. **World Monitor (worldmonitor.app) as inspiration.** The owner's reading: rich and very
   shareable, but "so much text, so much going on, and I just skipped. I got a headache from it",
   and not a place "to find real understanding". Two things were worth taking: its dense sources,
   "to feed our own agent that is researching through the plot and updating it", and its life on
   opening. Reading its source showed that it keeps no storyline, only a rolling present that is
   grouped and scored again each cycle. A note of all its sources was made for the owner to pick
   from (1,351 news feeds, 71 Telegram channels, 66 X accounts, 143 live streams). Its code is
   AGPL-3.0 and this repository is public, so lists and ideas may be used and code may not.
3. **Options that were drawn and not chosen.** "Today in Five Stops", a guided trip round the globe,
   was shelved when the owner said there was "a deeper change" to find first. The owner's own
   picture was "a show you watch, with the options to operate tools", with the agent as a possible
   guide, plus a calm news page organised by channel. Five whole-site layouts were sketched. No
   direction was chosen. The work moved to Codex on 25 November (decision 39).
4. **27 November, story or situation.** Codex built a private story catalogue and the owner ran two
   deep researches. The owner's verdict: "we did a good job, but we're not even nearly there", and
   "we need to find a new idea". Claude's review of the research found that most of a week's news is
   old situations continuing, that a count of stories depends on the rule used, and that standing
   wars go missing when stories are ordered by the week's headlines. It recommended that the unit be
   a standing situation with sides, a state and moves.
5. **27 November, a situation board against story cards.** In a test with AI readers the first
   builds tied (23.7 against 24.3 of 34). The board reached 34 only after its text was shortened,
   and most of the cards' losses were one war that sat below their first screen. The standing list
   held up. That a board is easier to understand than cards was not shown. The owner's own test of
   it was never taken.
6. **2 and 3 December, real news.** The first run with real news wrote 57 open stories. Of those,
   32 rested on one outlet, 230 of the 400 headlines read went into no story, and 270 collected
   headlines were never read because of the cap. The owner then asked "why is the UAE leaving now ?"
   (decision 43), which led to the story reader of pull request 48 (decision 44).

How the grid answers these, as Claude reads it (not the owner's words):

- A standing structure is what World Monitor lacks, and what the story review asked for when it said
  a game is readable because of named sides, a state that can be seen and moves that change it.
  Cells and ties supply the sides. The forward record supplies the moves.
- A quiet war keeps its cell and its ties when it makes no headlines, so it cannot fall off the
  screen as it did on the cards.
- "Why now?" has a place to look: everything else that has landed on the same ties.
- Sorting runs on every kept headline as it is collected, without a Claude run, so nothing depends
  on the digest's cap or on a story being written.

## 2. The owner's words (2026-12-21)

The messages were dictated. "RSI feed" is read here as the news feeds the app collects (RSS and the
others), and "Jev" is the headline filer the app already uses.

- The idea: "I'd like to attempt an entirely new strategy of organizing the news for ourselves. So
  imagine a grid. We divide the world by all the countries, and we organize our RSI feed to feed
  each country with its related news. So we build our own system, our own grid that feeds the news
  automatically with our already made system with Jev."
- Ties: "After that, we could create links between countries in our grid. So coalitions, economical
  links, basically we include every possible link between each country".
- Premises: "we build the sort of rules of our grid, or not the rules, but we set the premises of
  the grid so that when we basically run it, that it takes in the feeds, it works in a good way."
- Where it sits: "I want the grid to be the engine behind the globe."
- Dependence: "You know how before countries used to be independent. […] Now its food system is
  completely dependent on the world with the import-export. So if we could add this layer of ties as
  well without being overwhelming, to add meaning to the news, to the progression, not just to the
  news we receive, but to the progression of the world." The country named in that message was an
  illustration only: "I was just using it as an example to explain my point."
- How much to keep: "I'd like to keep everything that we can possibly fetch from the ties. But maybe
  we can make a lighter mode with heavy ties only." And: "one mode that has everything, and another
  one that shows heavy ties only. We could then compare both and see if the first one is even
  overwhelming or not."
- Progression: "by progression not necessarily from the past, mean more like forward, with a basic
  context that we know and then moving forward, so that we are able to grasp the world's plot."

## 3. The parts

| Part           | Meaning                                                                                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Grid           | The whole structure: cells, ties and the record of what has landed on them. It is the engine behind the globe.                          |
| Cell           | One country. Every headline is sorted onto the cells of the countries it is about.                                                      |
| Tie            | A standing link between two countries, or among the members of a group.                                                                 |
| Chosen tie     | A tie countries entered or declared: alliance, coalition, rivalry, territorial dispute, sanctions, troops on another's soil.            |
| Dependence tie | A tie of supply: what a country cannot provide for itself and who it gets it from. Food, energy and other essentials.                   |
| Premise        | A sorting rule fixed before the grid is switched on, so that the feeds land in the right place without a person deciding each time.     |
| Baseline       | The "basic context that we know": the grid as it stands on day one, before any news has landed.                                         |
| Forward record | What has landed on each cell and tie, and what has changed, kept from day one onward. This is the plot.                                 |
| Mode           | How much of the grid is used and shown: everything, or heavy ties only.                                                                 |
| Fast clock     | The news, landing as it is collected.                                                                                                   |
| Slow clock     | The ties themselves, changing over months and years. The owner means this forward from the baseline, not reconstructed from past years. |

## 4. Decided by the owner on 2026-12-21

1. **The grid is the engine behind the globe**, not a new screen.
2. **One cell per country.** The collected feeds are sorted so that each country receives its
   related news automatically, building on the existing collection and the Jev filer.
3. **Ties between countries are part of the grid**: coalitions, economic links, and as many kinds of
   link as can be had.
4. **Dependence is a layer of ties**, to give meaning to the news and to the progression of the
   world.
5. **Keep everything that can be fetched about ties.** Two modes are built, one with everything and
   one with heavy ties only, and they are compared to see whether everything is overwhelming.
6. **Progression runs forward.** The grid starts from a basic context that is known, then moves
   forward, so that the world's plot can be followed. It is not required to reconstruct past
   decades.
7. **The premises are set before the grid is run.**

## 5. Suggested by Claude, not yet confirmed one by one

The owner answered "I think you understood me correctly" to the first list and "I think you
understood me" to the second. That is agreement with the reading, not a decision on each line. The
implementation plan should put each to the owner.

1. **A headline goes to the country it is about**, not the country it was published in. Each
   source's `perspective` is already a field of its own in `public/news/sources.json`.
2. **A headline that names two countries lands on both and on the tie between them.**
3. **Each kind of tie needs a source that lists it.** This is the one limit kept on "every possible
   link". Reason: a tie with no source would be invented by us. What lifts it: a source for that
   kind of tie.
4. **The engine always holds everything.** "Heavy ties only" is then a filter on top, nothing is
   thrown away, and the two modes can be compared at almost no cost. What counts as heavy does not
   have to be fixed before the comparison.
5. **Who decides a tie has changed.** If a headline alone can change a tie, the grid will sometimes
   be confidently wrong. Suggested: a headline marks a tie as "reported changed", with its source,
   and the tie itself changes only when a source list confirms it or the owner does. This follows
   the existing rule that news never moves a bar (roadmap decision 25).
6. **Start saving early.** A forward plot exists only from the day the record starts. Collected
   headlines are dropped after 72 hours today, so this is the one part where waiting costs plot.
7. **Test the country sorter before trusting it.** Jev was tested for keep or set aside and for
   topic (roadmap section 9.4), not for country. Names will trip a simple match: a country and a
   person or a US state can share a name, and a capital often stands for its government. The filing
   test of 2026-11-12 is the model: a fixed set of headlines, labelled apart from the sorter, with
   pass marks written down before any result is seen.

## 6. Open premises

1. **Things that are not countries.** Armed groups, bodies such as the UN, the EU or NATO, and seas
   and straits. Do they get cells of their own, or attach to a country or a tie? The place list
   already treats regions and waters as their own rows, so the map "never decides who owns a
   disputed place" (`server/providers/news/hotspots.js`).
2. **What a cell is, exactly.** The place list has 209 country rows keyed by name. The board holds
   256 country records keyed by three-letter code. Territories and disputed places need a rule, and
   the two lists need one key.
3. **Who sorts by country.** A match of the headline text against the place list in code (free,
   instant, proposed in roadmap section 9.4), a further question to Jev (cheap, and it reads
   meaning), or both. Headlines arrive in several languages. The place list carries aliases in
   several scripts.
4. **What "about" means.** A country can be the subject of a headline, an actor in it, the place it
   happened, or a passing mention. Which of these put a headline on a cell, and is domestic news
   treated differently from news between countries?
5. **Order inside a cell.** A pile per country is still a pile. A few large countries will appear in
   a large share of headlines. What ranks first in a cell, and does the Jev topic help?
6. **Which goods make dependence ties**, and from which source. Energy exists (section 7). Food does
   not. The trade data behind the energy model also covers food and fertiliser; how far it reaches
   and what it costs to process has not been checked.
7. **What "heavy" means** for the lighter mode: a share of supply above some level, a tie with
   recent news, or both.
8. **What the baseline holds.** The tie tables as they stand, the World Board's scores, and possibly
   a short plain context per country or tie. In the situation-board test, readers passed on drafted
   context lines as if they were sourced, so any drafted line needs a rule.
9. **What the forward record keeps**, for how long, and where. It must stay out of git (collected
   headlines are never committed) and it grows without end unless a limit is set.
10. **How the globe shows it.** Deliberately not designed here. The country sheet, its Relations
    tab, Today and the story reader are the surfaces that exist.
11. **How it sits with the stories Claude writes.** Sorting needs no Claude run. Stories and the
    Brief still come from Refresh (decision 4: Claude runs only when asked). Do stories land on
    cells and ties too, and does the grid choose what a Refresh reads?
12. **When collection runs.** Headlines are collected only while the app runs and a page has asked
    for a news list. A plot that moves forward by itself needs collection that does not depend on
    an open page (roadmap Track R).
13. **Which news list feeds the grid.** Jev filing is switched on for the World list only.

## 7. What the code already holds (checked on `main` at `5970e38`)

**Collection.** `server/providers/news/collector.js` with fetchers for RSS, public Telegram
previews, GDELT and ReliefWeb. 78 sources are defined in `public/news/sources.json`; the World list
(`public/news/theaters/world.json`) uses 44 and the Iran · Israel · US list uses 40. Collected
headlines are kept for 72 hours (`ITEM_RETENTION_MS` in `server/providers/news/store.js`).

**The Jev filer.** `server/providers/news/filing/` (`jev.js`, `areas.js`, `index.js`). For each
headline it answers two questions: keep or set aside (kept at a probability of 0.5 or more), and
which of twelve areas it concerns, with a second area when that one reaches 0.25. The areas are
economy, fiscal, government, people, society, military, energy, food, logistics, technology,
diplomacy and culture. It runs while headlines are collected, under a daily budget
(`NEWS_FILER_DAILY_BUDGET_USD`), and only for a list whose file sets `filing: true`. Today that is
World. **It does not say which country a headline is about.**

**Places.** The World list carries a place list of 1,872 rows: 209 countries, 1,614 cities, 42
regions and 7 waters. Every row names its country. `server/providers/news/geocode.js` matches a
place name against it, across spellings and scripts. Today this is used only when Claude writes a
story: the digest returns a place name, `digest/stories.js` resolves it, and `hotspots.js` groups
located stories by country, region or water for the zoomed-out map. **No collected headline has a
country until a story cites it.**

**Chosen ties**, in `public/world/curated/`, read by `server/providers/world/relations.js` and
`sources/relationsCurated.js`, shown by `src/ui/worldRelationsTab.js`, `worldRelationCard.js` and
`src/layers/world/relations.js`:

| File                         | Holds                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------- |
| `alliances.json`             | 17 rows: 8 alliances, 6 defence pacts, 2 defence cooperation, 1 diplomatic partnership |
| `rivalries.json`             | 44 rows                                                                                |
| `territorial-disputes.json`  | 45 rows                                                                                |
| `ruptures.json`              | 3 rows                                                                                 |
| `foreign-bases.json`         | 101 rows                                                                               |
| `sanctions-programmes.json`  | 4 OFAC, 4 UK and 2 UN programmes, marked not reviewed                                  |
| `bloc-memberships.json`      | 2 blocs (African Union, Arab League), marked not reviewed                              |
| `ucdp-support-missions.json` | 1 row                                                                                  |

Each row has `from`, `to`, a type, start and end dates, a detail line and its sources. The roadmap
(section 2.5) records that none of the curated tables has been reviewed. **No news reaches any of
them.**

**Dependence ties.** Energy only. `public/world/curated/energy-dependencies.json`, read by
`server/providers/world/dependencies.js`, is a model built from 2024 trade data (BACI HS22,
version 202601) and benchmarked against EIA figures. Its own label says it is "Not a published
statistic". It holds 2,736 supplier-to-buyer rows for crude oil, coal, refined products and gas,
covers 180 importers, and records the sea routes and chokepoints each flow passes. It is one year
and has no history. **For food there is only a world price index (FAO) and hunger data (HDX HAPI).
There is no table of who feeds whom.**

**Surfaces that exist.** The World Board and its country sheet, the Relations tab, Today
(`src/ui/todayItems.js`, `todayPanel.js`) and the story reader of pull request 48.

So the pieces the grid needs and the app lacks are: a sorter that puts a headline on its countries,
a way for ties to receive news, one table that holds all ties under one key, dependence beyond
energy, a record that is kept forward, and the two modes.

## 8. A possible order of work

Claude's suggestion, for the implementation plan to settle with the owner.

1. **The country-sorter test.** Small, cheap, and it decides whether the idea stands on the feeds as
   they are. It needs a set of collected headlines, which are on the owner's PC and are never
   committed.
2. **The forward record.** Saving what lands, because this is the part where waiting costs plot.
3. **One table of ties.** The existing tables joined under one key, each tie with its kind, its
   members, its source and its dates, so that news can land on a tie.
4. **Dependence beyond energy**, starting with food.
5. **The two modes** and the comparison the owner asked for.
6. **Showing it on the globe.** Last, and its own design.

## 9. Rules that already apply

From the roadmap and earlier hand-overs. A session with the project's memory notes should follow
those notes where they differ.

- The repository is public. Never commit collected headlines, `qa-artifacts/` or `.gev-cache/`, and
  never read a `.env` file.
- World Monitor's code is AGPL-3.0. Its lists and ideas may be used. Its code is never copied here.
- Ask the owner before anything that costs them: a Claude run, a paid key, or mobile data (a page
  load with map tiles is about 12 MB).
- Never narrow the owner's options silently. Name every limit with its reason and what would lift
  it.
- The owner is not a specialist. Use plain words, give the outcome first, and make one
  recommendation with its cost.
- Nothing is built before the owner approves the plan. Decisions are recorded in the roadmap,
  section 5, with the owner's words quoted.

## 10. Not checked

- No headline has been sorted by country. Whether the feeds can be sorted well enough is unknown.
- How far back the trade data goes, what food and fertiliser data it gives, and its licence.
- What the Codex sessions after 3 December did. This note was written from the repository, the
  roadmap branch and the records of earlier Claude sessions.
- The counts in section 7 were read from the files on `main`. Nothing was run.
