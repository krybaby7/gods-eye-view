import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { populateTrade } from '../../../../../scripts/commerce/build-trade.mjs';
import { compareStrategy } from '../../../../../scripts/commerce/compare-strategy.mjs';

test('compare filters on the same complete trade, including suppliers outside the board in totals', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'gev-compare-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const db = join(dir, 'fixture.sqlite');
  const balances = join(dir, 'balances.json');
  await writeFile(
    balances,
    JSON.stringify({
      version: 1,
      sources: {},
      groups: {},
      coverage: {},
      data: {},
    }),
  );
  const conn = new DatabaseSync(db);
  try {
    await populateTrade(conn, {
      source: { years: [2024], release: 'Fixture' },
      countries: new Map([
        ['1', 'RUS'],
        ['2', 'EGY'],
        ['3', 'USA'],
        ['4', 'ZZZ'],
      ]),
      products: new Map([['271111', 'LNG']]),
      rows: () => [
        't,i,j,k,v,q',
        '2024,1,2,271111,950,19000',
        '2024,3,2,271111,2550,51000',
        '2024,4,2,271111,1500,30000',
      ],
    });
  } finally {
    conn.close();
  }
  const { energy, pairs } = await compareStrategy({
    db,
    balances,
    details: true,
  });
  const { counts, differences, selectedByThresholdPercent } = energy[2024];
  assert.equal(counts.flows, 2);
  assert.equal(counts.missingBalance, 2);
  assert.equal(counts.fullHeavy, 1);
  assert.equal(counts.retained, 1);
  assert.equal(counts.entered, 1);
  assert.equal(counts.selected, 2);
  assert.equal(selectedByThresholdPercent[20], counts.selected);
  // The smaller seller exports less than $1m, but the flow still matters
  // to national trade. Only scale selects it in this fixture.
  assert.deepEqual(energy[2024].withoutScale, {
    scaleOnly: 1,
    selected: 1,
    retained: 1,
    entered: 0,
    left: 0,
    selectedWithUnknownHeavy: 0,
  });
  assert.equal(pairs[0].supplierShareOnly, 0);
  assert.equal(pairs[0].entered, 1);
  assert.equal(pairs[0].selectedCodes[0].code, '2711');
  assert.equal(pairs[1].unavailable, true);
  assert.equal(differences.length, 1);
  assert.equal(differences[0].from, 'RUS');
  assert.equal(differences[0].importShare, 0.19);
  assert.equal(differences[0].importTonnes, 100_000);
  assert.equal(differences[0].fullHeavy, false);
  assert.ok(differences[0].reasons.includes('scale-buyer'));
  assert.ok(!differences[0].reasons.includes('supplier-buyer'));
});
