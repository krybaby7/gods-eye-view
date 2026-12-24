#!/usr/bin/env node
/**
 * Rebuild a versioned local trade snapshot. The only input is the CEPII
 * HS22 V202601 ZIP. The database is derived data, never a Git asset.
 */
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { link, lstat, rm, stat } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';

import { csvRows } from '../../server/providers/world/sources/csv.js';
import { zipEntryChunks } from '../../server/providers/world/sources/zip.js';
import {
  baciCountryIso,
  screenBaciQuantities,
} from '../world-trade-quantities.mjs';
import { supplyGood } from '../build-world-supply-model.mjs';

export const BACI = {
  source: 'CEPII BACI',
  release: 'HS22 V202601',
  updated: '2026-01-30',
  licence: 'Etalab Open Licence 2.0',
  url: 'https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37',
  archive: 'https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_HS22_V202601.zip',
  sha256: '376f9b4cda53710a580f347b9bae69c5fb16911d0ae19b50896c109bd5dfb1f7',
  years: [2022, 2023, 2024],
};

const entry = (archive, filename, maxBytes) =>
  zipEntryChunks(archive, (name) => name === filename, maxBytes);

async function dictionary(archive, name) {
  const parts = [];
  for await (const chunk of entry(archive, name, 4_000_000)) parts.push(chunk);
  return Array.from(csvRows(Buffer.concat(parts).toString('utf8'))).slice(1);
}

// BACI has no commas or quoted fields inside the numeric observation CSV.
// Yield whole lines. The ZIP reader verifies CRC and declared size at EOF.
async function* lines(archive, year) {
  let carry = '';
  const file = 'BACI_HS22_Y' + year + '_V202601.csv';
  for await (const chunk of entry(archive, file, 1_500_000_000)) {
    const records = (carry + chunk.toString('utf8')).split('\n');
    carry = records.pop();
    for (const line of records) if (line) yield line.trimEnd();
  }
  if (carry) yield carry.trimEnd();
}

// The compact precomputed market summaries only contain HS4 headings.
// Keep ALL original HS6 observations as well. Never sum both grains.
function summarise(db, year) {
  const scan = db.prepare(`
    SELECT src, dst, substr(code,1,4), usd, coalesce(model, raw), model IS NOT NULL
    FROM flows WHERE year=? ORDER BY src,dst,code
  `);
  scan.setReturnArrays(true);
  const writePair = db.prepare('INSERT INTO partners VALUES(?,?,?,?)');
  const writeMarket = db.prepare('INSERT INTO markets VALUES(?,?,?,?,?,?,?,?)');
  const markets = new Map();

  // One contribution per trading partner, even for headings with many HS6
  // lines. Squaring individual HS6 shares would understate concentration.
  function add(iso3, side, code, amount, quantity, estimated) {
    const key = iso3 + side + code;
    let m = markets.get(key);
    if (!m) {
      m = { iso3, side, code, usd: 0, tonnes: 0, estimated: 0, square: 0 };
      markets.set(key, m);
    }
    m.usd += amount;
    m.square += amount * amount;
    if (m.tonnes != null)
      m.tonnes = quantity == null ? null : m.tonnes + quantity;
    m.estimated += estimated;
  }

  let from,
    to,
    heading,
    usd = 0,
    mass = 0,
    estimates = 0,
    pairUsd = 0;
  function flush() {
    if (!from) return;
    add(from, 'X', heading, usd, mass, estimates);
    add(to, 'M', heading, usd, mass, estimates);
    usd = mass = estimates = 0;
  }
  for (const [src, dst, group, value, tonnes, estimated] of scan.iterate(
    year,
  )) {
    if (heading !== group || from !== src || to !== dst) {
      flush();
      if (from && (from !== src || to !== dst)) {
        writePair.run(year, from, to, pairUsd);
        pairUsd = 0;
      }
      from = src;
      to = dst;
      heading = group;
    }
    usd += value;
    pairUsd += value;
    estimates += estimated;
    if (mass != null) mass = tonnes == null ? null : mass + tonnes;
  }
  flush();
  if (from) writePair.run(year, from, to, pairUsd);
  for (const m of markets.values()) {
    writeMarket.run(
      year,
      m.iso3,
      m.side,
      m.code,
      m.usd,
      m.tonnes,
      m.estimated,
      m.square / m.usd ** 2,
    );
  }
}

const screened = new Set(['2701', '2709', '2710', '271111', '271121']);

