#!/usr/bin/env node
/**
 * Build the food and fertiliser supply table: who supplies what each country
 * imports of a few staple goods. It reads the 2024 trade file (CEPII BACI)
 * that the energy model already uses, from the folder beside the worktree,
 * and writes public/world/curated/supply-dependencies.json. It makes no
 * request.
 *
 *   node scripts/build-world-supply-model.mjs [--cache <folder>] [--out <file>] [--min-share 0.005]
 *
 * A share here is a supplier's part of what a country IMPORTS of a good. It
 * says nothing about how much of what the country eats or spreads on its
 * fields is imported: that needs production figures (FAO food balances),
 * which this table does not hold.
 */
import { writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import path from 'node:path';
import { zipEntryChunks } from '../server/providers/world/sources/zip.js';
import { csvRows } from '../server/providers/world/sources/csv.js';
import {
  baciCountryIso,
  screenBaciQuantities,
} from './world-trade-quantities.mjs';

/** The goods, by the first four digits of the customs code (HS 2022). */
export const SUPPLY_GOODS = Object.freeze([
  { item: 'wheat', family: 'food', headings: ['1001'] },
  { item: 'maize', family: 'food', headings: ['1005'] },
  { item: 'rice', family: 'food', headings: ['1006'] },
  { item: 'soybeans', family: 'food', headings: ['1201'] },
  {
    item: 'vegetable oils',
    family: 'food',
    headings: ['1507', '1511', '1512', '1514'],
  },
  { item: 'sugar', family: 'food', headings: ['1701'] },
  { item: 'nitrogen fertiliser', family: 'fertiliser', headings: ['3102'] },
  { item: 'phosphate fertiliser', family: 'fertiliser', headings: ['3103'] },
  { item: 'potash fertiliser', family: 'fertiliser', headings: ['3104'] },
  { item: 'mixed fertiliser', family: 'fertiliser', headings: ['3105'] },
]);

const BY_HEADING = new Map(
  SUPPLY_GOODS.flatMap((good) =>
    good.headings.map((heading) => [heading, good]),
  ),
);

/** The good a six-digit customs code belongs to, or null. */
export function supplyGood(code) {
  return BY_HEADING.get(String(code ?? '').slice(0, 4)) ?? null;
}

const round = (value, digits) => Number(value.toFixed(digits));

/**
 * Turn trade rows into the supply table. Pure.
 *
 * @param {Array<{provider: string, dependent: string, code: string, value: number, tonnes: number}>} rows
 *   One row per exporter, importer and six-digit code. `tonnes` may be NaN
 *   where the trade file gives no weight; it is then estimated from the
 *   usual price of that code, as the energy model does.
 * @param {{minShare?: number, period?: string, version?: string}} [options]
 *   Suppliers below `minShare` of a buyer's imports of a good are left out
 *   of the rows. They stay in the buyer's total, so no share is inflated.
 */
export function buildSupplyModel(
  rows,
  { minShare = 0.005, period = '2024', version = 'BACI HS22 V202601' } = {},
) {
  const wanted = rows
    .map((row) => ({ ...row, good: supplyGood(row.code) }))
    .filter(
      (row) =>
        row.good &&
        /^[A-Z]{3}$/.test(row.dependent ?? '') &&
        row.provider !== row.dependent &&
        Number.isFinite(row.value) &&
        row.value > 0,
    );
  const flows = new Map();
  const totals = new Map();
  let estimated = 0;
  for (const row of wanted.length ? screenBaciQuantities(wanted) : []) {
    if (!(row.tonnes > 0)) continue;
    if (row.quantityEstimated || row.quantityReestimated) estimated++;
    const { item } = row.good;
    const key = `${row.provider}/${row.dependent}/${item}`;
    flows.set(key, (flows.get(key) || 0) + row.tonnes);
    const totalKey = `${row.dependent}/${item}`;
    totals.set(totalKey, (totals.get(totalKey) || 0) + row.tonnes);
  }
  const out = [];
  let belowFloor = 0;
  let unknownSupplier = 0;
  const byGood = {};
  for (const [key, tonnes] of flows) {
    const [provider, dependent, item] = key.split('/');
    const share = tonnes / totals.get(`${dependent}/${item}`);
    if (!/^[A-Z]{3}$/.test(provider)) {
      unknownSupplier++;
      continue;
    }
    if (share < minShare) {
      belowFloor++;
      continue;
    }
    const good = SUPPLY_GOODS.find((entry) => entry.item === item);
    byGood[item] = (byGood[item] || 0) + 1;
    out.push({
      provider,
      dependent,
      item,
      family: good.family,
      volume: { value: round(tonnes, 1), unit: 'tonnes/year' },
      share: round(share, 4),
      period,
    });
  }
  out.sort(
    (a, b) =>
      a.dependent.localeCompare(b.dependent) ||
      a.item.localeCompare(b.item) ||
      b.share - a.share ||
      a.provider.localeCompare(b.provider),
  );
  return {
    mode: 'modelled',
    version,
    period,
    label: `From ${period} BACI trade data. A share is of what the country imports of the good, not of what it uses. Not a published statistic.`,
    licence: 'CEPII BACI, Etalab Open Licence 2.0',
    goods: SUPPLY_GOODS,
    minShare,
    totals: Object.fromEntries(
      [...totals]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, tonnes]) => [key, round(tonnes, 1)]),
    ),
    rows: out,
    audit: {
      tradeRowsUsed: wanted.length,
      tonnageEstimated: estimated,
      suppliersKept: out.length,
      suppliersBelowFloor: belowFloor,
      suppliersNotACountry: unknownSupplier,
      byGood,
    },
  };
}

