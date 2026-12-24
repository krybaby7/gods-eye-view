# Annual merchandise trade for the World Board

The commercial view reads a local SQLite snapshot. It keeps the whole country-to-country customs record for the release and asks the server for selected slices. The globe still uses the existing maritime model for route geometry. A shipment without a drawn route contributes to commercial totals. Opening a trade view never fetches BACI or rebuilds a database.

## Build and check a private local copy

Use the repository's supported Node version. These commands run from the checkout root. The database needs several gigabytes of disk space, including temporary space during indexing. Keep the data outside the checkout and the web server's file roots. The archive is roughly 301 MB. Download once and reuse it for the [domestic evidence](COMMERCIAL-BALANCES.md) builder.

```sh
mkdir -p ../gev-commercial-data
data="$(cd ../gev-commercial-data && pwd)"
curl -fLsS -o "$data/baci.zip" https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_HS22_V202601.zip
node scripts/commerce/build-trade.mjs --archive "$data/baci.zip" --out "$data/trade-v202601.sqlite"
export GEV_TRADE_DB="$data/trade-v202601.sqlite"
node scripts/commerce/audit-trade.mjs --db "$GEV_TRADE_DB"
```

Run the audit with `--changes "$data/energy-changes.csv"` for a CSV of changed classifications. Choose a fresh path for the database and any CSV output. The builder checks the published input used by this project against a pinned digest, verifies the ZIP entries and constructs a separate temporary database. It links the finished file at the requested path without replacing an existing file. The target directory must support local hard links. A forced shutdown can leave a uniquely named temporary file ending in `.building` and a SQLite journal. Leave an active build alone. After an interrupted run, only its temporary files need removal.

Start or restart the app in the same shell with `GEV_TRADE_DB` set. Open the board with `?commerce=1` and select a country and open **More › Trade**. For the opt-in hypothetical event examples use `?commerce=demo`. The demo can also use a small attributed wheat example when the full database is absent. In that case worldwide queries remain unavailable.

For an offline check without external data, run the fixture tests.

```sh
node --test server/providers/news/grid/commerce/trade.test.mjs
```

## Source and scope

