#!/usr/bin/env node
// Generate the 2024 review without shipping the underlying database to a browser.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { loadWorldRegistry } from '../../server/providers/world/registry.js';
import { compareEnergy } from './audit-trade.mjs';
import { compareStrategy } from './compare-strategy.mjs';

const product = {
  2701: 'Coal',
  2709: 'Crude oil',
  2710: 'Refined products',
  271111: 'LNG',
};
const pct = (n) => (n == null ? null : n * 100);
const order = (a, b) =>
  a.from.localeCompare(b.from) ||
  a.to.localeCompare(b.to) ||
  a.code.localeCompare(b.code);

export async function energyReview({ db, balances, out }) {
  if (!db || !balances || !out)
    throw new Error('Pass --db PATH --balances PATH --out NEW_HTML_PATH');
  const { counts: base, rows, discrepancies } = await compareEnergy(db);
  assert.equal(discrepancies.length, 0);
  const comparison = await compareStrategy({ db, balances, details: true });
  const {
    counts: trialCounts,
    withoutScale,
    differences,
  } = comparison.energy[2024];
  const source = comparison.balances.energy?.citation;
  assert.ok(source, 'Include EIA balances for the energy comparison.');
  assert.equal(comparison.release, 'HS22 V202601');
  assert.equal(trialCounts.fullHeavy, base.complete);
  assert.equal(trialCounts.unknownHeavy, 0);
  const registry = await loadWorldRegistry();
  const names = Object.fromEntries(
    registry.countries.map(({ iso3, name }) => [iso3, name]),
  );
  const a = rows
    .filter((r) => r.oldHeavy !== r.newHeavy)
    .map((r) => [
      r.from,
      r.to,
      product[r.code],
      Number(r.newHeavy),
      pct(r.oldShare),
      pct(r.newShare),
    ]);
  const b = differences
    .sort(order)
    .map((r) => [
      r.from,
      r.to,
      product[r.code],
      Number(r.selected),
      pct(r.importShare),
      pct(r.exportShare),
      pct(r.tonnes / r.importTonnes),
      r.reasons,
      r.importEstimated || r.evidence.quantity !== 'source-provided',
    ]);
  assert.equal(a.length, base.changed);
  assert.equal(b.length, trialCounts.entered + trialCounts.left);
  const data = JSON.stringify({
    source,
    names,
    a,
    b,
    base,
    trialCounts,
    withoutScale,
  }).replaceAll('<', '\\u003c');
  const template = await readFile(
    new URL('./energy-review.html', import.meta.url),
    'utf8',
  );
  const placeholder =
    /(<script type="application\/json" id="review-data">)\s*\[\]\s*<\/script>/;
  assert.match(template, placeholder);
  await writeFile(
    out,
    template.replace(placeholder, (_, start) => start + data + '</script>'),
    { flag: 'wx' },
  );
  return { inputChanges: a.length, ruleChanges: b.length };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      db: { type: 'string' },
      balances: { type: 'string' },
      out: { type: 'string' },
    },
  });
  console.log(await energyReview(values));
}
