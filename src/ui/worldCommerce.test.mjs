import assert from 'node:assert/strict';
import test from 'node:test';
import { tradeMode, createCommercePanel, readTrade } from './worldCommerce.js';
import { percent } from './worldCommerceView.js';

test('trade and rehearsal require a deliberate opt-in, with no implicit requests', () => {
  for (const query of [
    '',
    '?commerce',
    '?commerce=0',
    '?commerce=yes',
    '?commerce=DEMO',
    '?demo=1',
  ]) {
    assert.equal(tradeMode(query), null);
    assert.equal(
      createCommercePanel({
        document: { defaultView: { location: { search: query } } },
      }),
      null,
    );
  }
  assert.equal(tradeMode('?welcome=0&commerce=1'), '1');
  assert.equal(tradeMode('?commerce=demo'), 'demo');
});

test('trade requests keep product codes and cancellation and distinguish unavailable data', async () => {
  const { signal } = new AbortController();
  const request = async (url, opts) => {
    assert.equal(url, '/api/news/grid/commerce?view=search&q=0805+%26+1001');
    assert.equal(opts.signal, signal);
    assert.equal(opts.cache, 'no-store');
    return Response.json({ products: [{ code: '0805' }] });
  };
  const result = await readTrade(
    { view: 'search', q: '0805 & 1001' },
    signal,
    request,
  );
  assert.equal(result.products[0].code, '0805');
  assert.deepEqual(await readTrade({}, signal, async () => ({ status: 404 })), {
    missing: true,
  });
  assert.deepEqual(await readTrade({}, signal, async () => ({ status: 503 })), {
    unavailable: true,
  });
  await assert.rejects(
    readTrade({}, signal, async () => ({ status: 500 })),
    /failed/,
  );
});

test('missing values and tiny shares are visible and self-sufficiency can exceed 100%', () => {
  assert.equal(percent(null), 'Unknown');
  assert.equal(percent(0), '0.0%');
  assert.equal(percent(0.00002), '<0.05%');
  assert.equal(percent(0.99999), '>99.95%');
  assert.equal(percent(1), '100.0%');
  assert.equal(percent(1.676), '167.6%');
});