- **CEPII BACI**, HS 2022 revision, release V202601, updated 30 January 2026. [Catalogue, attribution and methodology](https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37). Gaulier and Zignago (2010), _BACI: International Trade Database at the Product-Level_. [Etalab Open Licence 2.0](https://www.etalab.gouv.fr/wp-content/uploads/2018/11/open-licence.pdf). Figures and groupings in Global Eye View are derived from this source.
- Archive SHA-256 `376f9b4cda53710a580f347b9bae69c5fb16911d0ae19b50896c109bd5dfb1f7`. A different archive calls for a separately reviewed version. Keep earlier files if comparing revisions. A provider correction to a past year differs from a change in trade between years.
- The source reconciles customs declarations. The direction is exporter to importer. Merchandise values can include re-exports. They cannot establish ultimate origin, physical routes, available stock or substitute capacity. Services are outside the series.
- Each release contains calendar-year flows, six-digit HS product codes, country dictionaries, current USD values and reported weights where available. Use the same HS revision across 2022–24. Preserve leading zeroes. A four-digit heading groups its six-digit children exactly once. Labels use short reader names or a shared prefix from the children's descriptions. When no prefix fits, the heading number identifies the group. Search by a six-digit code for its source description.
- Country mappings use the archive dictionary and the same 490 → TWN proxy as the energy and food builders. BACI's 490 is “Other Asia, nes”. A TWN result therefore has a geographical qualification. Customs territories and World Board records have different coverage. Retain out-of-board partners in totals, even where a user cannot open a country sheet.

## Measurements

Each row of `flows` is keyed by year, supplier, buyer and six-digit code inside one versioned snapshot. The builder converts BACI's thousands of current USD to integer dollars. It stores the raw tonnes separately from a modelled replacement. For the existing staple food, fertiliser and energy product families the [shared method](../scripts/world-trade-quantities.mjs) uses the annual tonne-weighted median unit value for the individual six-digit product. For missing weights, or unit values below one third of that median, it divides the line's value by the median. For other products missing weights stay unknown. If any weight in a sum is unavailable after screening, that total and shares relying on it remain unknown. `knownTonnes` sums only original supplied weights, including any later replaced by the screening method. Inspect `suppliedLines`, `lines`, `estimated`, `importEstimated` and `exportEstimated` before interpreting a physical share.

For a given year and product, divide one supplier's sales to one buyer by that buyer's total purchases from abroad to get import share. Divide the same flow by that supplier's sales to all foreign customers to get export share. The value and weight calculations use their own denominators. A buyer's dietary consumption or a supplier's economic loss requires separate evidence.

The market HHI is the sum of squared partner shares by value on the 0–1 scale. Aggregate all lines in a heading per partner before squaring. The shares for the largest partners use all trades in the market, including amounts below any display threshold. A high HHI identifies concentration. It does not demonstrate that alternative suppliers cannot help.

For example, 2024 recorded Russian wheat exports to Egypt reached $3.057 billion, or 58.76% of Egypt's wheat imports and 33.75% of Russia's wheat exports by value. Of three contributing bilateral product lines only one supplied its weight (2.455 tonnes). The modelled total of about 9.084 million tonnes depends almost entirely on unit value estimates. Keep those shares separate from [national food balances](COMMERCIAL-BALANCES.md).

## Storage and queries

The ingest job streams one year at a time. It holds the small subset of commodities that require quantity estimation in memory. An ordered scan aggregates bilateral merchandise totals in `partners` and country-level import and export totals, weights and HHI by heading in `markets`. Separate buyer and supplier indexes on `flows` support both directions. The server opens the snapshot read-only with Node's built-in SQLite interface. No additional database service runs.

[The reader](../server/providers/news/grid/commerce/trade.js) provides the country, pair, product market, directional flow, search and metadata queries. A year selects the focal observation. History includes each available year on the same release. Gaps mean no recorded positive flow in the relevant data. Product drill-down uses complete partner lists before trimming to the requested display count. The country and pair rankings group by heading. Specific product queries accept four or six digits. Market data is independent of map selection or news placement.

The audit compares the original grid's stored shares against full flows across four matched energy groups. It checks the separate route model's import totals, recalculates both wheat shares and HHI, and checks reverse-direction citrus and a six-digit integrated circuit flow. Coverage includes partners outside the map for denominators. The comparison counts only ties with both endpoints in the World Board. Use the separate [strategy comparison](../scripts/commerce/compare-strategy.mjs) to study proposed value-based screens. The energy audit isolates changes in inputs and rounding under the existing Heavy rule.

## Results on HS22 V202601

A full build on Node 24.22.3 took 24 minutes 51 seconds with other work running on a shared Linux machine limited to four CPU cores and 16 GiB of RAM. Peak resident memory was about 820 MiB. The indexed file occupied 2,890,801,152 bytes. The release included 5,609 six-digit product definitions and 226 trading economies. BES, CCK, CXR and TKL were outside the board registry.

| Year | Observations | Missing original weights | Modelled weights | Of which replaced an outlier |
| ---- | -----------: | -----------------------: | ---------------: | ---------------------------: |
| 2022 |   11,007,862 |                  331,670 |            2,241 |                        1,435 |
| 2023 |   11,641,922 |                  412,531 |            2,549 |                        1,384 |
| 2024 |   11,250,411 |                  364,215 |            2,170 |                        1,098 |

All 664 comparable annual energy totals agreed within 0.000001 tonnes. Of 569 existing Heavy energy ties, 99 dropped below the filter and 159 entered, producing 629 qualifying ties. The route rows omitted 158 of those entrants entirely. For example, the US share of India's 2024 LNG imports by weight fell from the stored 20.30% to 17.20% using all recorded suppliers. This audit leaves the displayed Heavy filter in place.

Each reader uses a 32 MiB SQLite page cache target. In an alternating comparison under load, the median of 13 repeat lookups for all headings fell from 166 to 120 ms for Russia to Egypt and 503 to 365 ms for China to the US. Both configurations returned identical records. The cache reuses database pages within a connection. It does not store the server's answers.

The audit prints elapsed milliseconds for one first call and ten repeats per query. It opens the local database once and does not clear the operating system's file cache. The following measurements came from a separate run during a production build, browser rendering and the test suite. They show performance under contention. Opening the reader took 881 ms. These are local query times and exclude the HTTP service and browser.

| Query                         | First call (ms) | Median repeat (ms) | Slowest repeat (ms) |
| ----------------------------- | --------------: | -----------------: | ------------------: |
| Egypt country summary         |             151 |                 61 |                 155 |
| Russia to Egypt, 368 headings |             280 |                347 |                 659 |
| China to US, 1,165 headings   |             307 |                645 |               1,085 |
| Russian wheat to Egypt        |             175 |                 68 |                 281 |
| Product search for wheat      |              48 |                  8 |                  14 |
| Egyptian wheat market         |               4 |                  8 |                  39 |

The SQLite calls run synchronously. A large pair can briefly block other requests on the local server. Measure again on the target machine before planning for concurrent users. If blocking becomes material, move queries to a worker before adding more indexes or a second database.
