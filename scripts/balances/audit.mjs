/** Offline verification of a generated file. Run with the pinned archive releases. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  openBalances,
  egyptWheatExample,
} from '../../server/providers/news/grid/commerce/balances.js';

const path = process.argv[2];
if (!path) throw new Error('Pass the path to your generated balances.json.');
const reader = openBalances(path);
assert.ok(reader.info().available, reader.info().reason);
const { groups, data, sources } = JSON.parse(readFileSync(path, 'utf8'));
const total = {};
for (const key of Object.keys(data)) {
  const [iso3, id, year] = key.split('/');
  const group = groups[id];
  const d = reader.get(iso3, group.codes[0], Number(year));
  assert.equal(d?.itemCode, id, key);
  const share = d.family === 'food' ? d.calorieShare : d.energyShare;
  if (share !== null) assert.ok(share >= 0 && share <= 1, key);
  if (d.selfSufficiency !== null)
    assert.ok(
      Number.isFinite(d.selfSufficiency) && d.selfSufficiency >= 0,
      key,
    );
  const row = (total[year + ' ' + group.family] ??= {
    areas: new Set(),
    records: 0,
    share: 0,
    selfSufficiency: 0,
    both: 0,
  });
  row.areas.add(iso3);
  row.records++;
  if (share != null) row.share++;
  if (d.selfSufficiency != null) row.selfSufficiency++;
  if (share != null && d.selfSufficiency != null) row.both++;
}
for (const row of Object.values(total)) row.areas = row.areas.size;
console.table(total);
const expected = egyptWheatExample();
if (sources.food?.sha256 === expected.sha256) {
  const actual = reader.get('EGY', '1001', 2024);
  assert.deepEqual({ ...actual, citation: expected.citation }, expected);
  assert.equal(
    reader.get('RUS', '1001', 2024).selfSufficiency,
    82612 / (82612 + 267 - 33578),
  );
  console.log(
    'Verified the reference 2024 Egyptian and Russian wheat balances.',
  );
} else if (sources.food) {
  console.log(
    'FAO release changed. Review sample estimates and limitations before updating fixtures.',
  );
}
if (
  sources.energy?.sha256 ===
  'cad34382f994e332b1d9ee49c0a64c014ddf794ed43b9ff78260e7267095595a'
) {
  assert.equal(
    reader.get('EGY', '271111', 2024).energyShare,
    2.200590565806 / 4.330882576514918,
  );
  console.log('Verified the reference 2024 Egyptian natural gas share.');
} else if (sources.energy) {
  console.log(
    'EIA release changed. Review the series and terms before updating fixtures.',
  );
}
