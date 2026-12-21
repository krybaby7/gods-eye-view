import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import phase7 from '../layers/world/phase-7.js';
import { createFakeDocument } from '../testSupport/fakeDocument.mjs';
import { renderNewsTab, resetNewsTab } from './worldNewsTab.js';
import { worldSheetTabs } from './worldPanel.js';

const item = (id, title, extra = {}) => ({
  id,
  title,
  url: `https://example.org/${id}`,
  source: 'Example Wire',
  publishedAt: '2026-12-20T10:00:00Z',
  ...extra,
});

const tie = (id, label, withName, extra = {}) => ({
  id,
  kind: id.split(':')[0],
  label,
  withName,
  heavy: false,
  detail: `${label} with ${withName}.`,
  reviewed: true,
  news: { count: 0, latest: [] },
  ...extra,
});

/** What the server answers for one country, in the shape of grid/index.js. */
function answer(mode) {
  const every = [
    tie('rivalry:EGY-ETH', 'Rivalry', 'Ethiopia', {
      heavy: true,
      news: {
        count: 2,
        latest: [item('h3', 'Egypt and Ethiopia resume dam talks')],
      },
    }),
    tie('energy_supply:RUS-EGY', 'Energy supply', 'Russia', {
      reviewed: false,
    }),
    tie('bloc_membership:arab-league', 'Bloc membership', undefined, {
      group: 'Arab League',
    }),
  ];
  const ties = mode === 'heavy' ? every.filter((row) => row.heavy) : every;
  return {
    cell: { iso3: 'EGY', name: 'Egypt' },
    mode,
    window: { days: 7 },
    news: {
      main: Array.from({ length: 10 }, (_, i) =>
        item(`m${i}`, `Egypt headline ${i + 1}`),
      ),
      mentioned: [],
      counts: { main: 12, mentioned: 3, inside: 6, between: 6 },
    },
    ties,
    tieCounts: { everything: 3, heavy: 1, shown: ties.length },
    together: [
      {
        iso3: 'ETH',
        name: 'Ethiopia',
        count: 2,
        hasTie: true,
        heavyTie: true,
        latest: [item('h3', 'Egypt and Ethiopia resume dam talks')],
      },
      {
        iso3: 'GRC',
        name: 'Greece',
        count: 1,
        hasTie: false,
        heavyTie: false,
        latest: [
          item('h4', 'Greece and Egypt sign a cable deal', {
            url: 'javascript:alert(1)',
          }),
        ],
      },
    ],
  };
}

function harness({ status = 200 } = {}) {
  resetNewsTab();
  const asked = [];
  const fetchImpl = async (url) => {
    asked.push(url);
    const mode = new URL(url, 'http://app').searchParams.get('mode');
    return {
      ok: status === 200,
      status,
      json: async () => answer(mode),
    };
  };
  const document = createFakeDocument();
  let clock = 1_000;
  const context = {
    document,
    sheetModel: { iso3: 'EGY', name: 'Egypt' },
    fetchImpl,
    now: () => clock,
  };
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const texts = (panel) =>
    [...panel.descendants()]
      .filter((node) => !node.children.length)
      .map((node) => node.textContent);
  return {
    asked,
    context,
    settle,
    texts,
    advance: (ms) => (clock += ms),
    render: () => renderNewsTab(context),
  };
}

test('the News tab sits between People and Stakes, as the approved look lists it', () => {
  const render = () => {};
  const tabs = worldSheetTabs([
    { id: 'people', render },
    { id: 'stakes', render },
    ...phase7.tabs,
    { id: 'leverage', label: 'Leverage', render },
  ]).map(({ id }) => id);
  assert.deepEqual(tabs.slice(-4), ['people', 'news', 'stakes', 'leverage']);
  const news = worldSheetTabs(phase7.tabs).find(({ id }) => id === 'news');
  assert.equal(news.label, 'News');
  // With no phase behind it the tab is not shown at all.
  assert.equal(
    worldSheetTabs([]).some(({ id }) => id === 'news'),
    false,
  );
});

