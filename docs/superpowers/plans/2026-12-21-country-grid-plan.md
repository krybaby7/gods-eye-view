# The country grid: plan, premises and test marks for the overnight build

Date: 2026-12-21. Status: written by Claude at the start of an unattended build. The owner had
gone to bed. Nothing in sections 2 and 3 is the owner's decision. Each line there is Claude's
reading, chosen so the build could go ahead, and each says how to change it.

Sections 1 to 4 stand as they were committed before any result existed. Added at the end of the
build: section 2.1 (where the build departed from the first readings), section 5 (results) and
section 6 (the text for the roadmap).

Added on 2026-12-22, after the owner's answers: the owner has since decided every row of sections 2
and 2.1 (decisions 46 to 48 and 50). Section 6 gives each decision in the owner's words and says
which rows it settles, and decisions 45 to 50 are in the roadmap. Sections 1 to 4 are still left as
first committed, so where a row there says it is Claude's reading, section 6 is the later word.
Section 7 says where things stand.

The direction is `docs/superpowers/specs/2026-12-21-country-grid-direction.md` (copied onto this
branch unchanged from `claude/focused-sagan-gei9sr`). This plan follows it.

## 1. What the owner asked for

The session began as a planning session: settle the open premises with the owner, then write a
plan, and build nothing before the plan was approved. After the first four questions were put,
the owner changed the instruction:

> "No, the thing is, the project is not online. We're still brainstorming different ways to reach
> our main goal. And so I'm going to bed. I want you to build the idea that we wrote as the last
> note on GitHub. And I want you to do it as a goal, autonomously, because I'm going to go to bed.
> And you can do everything with Fable if it's easier."

Read as: this is an experiment, not a release. Build the country grid of the direction note
overnight without asking, and judge in the morning whether the idea stands. It replaces "nothing
is built before I approve the plan" for this build only. Every other rule of section 9 of the
note stands, and one of them shapes the night: nothing may cost the owner anything while they
cannot be asked. So no paid key is used, no Claude run is started in the app, and nothing is
fetched over the owner's connection. The work runs in a cloud container.

## 2. The premises, as Claude set them for this build

The note lists seven suggestions (its section 5) and thirteen open premises (its section 6). The
owner had answered none of them one by one. Each is set here to the choice Claude would have
recommended, with its reason, its cost and what would change it.

| #   | Premise                               | Set to, for this build                                                                                                                                                                                                                                                                                        | Why, and what it costs                                                                                                                                                                                     | To change it                                                                                                    |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1   | Where a headline lands (5.1)          | On the country it is about, never on the outlet's country. The outlet's viewpoint stays on the record beside it.                                                                                                                                                                                              | Decision 7 already keeps "who is telling it" as a separate fact. Free.                                                                                                                                     | Nothing to change in code; say so.                                                                              |
| 2   | What "about" means (6.4)              | **Main**: the country, its adjective, its government's seat, or a city or region inside it is named in the headline itself. **Mentioned**: it is named only in the short text under the headline. Both are kept. A cell shows main first.                                                                     | Code cannot tell a main party from a passing mention inside one headline. It removes the cases it can see: the outlet's own name, a byline, "X-based". The test measures what is left. Free.               | A reader of meaning (Jev) asked "is this headline about X?" for each country the code finds. A paid key, cents. |
| 3   | Inside one country or between (6.4)   | One main country is news **inside** a country. Two or more is news **between** countries. Both are kept the same way and marked.                                                                                                                                                                              | It follows from the count. Free.                                                                                                                                                                           | A setting.                                                                                                      |
| 4   | Two or more countries (5.2)           | The headline lands on each country and on the pair. Every listed tie between the two receives it. If no tie is listed, the pair still keeps it as "in the news together", so nothing is lost. With five or more countries it lands on each country and on any group named, not on every pair.                 | A summit of ten countries would otherwise make 45 pairs. Free.                                                                                                                                             | The number five is a setting.                                                                                   |
| 5   | Who sorts (6.3)                       | Code only: a match of the headline against the place list, country adjectives and group names.                                                                                                                                                                                                                | Free and instant, and the only choice that costs nothing while the owner sleeps. The test of section 4 says how far it gets.                                                                               | Add the Jev question of premise 2. Needs the owner's word because it uses a paid key.                           |
| 6   | What a cell is (6.2)                  | One of the board's 256 records, keyed by its three-letter code: 199 states, 42 territories, 15 disputed areas. A territory or disputed area has its own cell and is not also filed under a state.                                                                                                             | One key for the whole app, and the grid never decides who owns a place. Free.                                                                                                                              | A table that says which cells roll up into which.                                                               |
| 7   | Things that are not countries (6.1)   | **Groups** (NATO, the EU, the UN, BRICS): a group is a tie among its members, not a cell. A headline that names it lands on the group. **Seas, straits and shared regions**: places of their own, as in the place list. **Armed groups**: no cell, and not attached to a country.                             | Attaching an armed group to a country would be our invention. Cost: a headline that names only an armed group lands nowhere and is counted as "not placed".                                                | A sourced list that ties each group to where it operates.                                                       |
| 8   | Order inside a cell (6.5)             | Newest first, main before mentioned, with counts by topic where Jev has filed the headline.                                                                                                                                                                                                                   | Ranking is a display choice and should be easy to inspect. Free.                                                                                                                                           | Any rule the owner prefers.                                                                                     |
| 9   | A tie needs a source (5.3)            | Kept. Ties come only from tables that name their source. Two countries that merely appear in the news together are shown as that, never as a tie.                                                                                                                                                             | A tie with no source would be invented. Free.                                                                                                                                                              | A source for that kind of tie.                                                                                  |
| 10  | The two modes (5.4, 6.7)              | The engine holds everything. "Heavy ties only" is a filter. Starting settings: a supply tie is heavy when one supplier provides 20% or more of a buyer's imports of that good. A chosen tie is heavy when it is a war, an alliance or defence pact, sanctions, a rivalry, a territorial dispute or a rupture. | The owner said what counts as heavy need not be fixed before the two modes are compared. Free.                                                                                                             | The 20% and the list of kinds are settings on the request.                                                      |
| 11  | Who decides a tie has changed (5.5)   | A headline never changes a tie. A tie changes only when its source table changes, and the record notes the day that was seen. Headlines are listed under the tie they land on.                                                                                                                                | Decision 25: news never moves a bar. A "reported changed" mark made from cue words was not built, because how often it would be wrong could not be measured tonight.                                       | Build the mark and test it like the sorter.                                                                     |
| 12  | The forward record (5.6, 6.9)         | Starts the first time this build collects. One line per sorted headline: its title, link, outlet, times, Jev's filing, and where it landed. One file a day in the app's cache folder beside the news cache. Never in git. Kept without limit unless a limit is set.                                           | Waiting costs plot. About 0.4 MB a day at the present rate of collection, so roughly 150 MB a year of disk. Deleting plot silently would be worse.                                                         | `GRID_RECORD_DAYS` sets a limit in days.                                                                        |
| 13  | When collection runs (6.12)           | Unchanged: only while the app runs and a page has asked for news.                                                                                                                                                                                                                                             | Collecting with no page open would use the owner's mobile data without their knowing. So the plot has gaps whenever the app is not looked at.                                                              | Roadmap Track R, with the owner's word on the data it uses.                                                     |
| 14  | Which news list feeds the grid (6.13) | Every list that is collected. Each line of the record names its list. Jev's topic exists only for World.                                                                                                                                                                                                      | Sorting is free, so no list needs leaving out.                                                                                                                                                             | A setting.                                                                                                      |
| 15  | The baseline (6.8)                    | The tie tables as they stand, plus the board's own ties when a saved board is present. No drafted context lines.                                                                                                                                                                                              | In the situation-board test readers took drafted lines for sourced ones.                                                                                                                                   | A rule for drafted lines, then the lines.                                                                       |
| 16  | Goods that make supply ties (6.6)     | Energy as it exists. For food and fertiliser a builder is written, for wheat, maize, rice, soybeans, vegetable oils, sugar and the three fertiliser kinds. The table itself is not built tonight.                                                                                                             | The trade file is on the owner's PC and cannot be reached. The table shows who supplies a country's imports. It does not show how much of what a country eats is imported, which needs production figures. | Run the builder on the PC. For the second figure, add FAO food balances.                                        |
| 17  | Stories that Claude writes (6.11)     | Unchanged. Stories and the Brief still come from Refresh only.                                                                                                                                                                                                                                                | Decision 4.                                                                                                                                                                                                | A later piece.                                                                                                  |
| 18  | How the globe shows it (6.10)         | The smallest honest view on surfaces that exist, as a stand-in for the owner's own design.                                                                                                                                                                                                                    | The note leaves this undesigned on purpose. Without any view the owner could not judge the engine.                                                                                                         | The owner's design.                                                                                             |

