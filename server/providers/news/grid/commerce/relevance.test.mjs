import test from 'node:test';
import assert from 'node:assert/strict';
import { assessRelevance, demoEvents, eventProducts } from './relevance.js';

const flow = Object.freeze({
  from: 'RUS',
  to: 'EGY',
  code: '1001',
  year: 2024,
  usd: 3_057_344_485,
  importShare: 0.5876,
  exportShare: 0.3375,
  domestic: Object.freeze({
    source: 'FAO',
    iso3: 'EGY',
    code: '1001',
    year: 2024,
  }),
});

const cells = Object.freeze([
  Object.freeze({ iso3: 'RUS', role: 'main', via: 'name' }),
]);
const headline = Object.freeze({
  title: 'Russia restricts wheat exports',
  publishedAt: '2026-02-01T11:00:00.000Z',
  cells,
});

test('A report and a one-step inference have distinct scopes in all five examples', () => {
  const answers = demoEvents.map((event) => assessRelevance(event, flow));
  assert.deepEqual(
    answers.map((a) => a.kind),
    ['direct', 'potential', 'none', 'excluded', 'potential'],
  );
  assert.ok(answers.every((a) => a.hypothetical));
  const [direct, exposure, unrelated, exempt, incomplete] = answers;
  assert.equal(direct.affected, undefined);
  assert.equal(exposure.actor, 'RUS');
  assert.equal(exposure.affected, 'EGY');
  assert.equal(exposure.share, flow.importShare);
  assert.match(exposure.explanation, /58\.8%.*value.*2024/);
  assert.equal(unrelated.affected, undefined);
  assert.match(exempt.explanation, /exempt/);
  assert.equal(exempt.affected, undefined);
  assert.match(incomplete.caveats.join(' '), /shortage is unknown/);
  assert.equal(
    exposure.caveats.some((line) => line.includes('missing')),
    false,
  );
});

test('Current grid records, cell views, and compact placements work without modifying them', () => {
  for (const report of [
    headline,
    { ...headline, cells: undefined, grid: { cells } },
    {
      title: headline.title,
      pub: headline.publishedAt,
      cells: [['RUS', 'main', 'name', 'both']],
    },
    { ...headline, cells: undefined, countries: ['RUS'] },
  ]) {
    const before = structuredClone(report);
    assert.equal(assessRelevance(report, flow).kind, 'potential');
    assert.deepEqual(report, before);
  }
});

test('Missing main subject, outlet location, mentions, and set-aside stories never infer exposure', () => {
  for (const changes of [
    { cells: [] },
    { cells: [{ ...cells[0], via: 'outlet' }], countries: ['RUS'] },
    { cells: [['RUS', 'main', 'outlet']] },
    { cells: [{ ...cells[0], role: 'mentioned' }] },
    { cells: [['EGY', 'main', 'place']] },
    { filing: { keep: false } },
  ])
    assert.equal(
      assessRelevance({ ...headline, ...changes }, flow).kind,
      'none',
    );
});

test('News about the buyer restricting imports concerns the seller in the other direction', () => {
  const report = {
    ...headline,
    title: 'Egypt bans wheat imports from Russia.',
    cells: [...cells, { iso3: 'EGY', role: 'main' }],
  };
  const result = assessRelevance(report, flow);
  assert.equal(result.kind, 'potential');
  assert.equal(result.affected, 'RUS');
  assert.equal(result.share, flow.exportShare);
  assert.equal(result.action, 'restrict-imports');
  assert.equal(
    assessRelevance(report, { ...flow, from: 'EGY', to: 'RUS' }).kind,
    'none',
  );
});

test('A separate pair and LNG flow need matching actor, policy and product', () => {
  const lng = {
    ...flow,
    from: 'USA',
    to: 'IND',
    code: '271111',
    domestic: null,
    importShare: 0.157,
  };
  const report = {
    ...headline,
    title: 'United States imposes LNG export limits',
    cells: [['USA', 'main', 'name']],
  };
  const options = { fromName: 'United States', toName: 'India' };
  const result = assessRelevance(report, lng, options);
  assert.equal(result.kind, 'potential');
  assert.equal(result.affected, 'IND');
  assert.match(result.explanation, /United States supplied 15.7% of India/);
  for (const code of ['2711', '271121', '2709', '1001'])
    assert.equal(
      assessRelevance(report, { ...lng, code }, options).kind,
      'none',
    );
});