test('lists the headlines, the countries in the news with it, and the ties', async () => {
  const h = harness();
  const panel = h.render();
  assert.ok(h.texts(panel).includes('Reading the grid.'));
  await h.settle();
  assert.deepEqual(h.asked, ['/api/news/grid/cell?iso3=EGY&mode=everything']);
  const seen = h.texts(panel);
  assert.ok(
    seen.includes('Last 7 days · 12 headlines about Egypt · 3 more mention it'),
  );
  // Eight headlines are shown and the limit is said.
  assert.equal(seen.filter((text) => /^Egypt headline/.test(text)).length, 8);
  assert.ok(seen.includes('Showing the latest 8 of 12.'));
  assert.ok(seen.includes('Ethiopia · 2 headlines · heavy tie on file'));
  assert.ok(seen.includes('Greece · 1 headline · no tie on file'));
  assert.ok(seen.includes('3 ties on file.'));
  assert.ok(seen.includes('Rivalry · Ethiopia'));
  assert.ok(seen.includes('2 headlines on this tie'));
  assert.ok(seen.includes('Bloc membership · Arab League'));
  // Ties with no news are folded away under one line that counts them.
  assert.ok(seen.includes('2 ties with no headline in this time'));
  const quiet = panel
    .querySelectorAll('details')
    .find((node) => node.dataset.worldNewsFold === 'quiet-ties');
  assert.deepEqual(
    quiet.querySelectorAll('.world-news-tie-name').map((n) => n.textContent),
    ['Energy supply · Russia', 'Bloc membership · Arab League'],
  );
  assert.ok(seen.includes('Draft, not yet reviewed'));
  // A headline opens its own page in a new tab; an address that is not a web
  // address is shown as words only.
  const links = panel.querySelectorAll('a.world-news-title');
  assert.ok(links.length > 0);
  assert.ok(
    links.every(
      (link) =>
        link.href.startsWith('https://example.org/') &&
        link.target === '_blank' &&
        link.rel === 'noopener noreferrer',
    ),
  );
  assert.ok(seen.includes('Greece and Egypt sign a cable deal'));
});

test('the switch shows heavy ties only, says what it hides, and is remembered', async () => {
  const h = harness();
  const panel = h.render();
  await h.settle();
  const [everything, heavy] = panel.querySelectorAll('.kit-seg-item');
  assert.equal(everything.textContent, 'Everything');
  assert.equal(heavy.textContent, 'Heavy ties only');
  assert.equal(everything.getAttribute('aria-pressed'), 'true');
  heavy.click();
  await h.settle();
  assert.equal(heavy.getAttribute('aria-pressed'), 'true');
  assert.equal(everything.getAttribute('aria-pressed'), 'false');
  const seen = h.texts(panel);
  assert.ok(seen.includes('1 heavy tie of 3 on file.'));
  assert.ok(seen.includes('Ethiopia · 2 headlines · heavy tie on file'));
  assert.equal(
    seen.some((text) => text.startsWith('Greece ·')),
    false,
  );
  assert.ok(
    seen.includes(
      '1 more country in the news with Egypt without a heavy tie. Everything shows them.',
    ),
  );
  assert.equal(seen.includes('Energy supply · Russia'), false);

  // The sheet builds the tab again on every change of the board: the choice
  // holds, and the answer is not asked for again within a minute.
  const again = h.render();
  assert.equal(
    again.querySelectorAll('.kit-seg-item')[1].getAttribute('aria-pressed'),
    'true',
  );
  assert.ok(h.texts(again).includes('1 heavy tie of 3 on file.'));
  assert.equal(h.asked.length, 2);
  h.advance(61_000);
  h.render();
  await h.settle();
  assert.equal(h.asked.length, 3);
});

test('says so when the grid is not running or cannot be read', async () => {
  const off = harness({ status: 503 });
  const panel = off.render();
  await off.settle();
  assert.ok(
    off
      .texts(panel)
      .includes('The country grid is not running in this copy of the app.'),
  );
  const broken = harness({ status: 500 });
  const other = broken.render();
  await broken.settle();
  assert.ok(
    broken.texts(other).includes('The country grid could not be read.'),
  );
  // A failed read is not kept: the next look asks again.
  broken.render();
  await broken.settle();
  assert.equal(broken.asked.length, 2);
});

test('the tab styles use the design tokens only', () => {
  const css = readFileSync(
    new URL('./styles/world-phase-7.css', import.meta.url),
    'utf8',
  );
  assert.equal(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(css), false);
  assert.equal(/font-size|text-transform/.test(css), false);
  for (const [, token] of css.matchAll(/font:\s*var\((--[\w-]+)\)/g))
    assert.ok(
      [
        '--type-body',
        '--type-small',
        '--type-control',
        '--type-label',
      ].includes(token),
      token,
    );
});
