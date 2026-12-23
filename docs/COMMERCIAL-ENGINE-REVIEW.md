# Global Eye View | Commercial intelligence review

23 December 2026 · Research for discussion · No policy or implementation change

**Recommendation.** Keep the approved grid intact. Establish a complete record of the merchandise flows available from the source. Test the existing Heavy rule on that record before changing the rule. Give a reader separate answers to “How much trade?”, “Who relies on whom?”, “What does this good support here?” and “How hard would it be to replace?” Show evidence quality for each answer.

## Where to resume

Read the [handoff](COMMERCIAL-ENGINE.md), [direction](superpowers/specs/2026-12-21-country-grid-direction.md), [plan, especially sections 6–7](superpowers/plans/2026-12-21-country-grid-plan.md), [grid description](WAR-MONITOR.md#country-grid) and [decisions 45–50](https://github.com/krybaby7/gods-eye-view/blob/f4d3d1165f7093c38390b303923fbafd8dbd0912/docs/superpowers/plans/2026-11-11-board-first-roadmap.md). Recheck refs before building.

- Reviewed [c4c84bbb](https://github.com/krybaby7/gods-eye-view/commit/c4c84bbb0ea28b4ac6cf961a5575771f567c72ad) on `claude/eloquent-faraday-glwki8`, 19 commits ahead of `main` at `5970e38a`, zero behind. The last commit added the handoff to `b1ae0d79`. The grid and optional reader are on this lineage.
- Preserve the 256 World Board cells, including separate territories and disputed areas, groups as ties, sourced relationships, the existing News tab, both modes, non-commercial rules, outlet fallback, Jev and on-demand collection. A news item cannot change a standing tie. Keep the local forward record private. The optional model reader stays off. Enabling or live-testing it still needs owner approval.
- Historical trade can predate the grid. Keep the date of trade, the release date, when we obtained it and when an event was reported. Never imply the app knew a revision earlier or collected news while closed.

## Findings from the checkout and source data

On Node 24.22.3, `node --test src/data/newsGrid*.test.mjs src/ui/worldNewsTab.test.mjs` passed 114 tests. This was a targeted run with no live reader or private history. Without a saved board or locally built food file the checkout loaded 2,948 current ties, including 2,736 energy rows. Egypt and Russia shared just one loaded tie, Russian coal going to Egypt. This describes the bundled tables.

### Why Heavy changes

The [energy model](../scripts/world-energy-model.mjs) infers maritime routes, handles land separately and selects rows for display, including the top 12 per buyer and per seller across goods. [The grid](../server/providers/news/grid/ties.js) looks for `totals`, then falls back to summing the selected rows. The energy file instead provides `importTonnes` and row denominators. Some bilateral volumes are only partly on the sea. A denominator fix alone cannot recover missing partners or land volumes.

I compared the actual [Heavy filter](../server/providers/news/grid/modes.js) with the same inclusive 20% supplier share and 10,000 tonnes of annual buyer imports across all suppliers. Unit of count is one directed supplier, buyer and product combination in 2024.

| Test | Result |
| --- | ---: |
| Current Heavy energy ties | 569 |
| Heavy on full screened flows, four energy groups | 629 |
| Retained in both | 470 |
| Left Heavy | 99 |
| Entered Heavy | 159 |
| Of those entering, missing from the original rows | 158 |

All 664 buyer and product totals matched the energy file within 0.000001 tonnes. The one entrant with an existing row was Russian crude to China. US LNG to India falls from 20.30% to 17.20% when the same 4.635 million tonnes are divided by 26.952 million instead of 22.834 million. The 258 differences reflect changes in inputs and precision. They do not validate any proposed definition of strategic importance.

The [food and fertiliser builder](../scripts/build-world-supply-model.mjs) covers six food groups and four fertiliser groups. It already totals before trimming. Running it outside the checkout on the same ZIP gave 11,805 rows and 2,045 buyer and product totals. Its default 0.5% display floor omitted another 21,924 supplier, buyer and product combinations. Preserve those in the underlying record.

### Egypt and Russia as a test case

**Derived from reconciled values.** BACI HS22 V202601, calendar 2024, current US dollars, all recorded merchandise. This excludes services and gives no measure of profits, domestic value added or GDP at risk.

| Flow | Value | Share of buyer's imports | Share of seller's exports |
| --- | ---: | ---: | ---: |
| Russia → Egypt, all goods | $6.007bn | 6.06% | 1.60% |
| Egypt → Russia, all goods | $606.8m | 0.30% | 1.14% |
| Russia → Egypt, wheat and meslin (1001) | $3.057bn | 58.76% of wheat | 33.75% of wheat |
| Egypt → Russia, citrus (0805) | $262.2m | 24.86% of citrus | 19.18% of citrus |

Wheat alone accounted for 3.08% of all Egypt's merchandise imports and 0.82% of Russia's merchandise exports. Russia also sent $596m of semi-finished iron or non-alloy steel (7207). The grouping changes the answer. Egypt supplied 54.24% of Russia's orange imports (080510) versus 24.86% of all citrus by value. Show the product definition alongside every share.

| Wheat by value | 2022 | 2023 | 2024 |
| --- | ---: | ---: | ---: |
| Russia's share of Egypt's wheat imports | 42.23% | 63.46% | 58.76% |
| Egypt's share of Russia's wheat exports | 25.67% | 22.62% | 33.75% |

In 2024, Egypt's other suppliers included Ukraine (18.35%) and Romania (9.30%). Russia's other customers included Türkiye (12.45%) and Saudi Arabia (6.46%). The supplier HHI for Egypt was 0.393 and the customer HHI for Russia was 0.148, using value shares on a 0–1 scale. Suppliers can also face common regional disruptions.

**Modelled quantities.** The [screening method](../scripts/world-trade-quantities.mjs) gives 9.084 million tonnes, or 54.82% of Egyptian wheat imports and 28.45% of Russian wheat exports. Only 2.455 tonnes have a quantity in the bilateral source rows. The two missing weights include $3.038bn under 100119 alone. About 79% of Egypt's total screened wheat import tonnage was estimated or re-estimated. Suppress precise physical dependence claims when coverage is this poor. Never present these figures as Russia's share of Egyptian consumption.

**Independent domestic context.** FAO estimates 1,054.57 of Egypt's 3,193.72 available kcal per person per day came from wheat and products in 2024, about 33%. This supports a food security rationale. It measures food availability, not actual intake. Using [FAO's conventional self-sufficiency ratio](https://www.fao.org/4/x9892e/x9892e04.htm), production divided by production plus imports minus exports, yields 44.7% for Egypt and 167.6% for Russia. The inputs in thousand tonnes are 9,437, 13,430, 1,749 and 82,612, 267, 33,578 respectively. FAO flags these inputs as imputed. A ratio above 100% is possible for a net exporter. It does not guarantee every grade or region is covered.

The Egyptian balance before stock changes is 21.118 million tonnes. FAO's domestic supply after stock changes is 18.571 million. Its imports of wheat and products are 13.430 million versus 16.571 million modelled for BACI 1001. Reconcile product scope, processing, weight estimates, stocks, timing and re-exports before combining them. Do not multiply the two sources' percentages.

**Illustrative stress test.** If 25% of the annual bilateral wheat flow were interrupted at unchanged 2024 unit values and mix, about $764m of gross trade would need replacing or redirecting. This is 14.69% of Egypt's wheat import bill and 8.44% of Russia's wheat export receipts before adaptation. It gives neither a shortage forecast nor a net loss. A full loss would require Egypt's other suppliers collectively to increase sales to Egypt by 142% over their prior value if they alone filled the gap at unchanged prices. Other Russian customers would need to absorb about 51% more. Neither calculation measures available capacity.

## Proposed decision framework

These are research proposals. Decisions 45–50 remain in force.

1. **Measure the trade.** For exporter S, importer B, product P and period T, divide the same flow by B's imports of P and by S's exports of P. Also divide the flow, total product and whole partner values separately by national merchandise totals in the corresponding direction. Display current dollars and comparable units separately. Use a ratio of sums for a multi-year share. Flag price changes, new trade, persistence and revisions.
2. **Establish the local consequence.** Define critical functions by country, product, use, role and time period. Examples include dietary energy, fuel for electricity generation, fertiliser nutrient needs, a qualified industrial input and export earnings. Record the evidence, source, date, review status and expiry. A general list identifies candidates. A high local share of calories or a documented bottleneck supports a specific claim. Seller income requires seller evidence. Treat fiscal or employment effects as unknown until independently supported.
3. **Assess resilience.** Sum squared partner shares for supplier and customer HHI and report the largest partners. Compare own concentration with world export or import concentration. For the loss of a specific partner, show the remaining sources, past switching, required increase over remaining trade, and how much of other countries' traded supply or demand would be needed. If none remains, mark the ratio undefined. Separate past partners, possible new partners and verified feasible alternatives. Check grades, certification, season, spare capacity, contracts, sanctions, shipping routes, common chokepoints and time to switch. Replacing a supplier and replacing a product are different questions.
4. **Estimate vulnerability only for an explicit shock and horizon.** For a buyer, estimate disrupted physical deliveries less feasible additional imports, usable inventory draw, additional domestic output and validated substitutions over the same period. Floor the gap at zero, divide by comparable domestic needs and avoid counting any buffer twice. Distinguish an uncovered quantity from a price shock. For sellers estimate volume that cannot be redirected and possible discounts. Without evidence on the buffers, show gross exposure and what would be required to offset it. Reserve estimates of wider losses for a separately validated model.
5. **Qualify each claim.** Show source versus project estimates, missing and replaced quantity fractions in numerator and denominator, geography proxies, classification fit, vintage and conflicting evidence. Allow unknown, stale and contested. High stakes with weak evidence deserve review. Never lower the potential stakes just because the evidence is thin.

### Test the filters before deciding

Keep the handoff's 5% partner and 1% flow rules as candidates for commercial scale. The proposed 20% customer share of a product worth at least 1% of national exports is a useful earnings screen. A large partner should qualify at pair level only. Test the 10%, 20% and 50% product thresholds as exposure screens. Avoid adding share and HHI as independent votes for criticality. The same dominant supplier increases both.

Across the 1,018 directed six-digit rows for this pair, a hypothetical 20% **value share alone** selects 126 supplier exposures. At 10% it selects 189 and at 50% it selects 65. Of the 126, 47 are in products with less than $1m of recorded buyer imports. One case is $106 of prepared crab (160510) from Egypt to Russia, 100% of each side's recorded product trade in that direction. The $1m cutoff is diagnostic only. Require a material country use or economic stake for priority, with a sourced exception for irreplaceable low-cost inputs.

Compare three runs on the same population. A uses the shipped grid. B keeps its thresholds with full flows. C tests proposed reasons against B. Record the effect of rounding, input coverage and rule changes separately. Compare at a common product level before adding new goods. Review additions, losses and near misses across small states, hubs, large producers, isolated buyers and light industrial inputs. Preselect cases and have reviewers judge the reasons without seeing the rule. Measure missed essential ties, false alarms, unknown rates, country coverage and stability across years and revisions. Hold out countries and years before selecting defaults.

Suggested reader labels are **major trade**, **concentrated supply**, **reliance on a customer**, **essential local use** and **limited replacement options**. Show the exposed side and the evidence for each. Use one expandable pair with both directions. A user may include several reasons in a view. Do not assign an overall critical label by taking the maximum share.

## Proposed architecture and sequence

1. **Reproduction first.** Turn the audit below into a local comparison command and small offline fixtures after approval. Include incomplete route rows, land flows, unknown partners, source gaps, leading zeroes, near-threshold rounding and exact equality. Leave the current grid as the comparison.
2. **Annual trade record.** Ingest all available HS6 lines for denominator integrity. Keep source release, HS revision, year, exporter, importer and product as the unique observation key. Preserve source codes and values. Store screened weights, methods and quality separately. Map customs territories to cells with dated mappings. Retain unresolved trade in totals with an explicit residual. A missing line means no positive flow recorded, with coverage assessed separately. Use versioned non-overlapping product mappings for sums. Other overlapping uses are labels.
3. **Serve the existing globe.** Benchmark a local analytical store, for example Parquet queried with DuckDB offline and indexed SQLite summaries for the existing Node server. A single store is preferable if it meets performance needs. Measure cold start, memory, disk, rebuild and pair latency on ordinary hardware. At 11,250,411 source rows in 2024, avoid instantiating a grid tie per raw observation. Give the grid compact summaries and query detail by pair, direction, year and product with pagination. Keep the route layer as linked evidence. Use one authoritative commercial source per covered observation, with explicit legacy fallback and no addition of duplicate rows.
4. **Explain before ranking.** Begin with the four energy groups and wheat, with citrus as a reverse-direction check. Add the other confirmed foods and fertilisers, then a lightweight manufactured input. Include the domestic balance pilot here. Each explanation should expose the numerator, denominator, year, unit, reason, source and caveats. Publish immutable snapshots and changes in measures. [Current tie tracking](../server/providers/news/grid/index.js) compares IDs and cannot detect a share changing on a persistent tie. Distinguish a revised estimate from a new economic development.
5. **Test proposed reasons in parallel with approved modes.** Preserve Everything and Heavy, news visibility and non-commercial settings. Run calibration and explicit disruption cases. Decide separately on defaults and on which vulnerability claims have adequate evidence.
6. **Connect events.** Keep direct placements and inferred relevance separate. [Landing](../server/providers/news/grid/landing.js) generates pairs for two to four main countries. The current cell and pair queries also inspect main-country co-occurrence, which can surface five-country lists and duplicate a story across unrelated products. Test this discrepancy against the approved rule. Preserve original records. Classify action, actor role, affected product, scope, effective dates and exemptions. Match the full network independently of display filters. A Russian wheat restriction could suggest Egyptian exposure, a car regulation should not. Show the reasoning path and source, deduplicate, expire and retract suggestions. Never treat outlet location alone as evidence of a policy action. Validate false links and missed links on separately labelled events before wider propagation.

## Sources and reproducibility

- [OEC FAQ](https://oec.world/en/support/faq) confirms the source for historical country trade. Borrow the ability to move between country, pair, product and time. [Harvard Atlas](https://atlas.hks.harvard.edu/glossary) explains export specialization and related capabilities. Neither specialization nor product proximity demonstrates short-run substitution.
- [European Commission, section 2.2](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:52021SC0352) combines concentration, foreign sourcing and a domestic production proxy. EU internal trade does not have a direct national counterpart. Exports can reflect re-exporting. [Australia's Productivity Commission](https://www.pc.gov.au/inquiries-and-research/supply-chains/report/) separately tests essential uses and alternatives on both sides. [OECD ICIO and TiVA](https://www.oecd.org/en/topics/sub-issues/trade-in-value-added.html) can later support industry-level indirect exposure, subject to coverage and reuse checks. Avoid assigning an industry average to an individual HS6 transaction.
- [CEPII BACI](https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37), Gaulier and Zignago (2010), HS22 V202601. Catalogue updated 30 January 2026. Archive readme dated 22 January. [Etalab 2.0](https://www.etalab.gouv.fr/wp-content/uploads/2018/11/open-licence.pdf) permits commercial reuse with attribution and update date. Identify project transformations. The [methodology](https://www.cepii.fr/DATA_DOWNLOAD/baci/doc/baci_webpage.html) explains FOB reconciliation, revisions and proxy geography. The [route source](../public/world/sources.json) has separate redistribution considerations.
- [Pinned ZIP](https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_HS22_V202601.zip) SHA-256 `376f9b4cda53710a580f347b9bae69c5fb16911d0ae19b50896c109bd5dfb1f7`. The builders' cache filename beginning `854c4773` is a different identifier. Read the supplied dictionaries. Keep HS codes as text, use positive non-self flows, multiply values by 1,000 for dollars. Sum all suppliers and destinations before filtering. For the energy audit follow the existing importer check and 490 → TWN proxy, screen by six-digit code and year with the tonne-weighted median price, estimate missing quantities and replace weights implying prices below one third of that median. Sum 2701, 2709, 2710 and 271111 separately across modes. Restrict displayed endpoints to the board registry. Compare unrounded results with stored grid shares at four significant digits. Exclude pipeline gas only for this comparison. Keep 2022–24 on one HS22 release. For longer history consider one HS92 series from 1995 with documented breaks. Do not splice incompatible revisions.
- FAO. 2026. [FAOSTAT Food Balances (2010–)](https://www.fao.org/faostat/en/#data/FBS). Accessed 23 December 2026. Licence CC BY 4.0, subject to [database terms and third-party exceptions](https://www.fao.org/contact-us/terms/db-terms-of-use/en/). [Normalized data ZIP](https://bulks-faostat.fao.org/production/FoodBalanceSheets_E_All_Data_%28Normalized%29.zip) SHA-256 `6ffba564f0959fceb6218bb5b173cb010a6f84c8313a25270510fb64b480b16b`. Items 2511 and 2901, year 2024. Calculations here are independent. Check conditions including promotional use before release.
- Investigate [EIA international data](https://www.eia.gov/opendata/browser/international) and [reuse terms](https://www.eia.gov/about/copyrights_reuse.php) for energy balances, USDA PSD for marketing-year grain checks, USGS for mineral production, national supply-use tables for domestic industries and official trade notices for policy dates. Check dataset rights, units, country scope, release lag and revision policy before redistribution. No paid feed or model is required for the first comparison.

**Pending owner discussion.** Confirm whether to test separate commercial, critical-use and vulnerability filters, how to display high-stakes cases with weak evidence, and which disruption horizon to investigate first. No new default, storage choice or automated inference has been approved.