test('No unqualified restriction follows from ambiguous, reversed, negated or unrelated reporting', () => {
  for (const title of [
    'Russia does not ban wheat exports',
    'Russia proposes a ban on wheat exports',
    'Russia denies plans to restrict wheat exports',
    'Does Russia restrict wheat exports?',
    'Russia may restrict wheat exports',
    'Russia imposes wheat import restrictions',
    'Russia restricts grain exports',
    'Russia restricts wheat flour exports',
    'Russia restricts wheat exports to China',
    'Russia restricts wheat exports temporarily pending a vote',
    'In Russia, France restricts wheat exports',
    'Russia and Egypt sign a vehicle agreement',
    'Russia lifts restrictions on wheat exports',
    'Russia bans wheat exports, although the policy is disputed',
    'Russia imports wheat from Egypt',
    'Russia restricts wheat exports. Egypt is exempt.',
    'Russia restricts wheat exports except for existing contracts',
  ])
    assert.equal(
      assessRelevance({ ...headline, title }, flow).kind,
      'none',
      title,
    );
  assert.equal(
    assessRelevance(
      { ...headline, title: 'Russia bans wheat exports, except Egypt' },
      flow,
    ).kind,
    'excluded',
  );
  assert.equal(
    assessRelevance(
      { ...headline, title: 'Russia bans wheat exports to Egypt' },
      flow,
    ).kind,
    'potential',
  );
});

test('A model reading cannot turn a many-country list into a direct bilateral agreement', () => {
  const agreement = demoEvents[0];
  for (const countries of [['EGY'], ['EGY', 'RUS', 'FRA', 'CHN', 'IND']])
    assert.equal(
      assessRelevance({ ...agreement, countries }, flow).kind,
      'none',
    );
});

test('Structured records allow other HS codes and constrain who can be exposed', () => {
  const event = {
    ...headline,
    title: 'Russia introduces new limits on outbound shipments',
    actor: 'RUS',
    product: '854231',
    action: 'restrict-exports',
  };
  const chips = { ...flow, code: '854231' };
  assert.equal(assessRelevance(event, chips).kind, 'potential');
  assert.equal(
    assessRelevance({ ...event, exemptions: ['EGY'] }, chips).kind,
    'excluded',
  );
  assert.equal(
    assessRelevance({ ...event, targets: ['EGY'] }, chips).kind,
    'potential',
  );
  for (const changes of [
    { targets: ['KEN'] },
    { targets: [] },
    { exemptions: 'EGY' },
    { actor: 'EGY' },
    { action: 'restrict-imports' },
    { title: 'Russia limits outbound shipments except to Egypt' },
    { title: 'Russia restricts wheat exports' },
  ])
    assert.equal(assessRelevance({ ...event, ...changes }, chips).kind, 'none');
  assert.equal(assessRelevance(event, flow).kind, 'none');
});

test('A withdrawn, expired, future or stale policy does not trigger a new alert', () => {
  const asOf = '2026-02-15';
  for (const changes of [
    { retracted: true },
    { cancelled: true },
    { superseded: true },
    { publishedAt: '2026-02-16' },
    { startsOn: '2026-02-16' },
    { endsOn: '2026-02-14' },
    { endsOn: '2026-02-30' },
    { publishedAt: '2025-11-01' },
    { publishedAt: 'not a date' },
    { publishedAt: undefined },
  ])
    assert.equal(
      assessRelevance({ ...headline, ...changes }, flow, { asOf }).kind,
      'excluded',
    );
  const end = { ...headline, publishedAt: '2025-11-01', endsOn: asOf };
  assert.equal(assessRelevance(end, flow, { asOf }).kind, 'potential');
  assert.equal(
    assessRelevance(headline, { ...flow, year: 2027 }, { asOf }).kind,
    'excluded',
  );
  assert.equal(
    assessRelevance(headline, { ...flow, year: 2023 }, { asOf }).kind,
    'excluded',
  );
  assert.equal(
    assessRelevance(headline, { ...flow, year: 2023 }, { asOf, maxAgeYears: 3 })
      .kind,
    'potential',
  );
});

test('No measured import flow means no measurable exposure, even if the action matches', () => {
  for (const changes of [
    { usd: 0 },
    { usd: undefined },
    { importShare: 0 },
    { importShare: NaN },
    { importShare: 1.4 },
    { from: 'EGY' },
  ])
    assert.equal(
      assessRelevance(headline, { ...flow, ...changes }).kind,
      'none',
    );
});

test('Reverse discovery provides candidate codes only and preserves leading zeros', () => {
  assert.deepEqual(eventProducts(headline), ['1001']);
  assert.deepEqual(
    eventProducts({
      title: 'Potatoes and oranges, wheat and meslin, LNG',
    }).sort(),
    ['0701', '080510', '1001', '271111'],
  );
  assert.deepEqual(
    eventProducts({ title: 'Russia debates maize exports', product: '0805' }),
    ['0805'],
  );
  assert.deepEqual(
    eventProducts({ title: 'Russia changes vehicle regulations' }),
    [],
  );
  assert.deepEqual(eventProducts({ title: 'Prices for ice and cornmeal' }), []);
  assert.deepEqual(
    eventProducts({ title: 'Russia bans wheat exports', product: 'xyz' }),
    [],
  );
});
