# Why a trade relationship might matter

The opt-in Trade view asks three separate questions. How large is the trade? How much does each side rely on this partner? What evidence connects this product to an important domestic use? The answers can point in different directions. A thin market can have a single supplier and a very small trade value.

For a walkthrough, see [the Trade explorer](COMMERCIAL-EXPLORER.md). For the data and startup instructions, read [annual trade](COMMERCIAL-TRADE.md) and [domestic evidence](COMMERCIAL-BALANCES.md). For the product direction, see [Product vision](PRODUCT-VISION.md).

## Rehearse an event

Open the board with `?commerce=demo`. The five events are hypothetical and dated 1 February 2026. Their trade baseline is 2024. The example uses a small, dated extract when the local source is absent. Start from the headline or from Egypt. Compare these outcomes.

| Hypothetical report | What the reader can conclude |
| --- | --- |
| Egypt and Russia sign a wheat agreement | A direct bilateral report names both parties. No restriction follows from signing an agreement. |
| Russia introduces restrictions on wheat exports | Egypt was a buyer. Buyers might need to seek other suppliers if their purchases are covered. |
| Russia changes vehicle regulations | That statement offers no evidence about wheat. |
| Russia exempts Egypt | An existing relationship can remain significant even if a particular restriction does not apply. |
| Russia restricts wheat exports, with domestic evidence withheld for this exercise | The commercial link remains visible. The size of a shortage is unknown. |

In 2024 Russia supplied 58.76% of Egypt's recorded wheat and meslin imports **by value**, and Egypt bought 33.75% of Russia's exports of that product by value. The project estimated nearly all the bilateral tonnage. FAO's estimate of wheat's share of available dietary calories in Egypt (33%) concerns a broader domestic basket. Multiplying the two shares would mix incompatible measures.

## Inspect the strategic screen

With both local datasets installed, open the board with `?commerce=1`, select a country, open **Trade** and choose a trading partner. Pick **Strategic candidates**. Under **Adjust strategic criteria**, choose a reason or change a threshold, then apply the settings. The view can show all traded headings or only those flagged for review. A match means a reader has a reason to investigate. The rules do not establish criticality, a shortage or a causal effect. Changes apply to the request and leave the grid's existing Everything and Heavy modes intact.

Each candidate concerns one seller, buyer, product definition and calendar year. The amount is the same on both sides. The buyer denominator covers imports of that product from every supplier. The seller denominator covers exports to every customer. National weights use total merchandise imports or exports, in the corresponding direction. Keep HS4 headings separate from their HS6 parts.

| Reason | Initial experiment |
| --- | --- |
| National scale | The bilateral product flow reaches 1% of either country's merchandise imports or exports in the relevant direction. This can capture a large exposure for a small economy. |
| Supplier reliance | The seller supplies at least 20% by value. The buyer's annual product imports reach $1m and 0.1% of national merchandise imports. |
| Customer reliance | The customer buys at least 20% by value. Annual product exports reach $1m and 1% of merchandise exports for the seller. This higher weight screens for material export receipts. |
| Essential use to review | The supplier conditions hold and the same year's domestic food or energy family reaches 10% of available dietary calories or energy use. Its self-sufficiency ratio is below 100%. Only a four-digit heading can qualify. Wider family evidence cannot by itself establish dependence on a specific grade. |
| Replacement constraint | A reviewed source documents a constraint for this exact year, product, direction and exposed party. No such records ship with BACI. A missing record leaves feasibility unknown. |
| Rising reliance | The product clears the same dollar and weight floors as the relevant supplier or customer rule. Its partner share rises twice across three consecutive years by at least 10 percentage points in total. No interpolation or future years are used. |

The independently configurable 5% major-partner test applies to all merchandise in one direction. It can flag a pair without promoting every individual product. Eligible reasons combine by union, so a flow that qualifies three ways still counts once. The national scale setting also controls the seller's product-weight floor. The thresholds are hypotheses. The absolute $1m market floor can miss smaller economies and inexpensive essential inputs. The separate replacement rule leaves room for specific documented exceptions.

The evidence tags distinguish trade values, source or estimated weight and domestic context. Missing information should prompt follow-up. A high HHI or one historical customer alone cannot establish that alternatives are infeasible. In particular, past partners may face common route, capacity, quality, certification, sanctions or contracting limits.

## Try a disruption

For a bilateral amount V over a year and a hypothetical interrupted fraction f from 0 to 1, gross exposure is f × V. The buyer's share of annual product imports at stake equals f × supplier share. The seller's share of product export receipts at stake equals f × customer share. At a 25% interruption, the wheat example gives about $764m of gross annual trade, 14.69% of Egypt's wheat import value and 8.44% of Russia's wheat export value.

