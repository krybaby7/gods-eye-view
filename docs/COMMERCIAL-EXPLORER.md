# Explore how trade connects two countries

The Trade tab adds evidence to the existing World Board. It answers three questions for a selected product. How much did each side rely on the other? How important was that product locally? Which reports might affect the connection? This is one part of the [broader product vision](PRODUCT-VISION.md).

## Try the example first

On Node 24, run `npm ci` and `npm run dev -- --host 127.0.0.1`. Add `?commerce=demo&welcome=0` to the local app URL. Leave the World Board enabled.

1. Under Today, select **Russia introduces restrictions on wheat exports**. The event is hypothetical. Follow the link to Egypt, or start at **Why might Egypt be affected?**.
2. Compare the shares. In 2024 Russia supplied 58.76% of Egyptian wheat imports by value. Egypt bought 33.75% of Russia’s wheat exports by value. Neither figure describes how much bread Egypt would lose.
3. Choose **Show both countries on the globe**. The line joins the countries’ label points. Framing tries north up first and can turn the view to keep the line clear of floating controls. Its geometry says nothing about the actual shipment path.
4. Read the domestic evidence. A broader FAO wheat category supplied about 33% of Egypt’s available calories. The 44.7% self-sufficiency estimate uses production divided by production plus imports less exports. Do not multiply these figures by customs shares. The available tonnes for this pair are almost entirely modelled.
5. Try the agreement, exemption, missing domestic evidence and unrelated vehicle rule. Open the disruption scenario to vary the fraction interrupted. At 25%, about $764 million of annual trade would be exposed at unchanged prices and product mix. Inventories, contractual protection, alternate deliveries and actual consequences remain unknown.

This example includes a small attributed extract. It never enters the news archive. The URL without a commerce option leaves the original interface and filters in place.

## Build the worldwide explorer

From the checkout root, use Node 24 with npm dependencies installed, Python 3.10 or newer, curl and several GB of free disk. Keep the data directory outside the checkout. Download each archive once. The trade builder checks the exact release and refuses to replace an existing database.

```sh
mkdir -p ../gev-commercial-data
data="$(cd ../gev-commercial-data && pwd)"
curl -fLsS -o "$data/baci.zip" 'https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_HS22_V202601.zip'
curl -fLsS -o "$data/food.zip" 'https://bulks-faostat.fao.org/production/FoodBalanceSheets_E_All_Data_%28Normalized%29.zip'
curl -fLsS -o "$data/intl.zip" 'https://www.eia.gov/opendata/bulk/INTL.zip'

export GEV_TRADE_DB="$data/trade-v202601.sqlite"
export GEV_BALANCES_FILE="$data/balances.json"
node scripts/commerce/build-trade.mjs --archive "$data/baci.zip" --out "$GEV_TRADE_DB"
python3 -B scripts/balances/build.py --food "$data/food.zip" --baci "$data/baci.zip" \
  --energy "$data/intl.zip" --out "$GEV_BALANCES_FILE"

node scripts/commerce/audit-trade.mjs --db "$GEV_TRADE_DB"
node scripts/balances/audit.mjs "$GEV_BALANCES_FILE"
node scripts/commerce/verify-explorer.mjs
node scripts/commerce/compare-strategy.mjs --db "$GEV_TRADE_DB" --balances "$GEV_BALANCES_FILE"
npm run dev -- --host 127.0.0.1
```

Start the server in the shell that has both exported variables. Keep earlier snapshots for comparison before rebuilding a new version. Restart the server to change data versions. If domestic balances are unavailable, omit that build and variable. Measured trade remains usable. Read the [trade](COMMERCIAL-TRADE.md) and [domestic evidence](COMMERCIAL-BALANCES.md) notes for sources, versions, attribution, mappings, estimates and exclusions.

## Explore a country, pair or product