/** Read the wanted rows of the cached trade archive. */
async function tradeRows(archive) {
  const codes = [];
  const countryFile = (name) => /(^|\/)country_codes_V202601\.csv$/i.test(name);
  for await (const chunk of zipEntryChunks(archive, countryFile, 5_000_000))
    codes.push(chunk);
  const table = csvRows(Buffer.concat(codes).toString('utf8'));
  const header = table.next().value;
  const idColumn = header.indexOf('country_code');
  const isoColumn = header.indexOf('country_iso3');
  if (idColumn < 0 || isoColumn < 0)
    throw new Error('Unexpected BACI country code header.');
  const iso = new Map(
    [...table].map((row) => [
      row[idColumn],
      baciCountryIso(row[idColumn], row[isoColumn]),
    ]),
  );
  const flowFile = (name) => /(^|\/)BACI_HS22_Y2024_V202601\.csv$/i.test(name);
  const input = Readable.from(zipEntryChunks(archive, flowFile, 1_500_000_000));
  const rows = [];
  let first = true;
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (first) {
      first = false;
      if (line.replace(/^\uFEFF/, '') !== 't,i,j,k,v,q')
        throw new Error(`Unexpected BACI trade header ${line}.`);
      continue;
    }
    if (!line.startsWith('2024,')) continue;
    const [, exporter, importer, code, declaredValue, quantity] =
      line.split(',');
    if (!supplyGood(code)) continue;
    rows.push({
      provider: iso.get(exporter) || '???',
      dependent: iso.get(importer),
      code,
      value: Number(declaredValue),
      tonnes: quantity?.trim() ? Number(quantity) : NaN,
    });
  }
  return rows;
}

if (import.meta.main) {
  const root = new URL('../', import.meta.url);
  const { values } = parseArgs({
    options: {
      cache: {
        type: 'string',
        default: fileURLToPath(new URL('../world-board-downloads/baci', root)),
      },
      out: {
        type: 'string',
        default: fileURLToPath(
          new URL('public/world/curated/supply-dependencies.json', root),
        ),
      },
      'min-share': { type: 'string', default: '0.005' },
    },
  });
  // The same pinned archive the energy model reads. No request is made.
  const archive = path.join(
    values.cache,
    '854c477353db2fd8e3e51e3a9ffba5e5ea765ce4bae09516c6329a7d83733daf',
  );
  const started = performance.now();
  let rows;
  try {
    rows = await tradeRows(archive);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      console.error(
        `The trade file is not at ${archive}.\nIt is the 2024 BACI archive the energy model was built from (about 0.5 GB to download again). Nothing was written.`,
      );
      process.exit(1);
    }
    throw error;
  }
  const model = buildSupplyModel(rows, {
    minShare: Number(values['min-share']),
  });
  await writeFile(values.out, JSON.stringify(model) + '\n');
  console.log(
    `Read ${rows.length} trade rows in ${Math.round(performance.now() - started)} ms.`,
  );
  console.log(
    `Wrote ${model.rows.length} supplier rows for ${Object.keys(model.totals).length} country-and-good totals to ${values.out}.`,
  );
  console.log(JSON.stringify(model.audit));
}