### 2.1 Where the build departed from these readings

The table above is left as it was first committed. Six readings changed while building. Each was
Claude's reading when this was written. The owner has since confirmed all six (section 6: decisions
46, 47 and 50).

- **Premise 1 and 5: a headline can now land by its outlet.** The first scoring showed that
  almost every headline the sorter missed was home news that names no country ("Senate passes the
  budget" in a Nigerian paper). Added: when a headline names no country, group or place at all,
  and comes from one of 33 outlets on the app's list that report on their own country, it lands
  on that country. The landing is marked as coming from the outlet, not from the words. The 33
  are a hand-written list (`homeDesks` in `public/news/grid/lexicon.json`). Cost: a home paper's
  story about nothing in particular (a science piece, a recipe) lands on its country wrongly.
  This goes against the first reading "never on the outlet's country", so it is the one to look
  at first. To switch it off: start the app with `GRID_HOME_DESKS=off`. Section 5 gives the
  scores both ways.
- **Premise 2: office holders.** When the board saved on the PC is present, the names of five
  kinds of office holder it lists (head of state, head of government, foreign minister, defence
  minister, vice-president) count as naming their country, by full name or by family name.
  Without a saved board no person's name is used.
- **Premise 7: a region shared by several countries** (as the place list has them) lands on the
  countries the place list names for it, marked as shared.
- **Premise 10: a third setting for heavy.** A supply tie is heavy only if the buyer also imports
  at least 10,000 tonnes of that good a year. Without it, all of a trivial amount counted as
  heavy. It is a setting on the request, like the 20%.
- **Premise 16: a fourth kind of fertiliser** was added to the builder: mixed fertiliser
  (customs heading 3105), next to nitrogen, phosphate and potash.
- **Premise 18: the view is a News tab on the country sheet.** The approved look (roadmap
  Appendix D) already lists a News tab between People and Stakes, under More. The build fills it.

## 3. The pieces, in order

Sizes: small is under an hour of building, medium a few hours, large most of a night. "Costs you"
means Claude allowance beyond this session, a paid key, or mobile data.

| #   | Piece                                 | What changes for you                                                                                       | Size   | Costs you                                                        | How it is tested                                                          | Must be true before the next piece            |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------- |
| 1   | This plan and the pass marks          | Nothing on screen.                                                                                         | Small  | Nothing                                                          | Committed and pushed before any result exists.                            | The marks are on GitHub.                      |
| 2   | Cells and the country sorter          | Every collected headline carries the countries it is about.                                                | Large  | Nothing                                                          | Unit tests on made-up headlines, then the test of section 4 on real ones. | Unit tests pass.                              |
| 3   | The sorter test                       | A number for "can the feeds be sorted by country well enough".                                             | Medium | Nothing (Claude labellers run inside this session)               | Section 4.                                                                | Scored and reported, pass or fail.            |
| 4   | One table of ties, and landing        | A headline about two countries is listed under the ties between them.                                      | Medium | Nothing                                                          | Unit tests against the tables in the repository.                          | Every row of every table loads under one key. |
| 5   | The forward record                    | From the first collection on this build, what landed is kept past 72 hours.                                | Medium | Disk on your PC: about 0.4 MB a day                              | Unit tests with a temporary folder.                                       | A restart loses nothing.                      |
| 6   | The two modes                         | One request returns everything, another heavy ties only.                                                   | Small  | Nothing                                                          | Unit tests.                                                               | Heavy is always a subset of everything.       |
| 7   | Food and fertiliser builder           | Nothing until it is run on your PC, then supply ties for food.                                             | Medium | Nothing if the 2024 trade file is still on the PC; else ~0.5 GB  | Unit tests on made-up trade rows.                                         | None. It stands alone.                        |
| 8   | A way to see it                       | The country sheet lists the news on that country and on each of its ties, with a switch for the two modes. | Medium | Nothing to build. Looking at the installed app is a 12 MB page.  | Unit tests, the format and boundary checks, a build.                      | All checks pass.                              |
| 9   | A look inside, on tonight's real news | A private page that shows what the engine did with real headlines, without installing anything.            | Small  | Opening it uses a little mobile data; its size is given with it. | Made from the same engine and the same headlines as the test.             | None.                                         |

Not in this build, each with its reason:

- **Installing on the PC.** The cloud cannot reach it. The branch is ready to install.
- **Jev as a second sorter.** A paid key, and the owner could not be asked.
- **Collection without an open page.** It would use mobile data unasked (premise 13).
- **The food table itself.** Its source file is on the PC (premise 16).
- **Recording decisions in the roadmap file.** This session may push only to its own branch, and
  the roadmap lives on another. The text to add is in section 6.

## 4. The country-sorter test

The filing test of 2026-11-12 (roadmap section 9.4) is the model. Everything in this section was
written before any headline was sorted, and committed before any result was seen.

**The headlines.** Real ones, from the 15-minute files GDELT publishes, read through Google's
storage host, which this container can reach. They are kept in a scratch folder and are never
committed. First choice: headlines from the outlets on the World list. If those give fewer than
300 over the files read, the set is widened to every outlet in the app's source list, and then
to any headline in English in those files. At most twelve headlines from one outlet. The choice
is made by rule, without reading the headlines.

**Two sets.** The headlines are split in two before anyone looks at them. The **development
set** is for building: the sorter may be changed after looking at it. The **test set** is sealed:
it is scored, never used to change the sorter.

**The labels.** Two Claude labellers work apart from each other and from the sorter. They see
only the written rule of premise 2, the list of cells and the headlines. Each marks, for every
headline, whether it is the kind the app keeps (the app's own keep rule, word for word) and which
countries it is about. Only headlines on which the two agree count. The rest are listed for the
owner.

**What is scored.** Headlines both labellers would keep, since those are what reaches the grid.
A "landing" is one headline placed on one country as main.

**Pass marks.**

| Mark | What it measures                                                         | Pass |
| ---- | ------------------------------------------------------------------------ | ---- |
| A    | Of all the landings the sorter makes, the share the labellers also made  | 90%  |
| B    | Of all the landings the labellers made, the share the sorter found       | 85%  |
| C    | Headlines where the sorter's countries are exactly the labellers'        | 75%  |
| D    | Headlines the labellers place on no country, that the sorter also leaves | 90%  |
| E    | Headlines about two or more countries where the sorter finds all of them | 70%  |
| F    | The same answer when the same headline is sorted twice                   | 100% |

Mark A matters most. A wrong landing puts news on a country it is not about, which is the fault
that would make the grid untrustworthy. Marks A and B must both pass for the idea to stand on
code alone.

**If a mark is missed.** The sorter may be changed using the development set only. A new sealed
test set is then drawn from later files and scored. Every scoring is reported, the failed ones
too, with the number of changes made between them.

**Limits, known before the start.** The labellers are Claude models. The headlines come through
GDELT, not through the app's own feeds, so the mix of outlets differs from what the app collects.
One night of news is one night. Jev's keep-or-set-aside is stood in for by the labellers. The
owner's own check of the headlines the labellers disagreed on is still the one that matters.

**Rerunning it on the PC.** The same script scores any file of headlines, the app's own
`world.json` included, against labels made the same way.

## 5. Results

Filled in at the end of the build, on 2026-12-21.

### 5.1 In short

- **The engine is built and runs.** Every collected headline is sorted onto the countries it is
  about, in code, with no key. One table holds 2,948 ties from the files in the repository. A
  record keeps what landed past 72 hours. One request returns everything, another heavy ties
  only. The country sheet has a News tab that shows it.
- **The sorter does not put news on the wrong country, and it misses too much to pass its own
  test.** In the second sealed test every one of its 70 landings was right (pass mark 90%). But
  it found only 67 of every 100 landings the labellers made (pass mark 85%). So by the marks
  fixed in advance, the idea does not stand on code alone. What it misses is home news that names
  no country. Nearly all the test headlines came from outlets the app does not read. On the
  app's own World outlets, in the first test, it found 89 of 100. Section 5.3 has every scoring.
- **On one evening of real headlines** from the app's World outlets, 275 of 318 landed on a
  country or group (86%). 61 countries were in the news, and 35 pairs of countries shared a
  headline. For 11 of those pairs no tie is on file.
- **Heavy ties only keeps a quarter of the ties**: 731 of 2,948, on 199 countries instead of 217.
  Of the 35 pairs in the news, 24 have a tie on file and 17 have a heavy one.
- **Not done:** nothing was installed on the PC, no paid key was used, the food table was not
  built, and the roadmap file was not changed. Section 5.7 says why for each.

### 5.2 The pieces

| #   | Piece                        | State                                                                                                                                                                         |
| --- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | This plan and the pass marks | Done. Committed before any result (commit `47920e7`).                                                                                                                         |
| 2   | Cells and the country sorter | Done. 256 cells. The sorter knows 11,673 spellings. It was frozen in git before each scoring (`71de81b`, then `f2648be`).                                                     |
| 3   | The sorter test              | Done, twice. Mark B was missed both times. Section 5.3.                                                                                                                       |
| 4   | One table of ties, landing   | Done. 2,948 ties of 12 kinds from 9 files, none skipped. 217 of 256 cells have at least one.                                                                                  |
| 5   | The forward record           | Done. One evening of 318 headlines took 0.16 MB. A restart loses nothing (tested).                                                                                            |
| 6   | The two modes                | Done. Heavy is always a subset of everything (tested).                                                                                                                        |
| 7   | Food and fertiliser builder  | Built and tested on made-up trade rows. Not run: the trade file is on the PC.                                                                                                 |
| 8   | A way to see it              | Done: the News tab of the country sheet. Checked in a real browser against the real server with real headlines. The whole app was not opened in a browser here (section 5.7). |
| 9   | A look inside                | Done: a private page made from the same engine and the same 318 headlines. About 0.2 MB to open. Its link is in the chat, not here, because it holds headlines.               |

### 5.3 The sorter test, every scoring

**The headlines.** GDELT's 15-minute files of 21 December, English only, at most twelve per
outlet in a set, chosen by rule without reading them.

| Set                    | From files stamped | Headlines | From World-list outlets | From other outlets on the app's list | From any other outlet |
| ---------------------- | ------------------ | --------- | ----------------------- | ------------------------------------ | --------------------- |
| Development (practice) | 12:15 to 20:00 UTC | 404       | 110                     | 9                                    | 285                   |
| First sealed test      | 12:15 to 20:00 UTC | 396       | 110                     | 8                                    | 278                   |
| Second sealed test     | 20:15 to 21:00 UTC | 389       | 7                       | 0                                    | 382                   |

**Scoring 1: sorter version 1 on the first sealed set.** The two labellers both kept 139 of the
396 headlines, disagreed on keeping 2, and disagreed on the countries of 3. Scored: 136.

| Mark | Pass | Code and word lists only | With 98 stand-in office holders |
| ---- | ---- | ------------------------ | ------------------------------- |
| A    | 90%  | 95.8% (137 of 143)       | 96.1% (146 of 152)              |
| B    | 85%  | **80.1%** (137 of 171)   | 85.4% (146 of 171)              |
| C    | 75%  | **72.1%** (98 of 136)    | 77.2% (105 of 136)              |
| D    | 90%  | 100% (7 of 7)            | 100% (7 of 7)                   |
| E    | 70%  | 86.1% (31 of 36)         | 91.7% (33 of 36)                |
| F    | 100% | 100% (396 of 396)        | 100% (396 of 396)               |

Marks B and C were missed. The first column is the result. The second is an estimate of what
the sorter does once the board's list of office holders is at hand, as it is on the PC: the
cloud has no saved board, so 98 well-known office holders were written down by hand as a
stand-in. That list is Claude's, not the board's.

What was missed was almost all home news that names no country: a politician, a party or a
national body in a national paper. The six wrong landings were a lake, an activist group with a
country in its name, a trip abroad, and a comparison ("like Venezuela's ...").

**Changes between scoring 1 and scoring 2: four.** (1) The outlet rule of section 2.1. (2) Family
names for all five kinds of office holder, not heads of state and government only. (3) Two small
rules: "Lake X" is not the country X, and a country named after "like" or "unlike" is a
comparison. (4) More words in the hand-written lists: parties, national bodies, short names of
cities.

**One departure from the rule above, said plainly.** Section 4 says the sorter may be changed
"using the development set only". After scoring 1 Claude opened the first sealed set to see what
had been missed, and the four changes draw on that. From that moment the first sealed set is
practice material. Version 2 scores higher on it (B 87.1%, C 83.8%, A 99.3% without office
holders), and that is not a test result, because the sorter was changed with those headlines in
view. Scoring 2 uses headlines nobody had seen.

**Scoring 2: sorter version 2 on the second sealed set.** Version 2 was frozen in git
(`f2648be`) before the files of the second set were published. The two labellers both kept 101
of the 389 headlines, disagreed on keeping 6, and disagreed on the countries of 3. Scored: 98.

| Mark | Pass | Code and word lists only | With 98 stand-in office holders | Outlet rule off       |
| ---- | ---- | ------------------------ | ------------------------------- | --------------------- |
| A    | 90%  | 100% (70 of 70)          | 100% (80 of 80)                 | 100% (69 of 69)       |
| B    | 85%  | **67.3%** (70 of 104)    | **76.9%** (80 of 104)           | **66.3%** (69 of 104) |
| C    | 75%  | **65.3%** (64 of 98)     | 75.5% (74 of 98)                | **64.3%** (63 of 98)  |
| D    | 90%  | 100% (10 of 10)          | 100% (10 of 10)                 | 100% (10 of 10)       |
| E    | 70%  | **60%** (9 of 15)        | 86.7% (13 of 15)                | **60%** (9 of 15)     |
| F    | 100% | 100% (389 of 389)        | 100% (389 of 389)               | 100% (389 of 389)     |

Marks B, C and E were missed. The first column is the result. By the rule of section 4, the idea
does not stand on code alone.

**What was missed.** 34 of the 98 scored headlines. In none of them did the sorter add a wrong
country: it only left countries out. In 12 the missing country is carried by a leader's name
alone (Trump, Macron, Netanyahu, Xi). The stand-in list of office holders recovers 10 of those.
In 22 it is home news that names no country: a senator, an agency, a party, "the national
cabinet". 15 of the 22 are United States news, most of it from local stations.

**By kind of outlet.** This split was worked out after the scorings, so it is weaker evidence
than the marks above.

| Scoring and kind of outlet                 | Scored | A              | B       | B with office holders | C       |
| ------------------------------------------ | ------ | -------------- | ------- | --------------------- | ------- |
| Scoring 1, outlets on the World list       | 62     | 95.1%          | 88.6%   | 92.0%                 | 79.0%   |
| Scoring 1, other outlets on the app's list | 7      | 100%           | 83.3%   | 91.7%                 | 71.4%   |
| Scoring 1, outlets the app does not read   | 67     | 96.1%          | 69.0%   | 76.1%                 | 65.7%   |
| Scoring 2, outlets on the World list       | 5      | too few to say | too few | too few               | too few |
| Scoring 2, outlets the app does not read   | 93     | 100%           | 67.3%   | 75.5%                 | 65.6%   |

The two tests agree with each other. On outlets the app does not read, the sorter finds about
two landings in three. On the app's own World outlets it found nearly nine in ten in the first
test, above the pass mark. Both test sets were mostly outlets the app does not read, because the
rule of section 4 widened the choice to any English headline to reach 300. So the overall marks
understate what the sorter does on the app's own news, and the figure for the app's own news
rests on 62 headlines, scored once, with version 1.

**Why there was no third scoring.** What is missed is the names of every country's politicians,
parties and agencies. Hand-written word lists cannot close that. A third round would have cost
two more labelling runs for a result that could be foreseen. The second sealed set has now been
opened as well and is practice material. The sorter in the build is version 2 exactly as it was
scored. Three small additions the misses suggest were left out so that what ships is what was
tested: short family names of heads of state (Xi), United States bodies (Congress, EPA, CDC),
and Australia's national cabinet.

**What would settle it.** Two things, each with its cost.

1. Score the sorter on the app's own collected headlines, the `world.json` on the PC. That is
   exactly the news the grid will hold. Cost: the labelling in one Claude session, about what
   one scoring cost tonight. No key.
2. Let Jev name the countries when it files a headline. Jev already reads every World headline
   when filing is on, so this adds a field to a call that is already made. Cost: the paid key.
   How much it adds is not known until it is tried. It needs the owner's word and its own test,
   because a reader of meaning can also put news on a wrong country, which the code did not do.

**Limits of the test.** The labellers are Claude models and agreed on almost everything, so
their agreement is weaker evidence than two people's would be. The headlines come through GDELT,
not the app's own feeds. The second set is one hour of news and only 7 of its 389 headlines come
from the app's World outlets, because only four later files existed when it was drawn. So it
tests the general rules and the outlet rule hardly at all: with the rule off, one landing fewer
was found. All of it is one day of news.
The owner's own look at real headlines is still the check that matters, and the look-inside page
is made for that.

**Rerunning it on the PC.** `node scripts/score-country-sorter.mjs --headlines <file> --labels-a
<file> --labels-b <file>`, with `--people <file>` for office holders and `--no-home-desks` to
score with the outlet rule off. It reads the app's own `world.json` as it is.

### 5.4 The engine on one evening of real headlines

562 headlines from the World-list outlets were read from GDELT's files of 12:15 to 20:00 UTC
and put through the app's own store, which keeps at most 60 per outlet: 318 stayed. The app's
own server then sorted them.

- 275 placed on a country or a group, 43 not placed. Many of the 43 are home news from outlets
  that also cover the world (Radio New Zealand, the BBC), naming only a town or a person the
  engine does not know. The rest are technology, science and crime stories with no country in
  the headline. One names only a sea, which is a place of its own and not a cell (premise 7).
- 217 about one country, 55 about two or more.
- 61 countries in the news. Most: India 60, Nigeria 34, United States 23, Palestine 21,
  Israel 20. India and Nigeria lead because their papers are on the list and publish most, and
  because the store's limit is per outlet.
- 35 pairs of countries shared a headline. 24 have a tie on file, 11 have none.
- No saved board was present, so no office holders' names were used and the board's own ties
  were missing.

### 5.5 The two modes

|                                          | Everything | Heavy ties only |
| ---------------------------------------- | ---------- | --------------- |
| Ties on file                             | 2,948      | 731             |
| Of which energy supply                   | 2,736      | 569             |
| Countries with at least one tie          | 217        | 199             |
| Pairs of countries with a tie            | 2,165      | 575             |
| Ties on a typical country (middle value) | 23         | 4               |
| Most ties on one country                 | 314        | 169             |
| Pairs in the evening's news with a tie   | 24 of 35   | 17 of 35        |

Everything is dominated by energy supply rows, most of them small. Heavy ties only removes the
small ones and keeps every war, alliance, sanction, rivalry, dispute and rupture. Seven pairs
that were in the news lose their tie in heavy mode. Whether that is a loss or a relief is the
comparison the owner asked for, and the look-inside page shows both.

### 5.6 Checks

- **Tests before the build**, on `main` at `5970e38`: 7,369 tests, 7,368 passed, none failed,
  1 skipped.
- **Tests after the build**: 7,427 tests, 7,425 passed, 1 failed, 1 skipped. The 58 new tests
  all pass.
- **The one failure is not from this build.** It is
  `src/data/newsDigestRoute.test.mjs:1052`, "canceling a Claude Refresh stops the run and
  releases Search admission". It fails while deleting its temporary folder (`ENOTEMPTY`). Run
  alone on untouched `main` it failed 7 times in 10. It passed in the run before the build and
  failed in the run after. It was left as it is.
- **Format check**: passed, 1,580 files. **Boundary check**: passed. **Build**: passed, and the
  built app contains the News tab.
- **In a browser**: the News tab was drawn in Chromium inside the sheet's own markup and styles,
  against the app's own server holding the 318 real headlines. Both modes worked. All text was
  13 px or larger, colours came from the design tokens, nothing scrolled sideways and the
  browser reported no error.

### 5.7 Not done, and why

- **Nothing was installed or changed on the PC.** The cloud cannot reach it. The branch is ready.
- **The collected headlines on the PC were not looked at.** Same reason. The app drops headlines
  older than 72 hours when it opens, so copy
  `%LOCALAPPDATA%\GlobalEyeView\data\cache\news\world.json` somewhere first if they are wanted
  for a test.
- **Codex's log was not read.** It is in `qa-artifacts`, which is on the PC only.
- **No memory notes.** This was a cloud chat with none. Section 9 of the note was used instead.
- **Jev was not asked anything.** A paid key, and the owner could not be asked.
- **The food and fertiliser table was not built.** Its trade file is on the PC. To build it:
  `node scripts/build-world-supply-model.mjs`. It reads the file the energy model already
  downloaded, or says so and writes nothing if the file is gone (about 0.5 GB to download again,
  so ask first).
- **The board's own ties are not in the numbers above.** With no saved board, blocs beyond the
  two on file, diplomatic relations, UN voting, armed conflicts and the sanctions lists the
  board refreshes were missing. The code reads them when a saved board is there. That path is
  tested with a made-up board only.
- **The whole app was not opened in a browser.** The News tab was, inside the sheet's own
  markup and styles, against the real server. The globe needs map data from hosts this cloud
  machine may not reach, and the board's browser check needs its fixtures extended. So the first
  look at the tab under More in the real app is the owner's.
- **No mark for "reported changed"** on a tie (premise 11).
- **The roadmap file was not changed.** It is on another branch. Section 6 has the text.
- **No pull request.** None was asked for.

### 5.8 Section 7 of the note against the code

Read against `origin/main` at `5970e38` before building. The counts the build relies on hold:
256 board records (199 states, 42 territories, 15 disputed), 72 hours of headlines, 60 per
outlet. Two corrections: the sanctions file holds 28 United States programme rows naming 33
targets and 23 United Kingdom rows, more than the note's summary says; and the board's refresh
makes more kinds of tie than the note lists (diplomatic relations, UN voting, armed conflict and
support to a party). Neither changes the direction.

## 6. For the roadmap, section 5

The roadmap lives on branch `claude/gods-eye-view-refinement-6hykqb`, and this session may push
only to its own branch. So the decision is written here, in the roadmap's own style, to be copied
across. Only one thing was decided by the owner on 21 December after the direction note. The rest
is Claude's reading and is listed as such.

Copied on 2026-12-22, at the owner's word, by a later chat: decisions 45 to 49 are in the roadmap,
section 5, as written below (commit `ec9b2cbf` on the roadmap branch). Decision 50 followed the
same day and was written into the roadmap directly (commit `f4d3d116`). It is copied back here so
that this plan holds all six.

> 45. **Build the country grid as an experiment, overnight and unattended.** On 21 December the
>     owner agreed the country-grid direction (`docs/superpowers/specs/2026-12-21-country-grid-direction.md`).
>     Asked to settle its open premises before a plan, the owner said: “No, the thing is, the
>     project is not online. We're still brainstorming different ways to reach our main goal. And
>     so I'm going to bed. I want you to build the idea that we wrote as the last note on GitHub.
>     And I want you to do it as a goal, autonomously, because I'm going to go to bed. And you can
>     do everything with Fable if it's easier.” This replaced “nothing is built before I approve
>     the plan” for that build only. Every other rule stood, so nothing that costs the owner was
>     used: no paid key, no Claude run in the app, no mobile data.
>
>     The owner decided none of the note's open premises. Claude set each one so the build could
>     go ahead, and wrote them down as readings to confirm
>     (`docs/superpowers/plans/2026-12-21-country-grid-plan.md`, sections 2 and 2.1). The build
>     is on branch `claude/friendly-carson-0kunff`. It is not merged and not installed. Whether
>     the idea stands is the owner's call after seeing it.

> 46. **Two of Claude's readings for the country grid are confirmed, one is open.** On 22
>     December the owner read the report of the overnight build and said: “I looked at the
>     choices you made for me, and I confirmed choice number 2 and 3, but I don't understand
>     choice number 1.” Choice 2, as it was put to the owner: a tie is heavy when it is a war, an
>     alliance, sanctions, a rivalry, a dispute or broken relations, or when one country supplies
>     20% or more of another's imports of a good. Choice 3: the grid is shown on the News tab of
>     the country sheet, under More, where the approved look already listed it. Choice 1, placing
>     a headline that names no country on its outlet's home country, is not decided. The owner
>     asked for it to be explained first.

> 47. **The outlet rule stays on, and a small model as sorter is to be explored.** After the
>     rule was explained, the owner said on 22 December: “Okay, we can keep the outlet rule on,
>     but I'd like to explore the possibilities of having like small LLM model run through the
>     news once they get fetched to sort them out with no mistakes.” So a headline that names no
>     country, from an outlet that reports on its own country, keeps landing on that country,
>     marked as placed by its outlet. Which model, when it runs and what it may cost are open.
>     Nothing is built for it yet.

> 48. **A small Claude model is added to read the countries. Jev and the code sorter stay.**
>     On 22 December Claude tried Claude's smallest model on the two labelled test sets
>     (`docs/superpowers/plans/2026-12-21-country-grid-plan.md`, section 8) and recommended:
>     that model added for countries, run on the owner's Claude plan the way the digest is run;
>     the code sorter kept as the check; Jev unchanged. The owner asked: “Okay, so if we go with
>     your recommendation, are we dropping Jeff?” Told that Jev stays and keeps its job, the
>     owner said: “Okay, let's add that. Let's go with that recommendation.” What is chosen is
>     the way. How often it runs, who waits, what it reads and its pass marks are not decided
>     (section 9.3 of the plan). It is built only after the owner approves section 9, and it is
>     switched off as built, since each round is a Claude run in the app.

> 49. **The model reader is approved as written, to be built in a new chat.** Asked on 22
>     December “Shall I build it as written, with my three proposals, switched off until you
>     turn it on at your PC?”, the owner said: “Yeah, you can provide me with a prompt. I'll take
>     to a new chat with fresh context to build it as written.” So section 9 of
>     `docs/superpowers/plans/2026-12-21-country-grid-plan.md` is approved, with its three
>     points as proposed: a round at most once an hour and after each Refresh, capped at 30 a
>     day; sorting gives way to a Refresh or a Search; the model reads only what Jev keeps, by
>     headline and outlet name. Its pass marks stand as written and were not gone through one
>     by one. It is built switched off. Turning it on, and the test on the PC, each need the
>     owner's word, since both are Claude runs in the app.

> 50. **The owner confirms the 35 choices Claude had made for the country grid.** On 22 December,
>     after decisions 45 to 49 were copied here, the owner asked Claude to “list down the choices
>     that I have to say yes or no to”. Claude listed 35, numbered, in five groups. It recommended
>     yes to all for now, since each is cheap to change later and the test on the PC will show which
>     ones matter, and named four as deserving the owner's own thought (8, 14, 20 and 21). The owner
>     said: “Yes to all.”
>
>     So each line below is the owner's decision, as it was put to them. They are the rows
>     of sections 2 and 2.1 of `docs/superpowers/plans/2026-12-21-country-grid-plan.md` that
>     decisions 46 to 48 had not settled, the two details of decision 46, the pass marks of section
>     9.5 and the eleven readings of section 9.8. Each can still be changed, and the plan says how.
>     Switching the reader on and the test on the PC were not on the list: each still needs the
>     owner's word (decision 49).
>
>     How news lands:
>
>     1. A headline lands on the country it is about. The outlet rule of decision 47 is the one
>        exception.
>     2. Only a country named in the headline itself counts as “about”. One named only in the short
>        text under it is kept as “mentioned” and shown after.
>     3. One country means news inside a country. Two or more means news between countries. Both are
>        kept and marked.
>     4. With two countries, it lands on both and on every tie on file between them. With no tie on
>        file, the pair is kept as “in the news together”, never shown as a tie.
>     5. With five or more countries, it lands on each country and on any group named, not on every
>        pair.
>     6. Territories and disputed areas have their own cell. Greenland's news is not also filed
>        under Denmark.
>     7. Groups such as NATO, the EU and the UN are ties among their members, not cells. Seas and
>        straits are places of their own.
>     8. Armed groups get no cell and are not attached to a country. A headline naming only an armed
>        group lands nowhere.
>     9. A leader's name counts as naming their country, by full or family name, for five offices.
>        This works only when the saved board is on the machine.
>     10. A region shared by several countries, such as Lake Chad, lands on each of them, marked as
>         shared.
>     11. Inside a cell: newest first, headline matches before mentions, with counts per topic where
>         Jev filed it.
>
>     Ties:
>
>     12. A tie needs a source. No source, no tie.
>     13. The engine always keeps everything. “Heavy ties only” is a filter on top, so nothing is
>         thrown away.
>     14. A headline never changes a tie. Only a change in a source table does. There is no
>         “reported changed” mark.
>     15. A defence pact counts as heavy, like an alliance.
>     16. A supply tie is heavy only if the buyer imports at least 10,000 tonnes of that good a
>         year.
>     17. Supply goods: energy as today. The food builder covers wheat, maize, rice, soybeans,
>         vegetable oils and sugar, plus four kinds of fertiliser. It shows who supplies a country's
>         imports, not how much of its food is imported.
>     18. The starting picture is the tie tables as they stand, plus the board's own ties when a
>         saved board is present. No drafted context lines.
>
>     The record and collecting:
>
>     19. The record starts the first time this build collects. It keeps one line per sorted
>         headline, one file a day on the owner's PC, never on GitHub.
>     20. It is kept without a limit: about 0.4 MB a day, roughly 150 MB a year.
>     21. Collecting stays as it is: only while the app is open and a page asks for news. The plot
>         has gaps when it is closed. A “no” would have meant background collecting, which uses
>         mobile data.
>     22. Every collected list feeds the grid, not only World.
>     23. Stories and the Brief still come only from Refresh. Nothing about them changes.
>
>     The test on the PC:
>
>     24. The pass marks: A 90%, B 85%, C 75%, D 90%, E 70%, S 98%, T 95%. Mark D will likely be
>         missed, because the model places no-country headlines by their outlet, as the outlet rule
>         does on purpose. “Same answer twice at 100%” is replaced by asking once and keeping the
>         answer.
>
>     Small workings of the model reader:
>
>     25. A headline with no answer is sent again up to three more times, then left as the code
>         placed it.
>     26. At first switch-on, the newest 300 are read in three rounds about an hour apart, not all
>         at once.
>     27. The daily cap of 30 counts every run that started, including failed or interrupted ones.
>     28. A round also follows a Refresh that failed or found nothing new.
>     29. A Refresh of the Iran, Israel, US list also triggers a round. It still reads World
>         headlines only.
>     30. If the digest is set to Perplexity, a Refresh does not interrupt a round. A Search still
>         does.
>     31. If the code found a country only in the text under a headline and the model named it from
>         the headline, it shows as “placed by the model”.
>     32. “Read up to” means the start of the last round that kept at least one reading.
>     33. The model is given short ids for each round (H001 to H100).
>     34. When a Refresh interrupts a round, the two overlap for under a second.
>     35. The token count shown for a round includes cache tokens.

**Which rows of this plan decision 50 settles.** Its 35 lines are this plan's own rows, put to the
owner in plain words.

| Lines of decision 50 | Rows of this plan                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 to 5               | Section 2, premises 1 to 4                                                                                                                 |
| 6                    | Premise 6                                                                                                                                  |
| 7 and 8              | Premise 7                                                                                                                                  |
| 9 and 10             | Section 2.1: office holders, and a region shared by several countries                                                                      |
| 11                   | Premise 8                                                                                                                                  |
| 12                   | Premise 9                                                                                                                                  |
| 13                   | Premise 10: the engine holds everything and heavy is a filter                                                                              |
| 14                   | Premise 11                                                                                                                                 |
| 15 and 16            | The two details of choice 2 that decision 46 left open: a defence pact counts with alliances, and the floor of 10,000 tonnes (section 2.1) |
| 17                   | Premise 16, with the fourth kind of fertiliser of section 2.1                                                                              |
| 18                   | Premise 15                                                                                                                                 |
| 19 and 20            | Premise 12                                                                                                                                 |
| 21                   | Premise 13                                                                                                                                 |
| 22                   | Premise 14                                                                                                                                 |
| 23                   | Premise 17                                                                                                                                 |
| 24                   | The pass marks of section 9.5, with its two notes on marks D and F                                                                         |
| 25 to 35             | The eleven readings of section 9.8, in their order                                                                                         |

With decisions 46 (premises 10 and 18), 47 (the outlet rule of section 2.1) and 48 (premise 5),
every row of sections 2 and 2.1 is now the owner's decision. Each can still be changed, and its row
says how.

Not put to the owner as such: the pass marks of section 4, which were for the code sorter's test of
21 December. Marks A to E carry the same levels into section 9.5, which line 24 confirms, and mark
F is replaced there. Still needing the owner's word: switching the reader on, and the test on the
PC (decision 49).

## 7. Where things stand, for the next chat

Written on 2026-12-22 so the work can be picked up in a new chat. Updated later the same day,
after decision 50.

- **Everything is on GitHub**, on two branches. The grid is on `claude/friendly-carson-0kunff`.
  The model reader of section 9 is on `claude/eloquent-faraday-glwki8`, which starts from that
  branch and adds the reader on top, so it holds everything. The chat that built the reader
  could push only to its own branch. Neither is merged or installed, and neither has a pull
  request. `main` is unchanged. **The next chat builds on `claude/eloquent-faraday-glwki8`.**
- **Read first:** this file, then `docs/superpowers/specs/2026-12-21-country-grid-direction.md`.
  The engine is described in `docs/WAR-MONITOR.md` under "Country grid".
- **Decided by the owner:** the build itself (decision 45), what counts as heavy and where the
  grid is shown (decision 46), that the outlet rule stays on (decision 47), the way a model
  is added (decision 48), the piece that adds it (decision 49), and every other choice Claude had
  made for the grid and the reader (decision 50: "Yes to all.").
- **Built on 2026-12-22, switched off:** Claude's smallest model added to read the countries,
  on the owner's Claude plan, with Jev and the code sorter kept (decisions 48 and 49). The
  trial behind it is section 8, the piece is section 9, and what was built is section 9.8. No
  Claude run has been made with it: its tests use a stand-in.
- **Open with the owner:** switching the reader on, and the test on the PC of section 9.5.
  Each needs the owner's word and Claude runs on the owner's plan. Nothing else is open: the
  readings of sections 2, 2.1 and 9.8 and the pass marks of section 9.5 are confirmed (decision
  50, section 6). Each can still be changed.
- **Open in the work:** the sorter missed mark B in both scorings (section 5.3). The model
  reader is the answer chosen for that (decision 48); whether it works on the app's own
  headlines is what the test of section 9.5 settles.
- **Waiting for the PC,** which the owner cannot reach at present: looking at the collected
  headlines (copy `world.json` before opening the app), building the food and fertiliser table,
  installing the branch, reading Codex's log, and now switching the reader on and the test of
  section 9.5.
- **In the roadmap:** decisions 45 to 50, in section 5 of the roadmap on
  `claude/gods-eye-view-refinement-6hykqb`, since 2026-12-22 (section 6).
- **The private look-inside page** is not linked here because it holds headlines. The owner has
  its link.

## 8. A small model as a second reader: a trial

Written on 2026-12-22 and committed before the model read a single headline.

**Why.** The owner wants to explore a small model that reads each headline when it is fetched
and sorts it by country (decision 47). The code sorter put no news on a wrong country in the
second scoring, but it left a third of the landings out. A model that reads for meaning may find
more. It can also put news on a country it is not about, which code almost never did. This trial
measures both, with the pass marks of section 4.

**The reader.** Claude's smallest current model, run as a helper inside the cloud chat in which
this plan is written. It needs no key, no run in the app and nothing on the owner's PC. It is
not Jev, which needs the owner's paid key, and not a model on the owner's PC, which cannot be
reached at present.

**What it is given.** Exactly what each labeller was given: the same written instructions, the
list of 256 cells, and the headlines with the names of their outlets. It sees no labels and
nothing from the code sorter.

**The headlines.** The two sets that are already labelled: the first of 396 headlines and the
second of 389. The two labellers' answers are the key, unchanged. Both sets were looked at while
the code sorter was changed, so they are practice for the code sorter. The model has not been
shown either.

**Two runs.** The model reads each set twice, in two runs that work apart. The first run is the
one scored. The second gives mark F: the share of headlines on which both runs name the same
countries.

**Marks.** The six marks and pass levels of section 4, with "the sorter" read as "the model",
on the same headlines as before: those both labellers keep and agree on. Each set is reported on
its own. For the first set, the headlines from World-list outlets are also reported apart, since
they are nearest to what the app reads.

**Also counted,** from the same answers, with no further reading:

1. code and model together: a country counts when either names it;
2. code first: the model's answer is used only where the code names no country;
3. agreement only: a country counts only when both name it.

These three are for choosing how the two would work together. Picking the best of three after
seeing the numbers flatters it, so a way of combining chosen from this trial needs a fresh test
of its own before it counts.

**A run that fails.** A run that does not give a complete file is run once more with the same
instructions, and the failure is reported.

**Limits, known before the start.** The key was made by Claude labellers and the reader is a
Claude model given the same instructions. That is likely to flatter the reader, compared with a
model from another maker such as Jev. The trial says nothing about Jev or about a model on the
PC. In the app a model would be asked about a few headlines at a time as they arrive, not handed
a file of four hundred. The model knows who leads a country only up to the date its training
stopped. One night of news is one night. A pass here is a reason to test in the app's own
setting. It is not a verdict.

### 8.1 What the trial gave

Run on 2026-12-22, after the section above was committed. All four runs gave a complete file at
the first try. The helper was asked for as Claude's smallest model; which exact version served
the runs was not checked.

**In short.** The small model found nearly every country the labellers found, where the code
sorter found two thirds to nearly nine tenths. It passed marks A, B, C and E on both sets. It missed
marks D and F on both: it put a country on some headlines the key leaves empty, and its two runs
did not always agree. So it is a much better finder than the code, and it is not free of
mistakes.

**Second set** (389 headlines, 98 scored). The code sorter's column is its official second
scoring of section 5.3.

| Mark | What it measures                           | Pass | Code sorter       | Small model        |
| ---- | ------------------------------------------ | ---- | ----------------- | ------------------ |
| A    | Its landings that are also in the key      | 90%  | 100% (70 of 70)   | 96.3% (104 of 108) |
| B    | The key's landings it found                | 85%  | 67.3% (70 of 104) | 100% (104 of 104)  |
| C    | Headlines with exactly the key's countries | 75%  | 65.3% (64 of 98)  | 95.9% (94 of 98)   |
| D    | No-country headlines it also left empty    | 90%  | 100% (10 of 10)   | 70% (7 of 10)      |
| E    | Several-country headlines found in full    | 70%  | 60% (9 of 15)     | 100% (15 of 15)    |
| F    | The same answer when asked twice           | 100% | 100%              | 90.5% (352 of 389) |

**First set** (396 headlines, 136 scored). This set is practice for the code sorter, so its
column here is flattered.

| Mark | Pass | Code sorter        | Small model        | Small model, World-list outlets only (62 scored) |
| ---- | ---- | ------------------ | ------------------ | ------------------------------------------------ |
| A    | 90%  | 99.3% (149 of 150) | 98.3% (169 of 172) | 100% (87 of 87)                                  |
| B    | 85%  | 87.1% (149 of 171) | 98.8% (169 of 171) | 98.9% (87 of 88)                                 |
| C    | 75%  | 83.8% (114 of 136) | 96.3% (131 of 136) | 98.4% (61 of 62)                                 |
| D    | 90%  | 100% (7 of 7)      | 71.4% (5 of 7)     | 100% (1 of 1)                                    |
| E    | 70%  | 86.1% (31 of 36)   | 94.4% (34 of 36)   | 95.7% (22 of 23)                                 |
| F    | 100% | 100%               | 93.2% (369 of 396) | 93.6% (103 of 110)                               |

**What its mistakes were.** Over both sets the model made 280 landings on the scored headlines.
Seven are not in the key, and it left out two that are.

- Five of the seven are headlines that name no country, which the model placed on the country of
  the outlet: an Armenian site's news on Armenia, an Australian paper's on Australia. The
  labellers' rule forbids guessing from the outlet, so the key has them empty. This is the same
  move the outlet rule makes on purpose (decision 47). Four of the five look right in fact. One,
  from a small-town paper, cannot be told.
- Two add Israel to a headline about Gaza or the West Bank that the labellers placed on
  Palestine alone.
- The two it left out are a second country in a headline about two.
- None of the other eight puts news on a country that has nothing to do with it.

Mark D is missed because of the five headlines of the first point.

**Asked twice.** The two runs named different countries on 27 of 396 headlines and on 37 of 389.
Nearly all of these are headlines the labellers would not keep: sport, local news, lifestyle. On
the 234 scored headlines the runs differed on four. Mark F counts every headline, so it is
missed.

**For comparison.** The two labellers, who are larger Claude models, kept 240 headlines in
common and disagreed on the countries of six.

**Code and model side by side.** Counted from the same answers, as written before the trial.

| Way of combining                                  | Set | A    | B    | C    | D    | E    | F    |
| ------------------------------------------------- | --- | ---- | ---- | ---- | ---- | ---- | ---- |
| 1. Together: a country counts if either names it  | 1   | 97.7 | 100  | 97.1 | 71.4 | 100  | 94.9 |
|                                                   | 2   | 96.3 | 100  | 95.9 | 70   | 100  | 94.3 |
| 2. Code first: the model only where code is empty | 1   | 98.2 | 96.5 | 94.1 | 71.4 | 86.1 | 95.5 |
|                                                   | 2   | 97   | 94.2 | 90.8 | 70   | 60   | 94.6 |
| 3. Agreement only: both must name it              | 1   | 100  | 86   | 83.1 | 100  | 83.3 | 98.2 |
|                                                   | 2   | 100  | 67.3 | 65.3 | 100  | 60   | 96.1 |

Adding the code to the model finds almost nothing the model had not found. What the code adds
is a check. Where code and model named the same country, all 217 landings are in the key (147
in the first set, 70 in the second). Of the 63 landings only the model made, 56 are in the key.
So a landing both readers make could be shown as sure, and a landing only the model makes could
be shown as placed by the model. This reading was made after seeing the numbers, so it needs a
fresh test before it counts.

**What this does not show.** The limits written before the start all stand. The reader and the
makers of the key are both Claude models with the same instructions. The headlines are not the
app's own. The model read a file of four hundred at once, not a few at a time. Nothing here is
about Jev or a model on the PC. No way of running a model in the app has been chosen, and
nothing has been built.

## 9. The next piece: a small model reads the countries

Written on 2026-12-22 after the owner chose this way (decision 48). **Approved by the owner the
same day, as written, to be built in a new chat (decision 49). Built the same day, switched off:
section 9.8 says what was built and what was not.** Turning it on and the test on the PC each
need the owner's word.

### 9.1 What changes for you

Today the code sorter alone decides which countries a headline is about. It is rarely wrong and
it leaves a lot out (section 5.3). With this piece, Claude's smallest model also reads the
headlines and names their countries, the way it did in the trial of section 8. The country sheet
then shows more news per country and per tie, and says for each placement who made it:

- **both readers** named the country: shown as sure;
- **the model alone** named it: shown as "placed by the model";
- **the code alone** named it, and the model, having read the headline, did not: shown as
  "placed by the code only".

Jev is unchanged: it still decides keep or set aside and the area. The code sorter is unchanged:
it still places a headline the moment it arrives. The model's reading is added later, in rounds.

### 9.2 How it works

1. **Switched off as built.** A setting, `GRID_READER`, turns it on. Off is the default, so
   installing this piece starts no Claude run. Turning it on is the owner's act.
2. **A round.** While the app is collecting, a round starts when the last one began at least an
   hour ago and there are headlines the model has not read. A round also starts right after a
   Refresh has finished. Nothing runs when the app is not collecting.
3. **What a round reads.** Headlines Jev has kept, or that Jev has not filed (the app already
   treats those as kept). Never one Jev has set aside. Newest first, at most 100 in one round.
   The rest wait for the next round.
4. **What the model is given.** The labellers' rule for countries, word for word as tested, the
   list of 256 cells, and for each headline its id, its headline and the name of its outlet. No
   link, no snippet, no keep question. It answers with a list of codes per headline. The tested
   text is kept in `docs/superpowers/specs/2026-12-22-country-reader-instructions.md`.
5. **How it is run.** The way the digest is run today: Claude Code on the PC, signed in to the
   owner's Claude plan, in restricted mode with no tools, the instructions in a private file and
   the answer held to a fixed shape. The model is Claude Code's `haiku` alias, set by
   `GRID_READER_MODEL`. The shared code in `server/providers/common/` is used as it is.
6. **What is checked.** An answer for a headline that was not sent is dropped. A code that is
   not a cell is dropped. A headline with no answer stays unread and is sent again, three times
   at most.
7. **What is kept.** The reading is added to the forward record next to the code sorter's
   placement, with the time and the model. It is never asked again, so what the sheet shows for
   a headline does not change from one look to the next.
8. **One Claude at a time.** The app lets one Claude run at a time, shared by Refresh and
   Search. A round takes that slot only when it is free. If a Refresh or a Search starts while a
   round is running, the round is stopped at once and gives up the slot. Its headlines wait for
   the next round.
9. **A cap.** At most 30 rounds in a day (`GRID_READER_DAILY_ROUNDS`). When it is first
   switched on, it reads the newest 300 headlines already in the store, in three rounds, and
   nothing older.
10. **What you can see.** The grid's status says whether the reader is on, how many headlines
    wait, when the last round ran, how many it read, how long it took, how many tokens Claude
    Code reported for it, how many rounds ran today, and the last failure in plain words. The
    News tab says up to when the model has read.

### 9.3 What the owner settled

Each was put to the owner as Claude's proposal with its cost. The owner approved the section as
written, with the three proposals (decision 49). The other choices are kept here, since any of
them can still be taken later.

1. **How often a round runs.** Proposal: at most once an hour and after each Refresh, capped at
   30 a day. Cost: each round is a Claude run in the app, on your plan's allowance. Other
   choices: at every fetch, which is a run every 5 to 10 minutes and up to about 140 a day; or
   only after a Refresh, which runs nothing in the background and leaves the model's reading as
   old as your last Refresh.
2. **Who waits.** Proposal: sorting gives way, as in step 8. Cost: the allowance a stopped round
   had used is lost, and it is more to build. The other choice: a round is left to finish, and a
   Refresh pressed during it is told Claude is busy, for up to about a minute.
3. **What it reads.** Proposal: only what Jev keeps, headline and outlet name only, as tested.
   Cost: news Jev sets aside by mistake is never read by the model. Other choices: every
   headline, which is about a quarter more to read and is where the model was least steady; or
   the snippet as well, which was not tested.
4. **The pass marks of section 9.5.** They stand as written in the approved section. They were
   not gone through with the owner one by one at that time. The owner confirmed them later on
   2026-12-22, with the two notes on marks D and F (decision 50, line 24).

### 9.4 What it touches

- New, under `server/providers/news/grid/`: the reader (choosing a round, the instructions, the
  answer's shape, the checks) and its Claude runner, built on `server/providers/common/claude.js`
  and `claude-process.js`.
- `server/providers/common/claude-slot.js`: a claim that can be asked to give way.
- `server/providers/news/grid/record.js` and `index.js`: readings added to the record, and each
  placement marked with who made it.
- `server/providers/news/index.js`: start a round after a collection pass and after a Refresh;
  the reader's status on `/api/news/grid/status`.
- `src/ui/worldNewsTab.js` and its style file: the three marks and the "read up to" line.
- `docs/WAR-MONITOR.md`, the boundary list, and unit tests for each of the above.
- `scripts/score-country-sorter.mjs`: a way to score everything the grid shows, with marks S and
  T, so the test of section 9.5 can be run on the PC. This line was added after the approval. It
  changes nothing in the app.

Size: medium to large, most of a working session. Building it costs the owner nothing. Nothing
in the build calls Claude: the tests use a stand-in.

### 9.5 How it is tested

**Unit tests, with a stand-in for Claude.** A round takes only kept, unread headlines, newest
first, at most 100. A wrong id or code is dropped. A missing answer is retried three times and
no more. A round gives way to a Refresh. The daily cap holds. Off means no run. A reading is
kept across a restart and never asked again. Each placement carries the right mark.

**The test that counts, on the PC.** It needs the app's own collected headlines and Claude runs
in the app, so it is asked for before it is run. A sealed set is drawn by rule from `world.json`.
Two labellers label it apart, by the rule of section 4. The reader is switched on and reads it.
Everything the grid then shows as about a country is scored.

| Mark | What it measures                                                      | Pass |
| ---- | --------------------------------------------------------------------- | ---- |
| A    | Of all placements shown, the share the labellers also made            | 90%  |
| B    | Of all placements the labellers made, the share shown                 | 85%  |
| C    | Headlines whose countries are exactly the labellers'                  | 75%  |
| D    | Headlines the labellers place on no country, that are also left empty | 90%  |
| E    | Headlines about two or more countries with all of them shown          | 70%  |
| S    | Of placements shown as sure, the share the labellers also made        | 98%  |
| T    | Kept headlines on which a second reading by the model names the same  | 95%  |

Marks A to E are those of section 4, unchanged. Two things are said now, before any result:

- **Mark D is likely to be missed.** In the trial the model scored 70% on it, because it placed
  headlines that name no country on their outlet's country. The labellers' rule forbids that and
  the owner's outlet rule does it on purpose (decision 47). If D is missed for that reason
  alone, whether that is acceptable is the owner's call.
- **Mark F of section 4 is replaced.** No model gives the same answer every time, so "the same
  answer when sorted twice" at 100% cannot be passed. The app asks once and keeps the answer,
  which a unit test proves. Mark T measures how much a second asking would have differed.

Also reported, with no pass mark: rounds in a day, headlines per round, seconds per round, and
the tokens Claude Code reports per round, so the owner can judge the cost.

### 9.6 Limits

- **The model's knowledge of who leads a country stops at its training date.** What would lift
  it: handing it today's office holders from the saved board. Not in this piece, because that
  was not tested.
- **Only the World list is read,** as with the grid itself.
- **It needs Claude Code signed in on the PC,** as the digest does. With the digest set to
  Perplexity, the reader still uses Claude Code.
- **Rounds run only while the app is collecting,** which today needs an open page (premise 13).
- **The trial that led here was Claude marking Claude** (section 8). The test of section 9.5 on
  the app's own headlines is what settles whether the piece stays.
- **No view of "sure placements only".** Every placement is shown with its mark. A switch to
  hide the unsure ones is not in this piece.

### 9.7 What it costs you

- **To build:** nothing.
- **To run:** your Claude plan's allowance, per round. By the price list a day of rounds on the
  smallest model is about a tenth of one Refresh on the digest's model. That is an estimate, and
  a plan's allowance is not counted in money, so it is measured on the first day and shown in
  the status.
- **To test on the PC:** the Claude runs of the reader on the test set, and the labelling, which
  runs in a cloud chat.
- **Mobile data:** none beyond opening the app as today.

### 9.8 What was built

Built on 2026-12-22 in a cloud chat, as written in sections 9.1 to 9.7, and committed to branch
`claude/eloquent-faraday-glwki8` (section 7 says why that branch).

**In short.** Every step of section 9.2 is built and has a unit test. The reader is switched
off, and switched off it starts nothing and writes nothing. No Claude run was made: the tests
put a stand-in in Claude's place. The test on the PC of section 9.5 was not run. So the piece
works by its tests and has never read a real headline.

**The steps of section 9.2, and where each is.**

| Step                    | Where                                     | How it was checked                                                                 |
| ----------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------- |
| 1. Switched off         | `grid/reader.js` (`GRID_READER`)          | Off starts no process and writes no file; only the word `on` turns it on           |
| 2. A round              | `grid/reader.js`, `news/index.js`         | Hourly gap, after a Refresh, never when not collecting                             |
| 3. What a round reads   | `grid/reader.js`                          | Kept or unfiled only, never set aside, newest first, 100 at most                   |
| 4. What it is given     | `grid/reader-instructions.js`             | The rule is compared with the tested file, word for word; no link, snippet or keep |
| 5. How it is run        | `grid/reader-claude.js`                   | Run against a stand-in program: restricted, no tools, private file, fixed shape    |
| 6. What is checked      | `grid/reader.js`                          | Wrong id dropped, wrong code dropped, three resends and no more                    |
| 7. What is kept         | `grid/record.js`, `grid/placement.js`     | Kept across a restart, never asked again, each placement carries its mark          |
| 8. One Claude at a time | `common/claude-slot.js`                   | A Refresh and a Search each stop a running round at once                           |
| 9. The cap              | `grid/reader.js`                          | 30 a day holds; first switch-on reads the newest 300 and nothing older             |
| 10. What you can see    | `grid/index.js`, `src/ui/worldNewsTab.js` | Status fields; the three marks and the "read up to" line on the News tab           |

The scoring tool for the PC test (`scripts/score-country-sorter.mjs --grid`) is built too, with
marks S and T. Its way of asking the model a second time starts nothing unless it is told
`--allow-claude-runs`.

**Checks**, run with Node 24 in the cloud chat.

- `npm test`: 7,483 tests, 56 of them new (32 for the reader, 18 for the scoring tool, 6 for
  the News tab). Run in full twice, with the same result both times: 7,481 passed, 1 was
  skipped as before, and 1 failed, which is the test of the next point. Because of that one
  failure the command ends as failed and leaves out its two closing probe files. Those were
  then run on their own, the way the command runs them: 1 of 1 and 13 of 13 passed.
- The one test known to fail on and off, "canceling a Claude Refresh stops the run and releases
  Search admission", was run on its own twelve times on this branch and twelve times on the
  branch before it: it failed 7 times here and 6 times there, each time on clearing its
  temporary folder. It was not changed or skipped.
- `npm run format:check`, `npm run check:boundaries` and `npm run build`: all three passed.

**Readings Claude made while building.** Section 9 left these open. Each was Claude's choice
when it was built. All eleven were put to the owner later on 2026-12-22 and confirmed (decision
50, lines 25 to 35). Each can still be changed.

1. **"Sent again, three times at most"** is read as the first sending and three more: four in
   all. Then the headline stays as the code placed it and is counted as given up. A round that
   failed or was stopped does not count against its headlines.
2. **The first 300** are read in three rounds that keep the ordinary rhythm: an hour apart, or
   sooner after a Refresh. So catching up takes about two hours of collecting. Reading them
   back to back would be one line to change, at the cost of three Claude runs at once.
3. **The daily cap counts every Claude run that was started,** also one that failed or gave
   way. A check that finds Claude Code not signed in starts no run and is not counted.
4. **A round also follows a Refresh that failed or found nothing new.** It does not follow one
   that was turned away, and it does not follow Retry brief.
5. **A Refresh of the other list (Iran, Israel, US) also triggers a round,** as long as the
   World list is collecting. Only World headlines are read, as section 9.6 says.
6. **With the digest set to Perplexity, a Refresh does not stop a round,** because that Refresh
   uses no Claude. A Search still does.
7. **A country the code found only in the text under a headline,** and the model named from
   the headline, is shown as "placed by the model".
8. **"Read up to"** is the start time of the last round that kept at least one reading.
9. **The model is given ids of the round's own** (H001 to H100), not the app's long ones. That
   is fewer tokens and an id it cannot confuse with another round's.
10. **Stopping a round and starting the Refresh overlap for a moment:** the Refresh starts at
    once and the round's Claude process is closed in the same instant, which can take under a
    second to finish.
11. **Cache tokens are counted too.** Claude Code reports part of what it reads as cache tokens,
    and the shared code reads only the other two counts. The reader adds them for its own
    rounds, so a round does not look smaller than it is. The shared code is unchanged.

**Not done, and why.**

- **The test on the PC of section 9.5.** It needs the owner's word, the PC, and Claude runs.
- **Any run with the real model.** So it is not known how long a round of 100 takes, how many
  tokens Claude Code adds of its own, or whether the model keeps to the answer's shape every
  time. A round is given five minutes and an answer it cannot read is a failed round, not a
  wrong reading. What would lift it: one evening switched on, with the status read afterwards.
- **Which model the `haiku` name gives.** It is Claude Code's own short name for the smallest
  model. Which version that is on the PC was not checked; the status shows the model Claude
  Code reports for each round.
- **A look in a real browser.** The News tab's marks and its line were checked by tests on a
  stand-in page, not seen on a screen. Opening the app is about 12 MB of mobile data, which
  was not spent.
- **Windows.** The tests ran on Linux. Stopping a round uses the shared process code that
  Refresh and Search already use on the PC, but the reader itself has not run there.
- **The roadmap.** The chat that built this did not copy decisions 45 to 49 across. A later
  chat did on 2026-12-22, and added decision 50 (section 6).
- **The owner's standing rules on which models plan, build and test.** They are kept in memory
  notes that this cloud chat could not see. The roles written in the repository's
  `.claude/agents` folder were followed in their place.
- **A "sure only" view** and **today's office holders for the model:** left out on purpose, as
  section 9.6 says.

**To switch it on, at the PC.**

1. Install this branch (`claude/eloquent-faraday-glwki8`) where the app runs.
2. Check that Claude Code is signed in: the app's "Data sources and keys" says whether Claude
   is ready. Refresh already needs this.
3. Add one line, `GRID_READER=on`, to the app's settings file: `.env` in the app's folder, or
   `pinokio/ENVIRONMENT` if the app runs under Pinokio. For a careful first day add
   `GRID_READER_DAILY_ROUNDS=5` as well.
4. Restart the app and open it, so the World list collects. The first round starts after the
   first collection pass.
5. To see what it did, open `/api/news/grid/status` on the app's address and read `reader`: on
   or off, how many wait, the last round, today's rounds, tokens, and the last failure.
6. To switch it off, remove the line and restart. What it has read stays in the record.

**What the first day would cost.** No money: each round is a Claude run on the plan's
allowance, the same one Refresh, Search and the owner's own chats draw on. In size, by
estimate and not by measurement:

- A round is about 2,200 tokens of instructions, plus about 50 tokens for each headline sent
  and about 20 for each answer, plus what Claude Code adds and what the model spends thinking,
  which are not known until a round has run.
- The first day is the 300 waiting headlines and the day's new ones, about 300 more at most,
  going by the roughly 900 the World list holds over three days: about 600 headlines, in at
  most 30 rounds. That is in the order of 100,000
  to 150,000 tokens read and 15,000 to 70,000 written.
- By Anthropic's price list of 10 December 2026, on the current smallest model (10 US cents a
  million tokens read, 50 written), that is what 2 to 5 US cents would buy. One World Refresh
  on the digest's model is about 20 cents by the same list. So a full first day is about a
  tenth to a quarter of one Refresh. If the `haiku` name on the PC still gives the older small
  model, which is priced ten times higher, it is about one to two and a half Refreshes.
- With the cap set to 5 rounds, the first day is at most 500 headlines in 5 runs.
- After the first rounds the status shows the real tokens, and the price Claude Code itself
  reports for each round, so the estimate can be dropped.