Open the local URL with `?commerce=1&welcome=0`. Select a country and open **More › Trade**. Try Egypt and select Russia as a partner. Reverse the direction to see what Russia bought from Egypt. Choose a year to compare 2022, 2023 and 2024. Annual comparisons use current US dollars. A price change can move a share even if the tonnage is unchanged.

Country and pair rankings use four-digit HS headings. In a country’s product search, enter a heading such as `1001` for wheat or a six-digit code such as `271111` for liquefied natural gas. The broader heading `2711` includes other petroleum gases. Opening a market shows suppliers and customers, including small recorded flows. An entry outside board coverage remains in totals. Select a partner to see evidence for the individual flow.

Choose **Strategic candidates** on a pair to filter the headings. Change the criteria and reasons, then inspect a product for the evidence behind each signal. This experiment keeps the approved Heavy mode unchanged. A high share of a tiny trade market alone is insufficient. A historical supplier is evidence of past trade. Its spare capacity and ability to deliver now require other evidence. See the [interpretation notes](COMMERCIAL-RELEVANCE.md).

## Start with news

In ordinary explorer mode, use **Check recent trade news** under Today. This lists up to eight saved headlines that mention a supported product. Select one to check exposures for 2024. The lookup considers up to two main countries, their eight largest customers and suppliers of that product, and the named counterpart if present. A matching policy or agreement, direction and timing are required. Smaller partners can start from their own Trade tab. A later applicable exemption removes the earlier warning for that destination.

## How evidence reaches the reader

- A relationship has participants, direction and a product. Each year and source version provides a separate observation. A revision to the same year is a different vintage.
- A headline can describe a direct agreement. A supported restriction can also indicate potential exposure for a partner absent from the headline. These readings never modify the original headline placement. The read path checks at most 500 recent local reports, using a conservative set of product names and policy phrases. It does not run a collector. An empty result says little about actual events.
- A scenario states its assumptions. A confirmed shortage or price increase would require its own observation. Causal claims require evidence connecting each step. The feature stops at a single supported trade connection.
- Consider a port closure. Location and timing alone cannot establish that a wheat shipment was delayed. A route near the port suggests a question to investigate. Confirm route use, actual contracts or cargo, dates, exemptions and possible diversions before inferring a shipment impact. This is an architectural example. No automatic port inference is enabled.

The same distinction between events, dated measurements and possible effects can support other subjects. Trade-specific calculations stay in the commerce provider. Military, diplomatic, political and other relationships retain their existing meanings.

## Verify the implementation

Run the offline suites on Node 24. The fixture tests need no archives. Use the full files and exported paths above for the separate worldwide checks. The latter simulate policy reports entirely in memory.

```sh
node --test server/providers/news/grid/commerce/*.test.mjs \
  src/data/newsGrid.test.mjs src/data/newsGridSupply.test.mjs \
  src/ui/worldNewsTab.test.mjs src/ui/worldCommerce.test.mjs \
  src/layers/world/commerceLink.test.mjs
python3 -B scripts/balances/test_build.py
npm run check:boundaries
npm test
npm run build
```

For a local browser test, serve the production build in one shell.

```sh
python3 -m http.server --directory dist --bind 127.0.0.1 5182
```

In another shell run the command below. Set `PUPPETEER_EXECUTABLE_PATH` to a local Chromium executable if needed. Use `GEV_QA_GL=desktop` with a working X display and Mesa if headless SwiftShader stalls. This setting only changes the QA launcher.

```sh
node scripts/qa-commerce.mjs http://127.0.0.1:5182/
```

The runner uses the app’s production UI with a fixture World Board, local Natural Earth tiles and an isolated news cache. A deny proxy blocks external providers. The commerce requests go through the actual news service using the two optional exported file paths. Export both to include pair, search, strategic and Indian LNG checks. Unset both to check the bundled example alone. Screenshots go into `qa-artifacts/commerce/` by default. This test is separate from ordinary dev-server HTTP routing.