The service also gives the proportional increase required of remaining partners if they alone filled the gap, f × share / (1 − share). For a full interruption, past suppliers would need to increase deliveries by value by roughly 142% and past customers would need to absorb about 51% more. The ratio is undefined if no other trade remains. These are one-year calculations at unchanged prices and product mix, before any adjustment. They say nothing about how quickly anyone can adapt, potential net losses or volumes actually delivered.

## How a report qualifies

The commerce reader looks at up to 500 locally retained reports from the grid's seven-day window. It never starts a collection or paid model call. It reads the existing country placements, leaving the stored record, pair relationships and Heavy setting untouched. Reports filed away and placements based solely on the outlet or a passing mention cannot trigger an exposure.

- Starting from Today, a report with one product and up to two main countries can lead to their eight largest customers and suppliers of that product, plus a named counterpart. Smaller partners can check their country view.
- An explicit product agreement between two named countries produces a direct report. The grid's two-to-four main-country rule still applies.
- A seller restricting exports may affect an existing buyer. A buyer restricting imports may affect an existing seller. The service requires a positive measured flow and a matching product and policy direction. The country view checks incoming supply and outgoing sales. A flow view checks policies from both sides of that particular trade.
- A dated, applicable exemption or repeal withholds earlier and same-day potential exposure in that direction for this pair and product. A later restriction can qualify again. The original reports remain available. The match operates only on the reports in the selected local window. In the absence of a unique policy identifier, distinct measures covering the same product can be conflated.
- Measures that are withdrawn, future, expired or unverified by date cannot support a new exposure. The additional policy-age guard defaults to 30 days for reports without a stated end date. Trade observations from a later year than the report or more than two calendar years before assessment are withheld. This is a retrospective reading using the loaded release. It does not recreate the information available on the publication date.
- The evaluator can also accept reviewed records with explicit ISO3 actor, HS product, action, covered destinations, exemptions and dates. The ordinary grid supplies text and placements. No human review of live policy scope is implied.

Headline recognition deliberately accepts a small set of explicit English forms. For example, “India bans rice exports” can qualify. A general warning about grain, an unrecognised qualifier, unsupported wording or a non-English headline can be missed. A product name alone only selects candidates. The final match checks the statement. An empty view offers no assurance of safety.

| Supported products in headlines | HS codes |
| --- | --- |
| Wheat, maize, rice, soybeans | 1001, 1005, 1006, 1201 |
| Citrus, oranges, potatoes | 0805, 080510, 0701 |
| Palm and soybean oil | 1511, 1507 |
| Coal, crude oil, refined petroleum, LNG | 2701, 2709, 2710, 271111 |
| Nitrogen, phosphate, potash and mixed fertilisers | 3102, 3103, 3104, 3105 |
| Integrated circuits | 8542 |

**Transport design check.** An official port closure establishes a reported action and a location. A dated route model could identify cargoes that may normally transit that port. Existing alternative routes do not demonstrate available capacity. A delayed shipment requires separate evidence. The commercial reader stops before this additional link.

## Reproduce the comparison

Use the databases described in the setup documents and run from the repository root.

```sh
node --test server/providers/news/grid/commerce/{strategy,strategyComparison,relevance,service}.test.mjs
node scripts/commerce/compare-strategy.mjs --db "$GEV_TRADE_DB" --balances "$GEV_BALANCES_FILE"
```

Add `--details` for the changed relationships. The [trade audit](../scripts/commerce/audit-trade.mjs) checks the effect of changing inputs. The [strategy comparison](../scripts/commerce/compare-strategy.mjs) then holds the annual trade inputs constant and changes only the rules. Both endpoints must be represented by the World Board. All counterparties remain in the denominators. Each entry counts a supplier, buyer and product once for coal (2701), crude oil (2709), refined products (2710) or LNG (271111).

The comparison also tests three pairs in both directions at the same four-digit resolution as the explorer. Here the simpler comparator is a supplier with at least 20% of the buyer’s product imports by **value** alone. Heavy uses physical weight and a 10,000-tonne national import floor. Each comparator answers a different question.

## What changed in the full data

These calculations use [CEPII BACI](https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37) HS22 V202601, updated 30 January 2026, with [FAOSTAT and EIA balances](COMMERCIAL-BALANCES.md). They describe the behaviour of the rules. We have no independent set of human judgements establishing which links are critical.

### Four energy products

The separate [trade audit](COMMERCIAL-TRADE.md) moves 2024 Heavy from 569 to 629 by correcting route-based inputs. The table starts **after** that correction, with complete annual flows on both sides of the comparison. Each row compares two rules in one year. “Entered” and “left” refer to the change in rules.

