# Domestic evidence for commercial relationships

An importer can depend heavily on a single supplier for a product it barely uses. The commercial view therefore looks up the buyer’s national food or fuel balance separately from bilateral customs statistics. Each observation has a year, country, product family, source version and units. Coverage varies by source and year.

The project can run without these files. Outside the explicitly selected wheat demonstration, a gap stays unknown. The server reads a local JSON file with the 2022–2024 observations and looks up one country, product and year at a time. It makes no requests to FAO or EIA. The browser never needs the full input archives.

## Build locally

Run from the repository root with Python 3.10 or later and the project's supported Node version. These commands use an ignored folder. The first three downloads are only needed if the files are absent. Reuse the commerce builder’s BACI archive for country codes when available.

```sh
mkdir -p .gev-cache/balances
cache="$PWD/.gev-cache/balances"

curl -fLsS -o "$cache/food.zip" 'https://bulks-faostat.fao.org/production/FoodBalanceSheets_E_All_Data_%28Normalized%29.zip'
curl -fLsS -o "$cache/intl.zip" 'https://www.eia.gov/opendata/bulk/INTL.zip'
curl -fLsS -o "$cache/baci.zip" 'https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_HS22_V202601.zip'

python3 -B scripts/balances/build.py --food "$cache/food.zip" --baci "$cache/baci.zip" \
  --energy "$cache/intl.zip" --out "$cache/balances.json"
node scripts/balances/audit.mjs "$cache/balances.json"
export GEV_BALANCES_FILE="$cache/balances.json"
```

Start or restart the local server in the same shell with the commercial database configured through `GEV_TRADE_DB`. The food and energy inputs are independently optional. The food file requires the BACI country dictionary. The acquisition date in the FAO credit defaults to the food archive file’s UTC modification date. Pass `--food-accessed YYYY-MM-DD` to correct it when copying an older download.

The builder reads the ZIPs directly. It keeps raw values in source units and records archive hashes and release evidence. FAO series use the normalized CSV’s archive date. EIA series retain their individual last-updated dates. The version in the energy summary is the most recent date among selected series. Archive URLs can serve newer releases. Compare hashes and inspect revisions before comparing results across runs. Keep raw archives and generated data outside version control.

Offline tests use small inputs and require no downloads.

```sh
python3 -B scripts/balances/test_build.py
node --test server/providers/news/grid/commerce/balances.test.mjs
```

## How to read the measures

The [crosswalk](../scripts/balances/build.py) associates a customs code with a national product family. An exact six-digit match takes precedence over the four-digit heading. The same family may appear on several product rows. Never add the same family’s share across those rows. The [reader](../server/providers/news/grid/commerce/balances.js) returns shares as fractions and rejects nonpositive denominators. It preserves zero measurements and leaves unavailable inputs missing. There is no fallback to another year.

### Food

The source is FAOSTAT Food Balances. The 34 mapped food groups include cereals, vegetable oils, fruit, meat and other foods. The country mapping uses M49 codes and the CEPII BACI dictionary with explicit exceptions. Mainland China is used for CHN. The aggregate for China is excluded to avoid counting it alongside its components.

