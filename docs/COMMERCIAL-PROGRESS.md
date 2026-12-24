# Commercial intelligence · implementation checkpoints

Work on `codex/commercial-intelligence` builds on the country grid at `e7a561cb`. See the [product vision](PRODUCT-VISION.md), [commercial handoff](COMMERCIAL-ENGINE.md) and [independent review](https://github.com/krybaby7/gods-eye-view/blob/6fd90894980cf6c4b3309fa805957bfbdce14225/docs/COMMERCIAL-ENGINE-REVIEW.md).

## Scope and verification plan

The Egypt–Russia wheat example tests the experience early. Completion also requires exploration across countries and products. The existing Everything and Heavy modes, news placements and route displays must remain available. Keep the demo outside live reporting. Experimental rules need reasons and evidence, including conditions that would invalidate an inference.

| Milestone | Check before delivery |
| --- | --- |
| Common evidence | Keep country IDs, roles, dates, data versions, units, estimates, uncertainty and revisions separate. |
| World trade | Build and query 2022–24 BACI HS22 without trimming the source to visible routes. Report coverage, memory, size and query times. |
| Domestic context | Document scope, provenance and missing values for food and energy. Verify Egyptian wheat evidence without multiplying incompatible shares. |
| Country and pair | Show both directions, national weight, individual goods, concentration, historical suppliers and annual changes. |
| Strategic filters | Explain experimental inclusion, compare against the established supply rule and test small markets and high-value light goods. |
| Events and scenarios | Test direct, potential, irrelevant, exempted, stale and incomplete cases. Explain conditional disruption separately from observed outcomes. |
| Globe and sheet | Follow a story to a country, start independently from the country, inspect evidence and explore a different pair. |
| Delivery | Check offline tests, boundaries, build, browser behavior, clean checkout and reproducibility. Document gaps and steps to rebuild local data. |

## Checkpoint log

- **Baseline.** Isolated worktree from the grid branch. On Node 24, all 40 tests in `src/data/newsGrid.test.mjs`, `src/data/newsGridSupply.test.mjs` and `src/ui/worldNewsTab.test.mjs` passed before application edits. Data acquisition and analysis are independent of route selection. Do not commit source archives or generated databases.
- **Interpretation and scenarios.** Added opt-in value screens, conditional gross exposure and conservative one-step relevance. The two rule suites passed 21 tests without a network request. The tests include an explicit Egypt exemption and a vehicle rule unrelated to wheat. No default mode was changed.
- **Trade and domestic data.** Added the local database builder, trade queries and food and energy balances. Eleven Node tests and four Python tests passed. The first wheat build reproduced Russia’s 58.76% share of Egyptian import value and Egypt’s 33.75% share of Russian export value. The independent FAO calculation gives 33.02% of available dietary calories and 44.69% self-sufficiency. These measures have different scopes. Worldwide ingestion and measurements are still in progress.
- **Integrated read API.** Added `GET /api/news/grid/commerce` with country, partner, market, product search, flow and status views. The dated wheat example works in isolation without a database. Added safeguards for conflicting reports. All 83 tests across commerce, grid, supply and the News tab passed. The balance audit checked 20,210 records.
- **Two-way discovery.** The country view now checks for import restrictions by customers as well as export restrictions by suppliers. A later exemption supersedes the corresponding warning. The pair view uses one indexed lookup for the reverse total. The extended commerce suite passed 46 tests, including preservation of small suppliers absent from displayed routes.
- **Opt-in explorer.** The country sheet, pair and product views and a single globe connection are wired behind `?commerce=1` and `?commerce=demo`. Three UI unit checks passed. A separate Chromium controller check with a partial wheat database and simulated country selection passed the five examples, both entry points, filtering, search and opt-out. The dev-server example endpoint returned the expected shares. Full rendered-globe and worldwide browser checks are still pending.
- **Start with a saved headline.** Added a bounded, on-demand check in Today for ordinary explorer mode. The service and relevance suites passed 22 tests. In a separate offline Chromium check, selecting a fixture report opened Egypt’s wheat flow with the correct import share and no rehearsal controls. No live records were changed.