async function loadYear(db, year, countries, products, stream) {
  const insert = db.prepare('INSERT INTO flows VALUES(?,?,?,?,?,?,?)');
  const sample = [];
  const counts = { observations: 0, missing: 0, modelled: 0, replaced: 0 };
  let header = true;
  for await (const line of stream) {
    if (header) {
      if (line.replace(/^\uFEFF/, '') !== 't,i,j,k,v,q')
        throw new Error('Invalid BACI flow header');
      header = false;
      continue;
    }
    const [date, i, j, code, v, q, extra] = line.split(',');
    const src = countries.get(i);
    const dst = countries.get(j);
    const value = Number(v);
    // This release reports thousands of USD to the nearest 0.001. Source
    // strings sometimes contain trailing binary conversion noise.
    const usd = Math.round(value * 1000);
    const raw = q === '' ? null : Number(q);
    if (
      Number(date) !== year ||
      !src ||
      !dst ||
      src === dst ||
      !products.has(code) ||
      !Number.isSafeInteger(usd) ||
      usd <= 0 ||
      Math.abs(value * 1000 - usd) > 0.001 ||
      (raw != null && (!Number.isFinite(raw) || raw < 0)) ||
      extra !== undefined
    ) {
      throw new Error('Invalid BACI row in ' + year + ': ' + line);
    }
    counts.observations++;
    if (raw == null) counts.missing++;
    if (
      screened.has(code.slice(0, 4)) ||
      screened.has(code) ||
      supplyGood(code)
    ) {
      sample.push({ src, dst, code, value, usd, raw, tonnes: raw ?? NaN });
    } else {
      insert.run(year, src, dst, code, usd, raw, null);
    }
  }
  if (!counts.observations) throw new Error('Empty annual file for ' + year);

  // Keep the published quantity even where the existing commodity model
  // replaces an outlier. Do not extrapolate the estimator to other products.
  for (const row of screenBaciQuantities(sample)) {
    const modelled = row.quantityEstimated || row.quantityReestimated;
    if (modelled) counts.modelled++;
    if (row.quantityReestimated) counts.replaced++;
    insert.run(
      year,
      row.src,
      row.dst,
      row.code,
      row.usd,
      row.raw,
      modelled ? row.tonnes : null,
    );
  }
  return counts;
}

// Source adapters are injectable for small, offline fixture tests.
export async function populateTrade(
  db,
  { source, countries, products, rows, log = () => {} },
) {
  db.exec(`
    PRAGMA user_version=1;
    CREATE TABLE metadata(data TEXT);
    CREATE TABLE products(code TEXT PRIMARY KEY, label TEXT) WITHOUT ROWID;
    CREATE TABLE flows(
      year INTEGER, src TEXT, dst TEXT, code TEXT, usd INTEGER,
      raw REAL, model REAL, PRIMARY KEY(year,src,dst,code)
    ) WITHOUT ROWID;
    CREATE TABLE partners(
      year INTEGER, src TEXT, dst TEXT, usd INTEGER,
      PRIMARY KEY(year,src,dst)
    ) WITHOUT ROWID;
    CREATE TABLE markets(
      year INTEGER, iso3 TEXT, side TEXT, code TEXT, usd INTEGER,
      tonnes REAL, estimates INTEGER, hhi REAL, PRIMARY KEY(year,iso3,side,code)
    ) WITHOUT ROWID;
  `);
  db.exec('BEGIN');
  const addProduct = db.prepare('INSERT INTO products VALUES(?,?)');
  for (const [code, label] of products) addProduct.run(code, label);
  db.exec('COMMIT');
  const observations = {};
  const quantities = {};
  for (const year of source.years) {
    log('Ingesting ' + year);
    db.exec('BEGIN');
    const { observations: n, ...quality } = await loadYear(
      db,
      year,
      countries,
      products,
      rows(year),
    );
    log('Summarising ' + n + ' observations in ' + year);
    summarise(db, year);
    db.exec('COMMIT');
    observations[year] = n;
    quantities[year] = quality;
  }
  log('Indexing both directions');
  db.exec(`
    CREATE INDEX flows_buyer ON flows(year,dst,code);
    CREATE INDEX flows_seller ON flows(year,src,code);
    CREATE INDEX partners_buyer ON partners(year,dst);
  `);
  const info = {
    ...source,
    observations,
    quantities,
    countries: db
      .prepare(
        'SELECT src FROM partners UNION SELECT dst FROM partners ORDER BY 1',
      )
      .all()
      .map((row) => row.src),
    products: products.size,
  };
  db.prepare('INSERT INTO metadata VALUES(?)').run(JSON.stringify(info));
  return info;
}

export async function buildTrade({ archive, out, log = () => {} }) {
  if (!archive || !out)
    throw new Error(
      'Pass --archive BACI_HS22_V202601.zip --out PATH_TO_NEW_DATABASE',
    );
  const exists = await lstat(out).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (exists)
    throw new Error('Trade snapshot already exists. Choose a new --out path.');
  const hash = createHash('sha256');
  for await (const part of createReadStream(archive)) hash.update(part);
  if (hash.digest('hex') !== BACI.sha256)
    throw new Error('Expected the pinned BACI HS22 V202601 ZIP');
  const countries = new Map(
    (await dictionary(archive, 'country_codes_V202601.csv')).map(
      ([key, , , iso]) => [key, baciCountryIso(key, iso)],
    ),
  );
  const products = new Map(
    await dictionary(archive, 'product_codes_HS22_V202601.csv'),
  );
  const tmp = out + '.' + randomUUID() + '.building';
  let db;
  try {
    db = new DatabaseSync(tmp);
    // Minimise syncs on the disposable file. Link the completed contents
    // atomically, without replacing any existing database.
    db.exec('PRAGMA synchronous=OFF; PRAGMA cache_size=-262144');
    const info = await populateTrade(db, {
      source: BACI,
      countries,
      products,
      rows: (year) => lines(archive, year),
      log,
    });
    db.close();
    db = null;
    await link(tmp, out);
    return info;
  } finally {
    db?.close();
    await rm(tmp, { force: true });
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      archive: { type: 'string' },
      out: { type: 'string' },
    },
  });
  const start = performance.now();
  const log = (message) =>
    console.error(
      Math.round((performance.now() - start) / 1000) + 's ' + message,
    );
  const info = await buildTrade({ ...values, log });
  log('Finished');
  console.log(
    JSON.stringify({
      ...info,
      bytes: (await stat(values.out)).size,
      maxRssKiB: process.resourceUsage().maxRSS,
    }),
  );
}