- Available calorie share equals the food’s kcal per person per day divided by the grand total (element 664, total item 2901). This indicates dietary availability. It cannot measure actual intake, nutritional outcomes or regional access.
- [Conventional self-sufficiency](https://www.fao.org/4/x9892e/x9892e04.htm) equals production divided by production plus imports minus exports (elements 5511, 5611 and 5911, in thousand tonnes). A net exporter can exceed 100%. Missing trade entries remain unknown.
- Domestic supply (5301) includes stock variation (5072). Actual inventories and the time required to replace lost imports remain unknown.
- FAO flags include I for imputed, E for estimated, L for missing, A for official and X for external. The reader labels figures with imputed or estimated inputs.

In Egypt in 2024, wheat and products (2511) contributed an estimated 1,054.57 of 3,193.72 available kcal per person per day, or **33.02%**. The conventional ratio was **44.69%** from 9,437 / (9,437 + 13,430 − 1,749). All three quantities were imputed. The balance before stock changes was 21,118 thousand tonnes. After subtracting a 2,547 thousand tonne stock change, FAO reported 18,571 thousand tonnes of domestic supply. The corresponding ratio for Russia was 167.57%.

BACI HS 1001 covers wheat and meslin on a customs basis. FAO balances include processed products on a different basis. FAO’s 13.43 million tonnes of imports differ from the modelled BACI quantity of 16.57 million tonnes. Keep the estimates distinct. Do not multiply the bilateral import share by the dietary share or a domestic reliance ratio.

### Energy

The source is the U.S. Energy Information Administration’s international annual series. The fuel group includes all delivery routes. The calculation uses quadrillion Btu throughout, including the denominator.

| Customs products | EIA national balance |
| --- | --- |
| HS 2701 | Coal (4411) |
| HS 271111 and 271121 | Natural gas (4413), including both liquefied and gaseous supplies |
| HS 2709 and 2710 | Petroleum and other liquids (4415) |

The complete 2711 heading also contains other gases, so it receives no gas balance. The EIA lookup uses series `INTL.<fuel>-<activity>-<area>-QBTU.A` with activity 1 for production and 2 for consumption. Country total energy consumption uses 44-2. Non-numeric source markers stay in the flags and yield missing values. EIA series that use a different unit, scope or copyright declaration cannot enter these calculations.

Energy share equals national consumption of a fuel family divided by national total energy consumption. Energy self-sufficiency here equals national fuel production divided by consumption. It is a broad indicator with different inputs from the food measure. For example, Egyptian natural gas supplied 50.81% of total energy consumption in 2024. National production equalled 79.76% of gas consumption. Neither figure isolates LNG or proves the feasibility of substitution.

## Verified reference release

The audit counted 20,210 country, family and year records over 2022–2024. A record can be partial. Areas include separately reported territories and reflect source coverage before the World Board limits which places are selectable.

| 2024 family | Areas | Records | Usable consumption or calorie share | Usable self-sufficiency | Both |
| --- | ---: | ---: | ---: | ---: | ---: |
| Food | 181 | 6,075 | 5,841 | 2,831 | 2,756 |
| Energy | 219 | 652 | 638 | 468 | 468 |

| Input | Version evidence | SHA-256 |
| --- | --- | --- |
| FAOSTAT | 2026-12-15 archive member | `6ffba564f0959fceb6218bb5b173cb010a6f84c8313a25270510fb64b480b16b` |
| EIA | 2026-03-11 series update | `cad34382f994e332b1d9ee49c0a64c014ddf794ed43b9ff78260e7267095595a` |
| CEPII BACI | HS22 V202601 | `376f9b4cda53710a580f347b9bae69c5fb16911d0ae19b50896c109bd5dfb1f7` |

## Attribution and limitations

FAO. 2026. FAOSTAT: Food Balances (2010–). [Accessed on 24 December 2026]. <https://www.fao.org/faostat/en/#data/FBS> Licence: CC-BY-4.0. Calculations by Global Eye View. [FAO database terms](https://www.fao.org/contact-us/terms/db-terms-of-use/en/) include third-party exceptions, restrict promotional use and prohibit any suggestion of endorsement. Check dataset conditions again before any redistribution.

Source: U.S. Energy Information Administration (March 2026). [International energy statistics](https://www.eia.gov/opendata/browser/international). Calculations by Global Eye View. The selected series identify EIA as their source and carry no separate copyright notice. See [EIA’s reuse policy](https://www.eia.gov/about/copyrights_reuse.php).

Country dictionary adapted from [CEPII BACI](https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37), HS22 V202601 updated 30 January 2026, Etalab Open Licence 2.0.