| Year | Flows | Heavy | Experimental | Retained | Entered | Left | At 10% | At 50% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2022 | 12,872 | 632 | 1,235 | 560 | 675 | 72 | 1,539 | 1,069 |
| 2023 | 13,744 | 657 | 1,204 | 552 | 652 | 105 | 1,502 | 1,017 |
| 2024 | 12,886 | 629 | 1,217 | 523 | 694 | 106 | 1,484 | 1,069 |

The last two columns vary only the experimental partner-share threshold from 20% to 10% or 50%. In 2024, overlapping reasons identified 899 flows for scale, 550 for supplier reliance, 255 for customer reliance, 344 for essential use review and 207 for rising reliance. The release has enough history to assess rising reliance only in 2024. No verified replacement constraints were loaded. In 126 flows the buyer lacked a matching balance. Of the 12,886 flows, 439 included an estimated or revised weight.

**How much does scale change the result?** In 2024, 410 of the 1,217 candidates qualified on scale alone. Of those, 14 were already Heavy and 396 were new. Disabling only this reason while preserving the same market floors leaves **807 candidates**. They retain 509 of the 629 complete Heavy flows, add 298 and omit 120. This suggests offering scale separately when reviewing strategic supply. Both configurations remain experimental.

Two changes deserve review before setting any defaults.

- **Saudi Arabia → China, crude oil.** China bought 25.64% of Saudi crude exports by value. Saudi Arabia supplied 15.05% of Chinese crude imports by value. The $47.91bn flow enters on national scale and the seller's exposure to its customer. A buyer-only test misses the seller's stake.
- **Colombia → Mexico, coal.** Colombia supplied 95.44% of Mexico's coal imports by value. Coal accounted for only 0.084% of Mexican merchandise imports, below the 0.1% floor. The $454m link leaves the screen. A national floor can hide sector-specific reliance. Review actual industrial uses and substitution evidence before treating this omission as desirable.

### Six directions across three pairs

Here we compare the explorer's experimental settings against a simple 20% import-value screen, at HS4 in 2024.

| Seller → buyer | Traded headings | Share alone | Experimental | Retained | Entered | Left |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Russia → Egypt | 368 | 24 | 10 | 8 | 2 | 16 |
| Egypt → Russia | 172 | 9 | 1 | 1 | 0 | 8 |
| China → US | 1,165 | 332 | 44 | 44 | 0 | 288 |
| US → China | 1,150 | 153 | 17 | 15 | 2 | 138 |
| Fiji → Kiribati | 432 | 203 | 14 | 14 | 0 | 189 |
| Kiribati → Fiji | 18 | 2 | 0 | 0 | 0 | 2 |

Two Russian exports to Egypt entered on rising reliance alone, pipe fittings (7307) and fertilisers (3105). Egyptian citrus qualified for supplier reliance in Russia. Potatoes did not, despite a 55.44% share, because they represented 0.043% of Russia's national import value. An empty shortlist for Kiribati → Fiji should prompt scrutiny of small economies and the dollar floor. The underlying 18 headings remain available.

### Cases to revisit when testing changes

- **Tiny markets.** At six digits, the $106 prepared-crab flow (160510) from Egypt to Russia represented 100% on both sides. It triggered no reason. A documented replacement barrier could qualify a low-cost input independently.
- **Different degrees of concentration.** Egypt's wheat supplier HHI was 0.393 and Russia's wheat customer HHI was 0.148. In comparison, China's crude supplier HHI was 0.109. Concentration is useful context alongside each partner's share.
- **Lightweight goods.** BACI area 490, used as a proxy for Taiwan, supplied 27.85% of US integrated circuit imports by value (8542, $10.17bn). The total weight of US imports is incomplete. Both supplier reliance and seller scale qualify by value. For its 854231 subset, rising reliance also qualifies. The subset is included in 8542 and must never be added to it.
- **Different value and weight shares.** US LNG supplied 15.70% of India's imports by value and 17.20% by weight. Neither comparison selects it. Canadian potash fertilisers supplied 26.17% of Brazil's imports by value and qualify for supplier reliance. Local farm exposure needs separate evidence.

## Inspect the changed ties offline

After [building both data files](COMMERCIAL-EXPLORER.md), generate a standalone HTML report at a new path. This takes the same two comparisons used above and includes only the changed 2024 energy ties. The report builder requires EIA balances, verifies the energy denominators and refuses to overwrite an existing file.

```sh
node scripts/commerce/energy-review.mjs --db "$GEV_TRADE_DB" \
  --balances "$GEV_BALANCES_FILE" --out ../Energy-review.html
```

Open the resulting file in a browser. The first view holds Heavy fixed and compares the displayed route rows with complete flows. Try US LNG sold to India. The second view holds complete flows fixed and compares Heavy with the strategic experiment. Try Saudi crude sold to China. Search by country, pair or code, then filter by product and direction of change. The counts above the table always describe the whole comparison. The two sets of changes can overlap.
