# Commercial engine handoff for Global Eye View

**Implementation on this branch** · See the [explorer guide](COMMERCIAL-EXPLORER.md) for setup and the [checkpoint log](COMMERCIAL-PROGRESS.md) for verification. The original research handoff follows.

**Start here.** A user selecting Egypt and Russia should be able to ask what each country buys, what each stands to lose if trade stops, and which recent events could affect those flows. A useful answer shows the product, direction, scale, alternatives, year, source and uncertainty. Keep observed trade, inferred exposure and reported events distinguishable.

**Status at handoff.** Research and design only. No engine change ships with this note. The baseline is [b1ae0d79](https://github.com/krybaby7/gods-eye-view/commit/b1ae0d7967d5dbad8bd78268a23fc9713856616f) on `claude/eloquent-faraday-glwki8`. At the time of review, `main` lacked the country grid. Check current refs and newer decisions before starting. Use a branch containing the grid.

Read the [country grid plan](superpowers/plans/2026-12-21-country-grid-plan.md) sections 6 and 7 for the confirmed decisions, the [direction](superpowers/specs/2026-12-21-country-grid-direction.md) and the [engine description](WAR-MONITOR.md#country-grid). The strategic rules below are proposals to evaluate. They do not supersede those decisions.

## First task — separate commercial flows from map routes

The existing Heavy ties only filter includes a supply tie when its stored share is **at least 20%** of the buyer's imports of that good and the buyer imports **at least 10,000 tonnes of the good per year across all suppliers**. Both settings can vary by request. Preserve this baseline for comparison. Everything retains all available ties. Filtering changes the visible ties, never the news. A headline cannot create or modify a structural tie.

The [energy model](../scripts/world-energy-model.mjs) builds maritime routes and keeps selected rows for display, including the top 12 by importer and by supplier across products. The [grid loader](../server/providers/news/grid/ties.js) uses precomputed `totals` when present and otherwise sums retained rows per buyer and product. The energy file has `importTonnes` and row-level `denominators.all`, but lacks that `totals` map. The fallback can inflate shares. It also misses suppliers completely, and a sea shipment can cover only part of a bilateral flow. Substituting a better denominator alone leaves both issues unresolved.

Build a separate annual table of complete bilateral merchandise flows from BACI. Keep the existing energy model for routes and chokepoints. Compute totals before filtering, rounding, omitting small suppliers or trimming for display. Index locally by country, pair, product and year. Avoid sending the entire trade file to the browser. Preserve the source amounts and flag missing or modelled quantities. Avoid counting the same flow twice when moving from existing energy and food tables. Distinguish absent source data from zero trade.

## Reproduce the 2024 comparison

Use [CEPII BACI](https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37), HS 2022 revision, release V202601 updated 30 January 2026. [Download the archive](https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_HS22_V202601.zip) and read `BACI_HS22_Y2024_V202601.csv` with the accompanying country and product dictionaries. The downloaded ZIP had SHA-256 `376f9b4cda53710a580f347b9bae69c5fb16911d0ae19b50896c109bd5dfb1f7`. The existing builders expect a specific cache filename. Check the archive version and cache convention before running them. Keep raw archives outside Git.

BACI reconciles bilateral reports from UN Comtrade. The [Etalab Open Licence 2.0](https://www.etalab.gouv.fr/wp-content/uploads/2018/11/open-licence.pdf) allows reuse with source and latest update attribution. Label derived estimates. [OEC's FAQ](https://oec.world/en/support/faq) identifies BACI as its historical source. Use CEPII directly. The annual data cannot establish current inventories or live disruptions.

1. Read year, exporter, importer, six-digit HS code, value in thousands of current USD and quantity in tonnes. Preserve leading zeroes. Match the existing [energy builder](../scripts/build-world-energy-model.mjs) and [quantity screening](../scripts/world-trade-quantities.mjs), including country mapping, positive values, no self-trade, and estimates from weighted median unit prices. Keep raw and screened amounts separate.
2. For this comparison only, group HS 2701 as coal, 2709 as crude, 2710 as refined products and 271111 as LNG. Aggregate across transport modes by supplier, buyer and product. Include all suppliers in the buyer total. Check against `importTonnes` in [the bundled model](../public/world/curated/energy-dependencies.json).
3. Compare the existing stored-share logic, including four significant digits, with unrounded full-flow shares under the same inclusive 20% and 10,000-tonne thresholds. Limit both sets of displayed ties to pairs in the [World Board registry](../server/providers/world/registry.js). Count directed supplier–buyer–product combinations, not unique country pairs.

| Result from the independent comparison | Count |
| --- | ---: |
| Heavy energy ties from the current grid | 569 |
| Heavy energy ties from complete flows | 629 |
| Leave Heavy | 99 |
| Enter Heavy | 159 |
| Changed classifications | 258 |

These are version-specific comparison targets. They measure differences in inputs under the existing rule, not the performance of the proposed rules below. Of the 159 entering ties, 158 had no corresponding grid route row. US LNG supplied to India is a useful regression case. In 2024, 4.635 million tonnes divided by 22.834 million retained tonnes gives 20.30%. Using the full 26.952 million tonnes gives 17.20%, below the threshold.

## What the pair view should explain

For each flow from seller S to buyer B, compute two different shares for the same period, good and unit.

- **Buyer exposure** divides S to B by all B imports of the good.
- **Seller exposure** divides S to B by all S exports of the good.
- **National economic weight** divides the flow's value by B's total merchandise imports or S's total merchandise exports respectively. Also show the weight of the whole product and the whole trading partner. Keep these measures separate.

For Russian wheat going to Egypt in 2024 (HS 1001), the comparison found roughly **$3.06 billion**. Russia supplied **58.76%** of Egypt's wheat imports by value. Egypt bought **33.75%** of Russia's wheat exports by value. The corresponding volume estimates are **54.82%** and **28.45%**. Almost all of this bilateral tonnage was estimated from value. Show that caveat prominently. None of these figures measures Egypt's share of domestic consumption supplied by Russia.

Use physical units for comparable bulk goods and value for financial exposure. A universal tonne threshold makes little sense for electronics or medicines. Preserve both measures where useful. Report missing denominators as unknown. Avoid summing overlapping product groups or equating transshipment with production origin.

## Proposed Heavy ties design to test

Ask what interruption would mean for each side. Start with an explainable product classification and document country-specific evidence. Wheat can matter for a buyer's food security and a seller's export income for different reasons. A low-cost component may be indispensable to a local industry.

Evaluate partner share, country-specific criticality, economic weight, alternatives, domestic reliance and trends over comparable years. For concentration, sum squared supplier shares (HHI) and show meaningful alternatives. Historical suppliers do not prove spare capacity, substitutability or feasible transport. Use production and consumption balances such as FAOSTAT or energy balances before claiming domestic vulnerability. Distinguish one-off transactions from persistent or emerging dependencies.

The following are **candidate settings for calibration**, with independent reasons a tie might qualify. Keep the current rule available for comparison.

| Reason | Candidate condition |
| --- | --- |
| Essential supply | Critical good, at least 20% supplier share and meaningful domestic exposure |
| Extreme concentration | At least 50% share of an economically meaningful good |
| Difficult replacement | At least 10% of a critical good, limited alternatives and substantial domestic reliance |
| Customer dependence | Buyer takes at least 20% of a product worth at least 1% of the seller's merchandise exports |
| Major partner | Partner represents at least 5% of the country's merchandise imports or exports |
| Large individual flow | One product from or to one partner represents at least 1% of national merchandise imports or exports |
| Indispensable input | Sourced evidence of critical use and limited substitutes, even at low weight or cost |

Define materiality by product family and country before adopting these rules. Test small economies, re-export hubs, tiny denominators, high-value light products and missing quantities. A large percentage alone cannot establish criticality. Record why a rule fired, units, numerator, denominator, period, evidence and confidence. Treat insufficient evidence as potential exposure. Keep severity (critical, strategic, significant, ordinary) separate from confidence. A possible initial Heavy view includes critical and strategic ties.

Show one connection per country pair with the strongest qualifying reason visible, then expand by product and direction. Indicate which side is exposed. Keep indirect effects distinct from direct reporting. A Russian wheat export restriction could be relevant to Egypt even when the headline omits Egypt. A Russian vehicle regulation should not propagate through a wheat tie. Match the event, product and direction before suggesting exposure. Preserve source links and state what remains unknown. The full network remains available to the relevance engine regardless of display mode.

## Suggested delivery order and checks

1. Reproduce the energy comparison with a repeatable local command and small offline tests. Test exact thresholds, rounding, missing partners, land flows and incomplete route lists. Explain deviations from the pinned reference before changing defaults.
2. Build a complete commercial data source, starting with the four energy groups and wheat. Validate the Russia–Egypt example in both directions, then expand to other HS products. Keep annual builds reproducible and raw data out of routine tests.
3. Compare the current and proposed rules side by side. Review gained and lost ties, concentration, data coverage and examples across different economies. Resolve which metrics and thresholds to adopt before making the proposed rules the default.
4. Add the pair explanation, then enrich with domestic balances and product-aware news relevance. Preserve the existing non-commercial filters, news placement and reader settings.

Useful entry points include [modes](../server/providers/news/grid/modes.js), [grid queries](../server/providers/news/grid/index.js), [headline placement](../server/providers/news/grid/landing.js), [food and fertiliser builder](../scripts/build-world-supply-model.mjs) and [country News tab](../src/ui/worldNewsTab.js). The food builder exists but its generated table was absent at the baseline. Begin verification with the repository's supported Node version and the relevant tests.

```sh
node --test src/data/newsGrid.test.mjs src/data/newsGridSupply.test.mjs src/ui/worldNewsTab.test.mjs
```
