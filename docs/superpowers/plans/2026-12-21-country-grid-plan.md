# The country grid: plan, premises and test marks for the overnight build

Date: 2026-12-21. Status: written by Claude at the start of an unattended build. The owner had
gone to bed. Nothing in sections 2 and 3 is the owner's decision. Each line there is Claude's
reading, chosen so the build could go ahead, and each says how to change it.

Sections 1 to 4 stand as they were committed before any result existed. Added at the end of the
build: section 2.1 (where the build departed from the first readings), section 5 (results) and
section 6 (the text for the roadmap).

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

The table above is left as it was first committed. Six readings changed while building. Each is
still Claude's reading, to confirm.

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

Empty when this plan was first committed. Filled in after the build.

## 6. For the roadmap, section 5

The roadmap lives on branch `claude/gods-eye-view-refinement-6hykqb`, and this session may push
only to its own branch. So the decision is written here, in the roadmap's own style, to be copied
across. Only one thing was decided by the owner on 21 December after the direction note. The rest
is Claude's reading and is listed as such.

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

Not for the roadmap until the owner has said so, each a reading of Claude's: every row of
section 2, the six changes of section 2.1, the pass marks of section 4, and what counts as a
heavy tie.
