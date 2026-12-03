import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIGEST_CLAIM_CAP,
  DIGEST_ENDPOINT,
  DIGEST_FALLBACK_PRICE_PER_MTOK,
  DIGEST_MAX_OUTPUT_TOKENS,
  buildDigestInstructions,
  digestSchema,
  parseDigestText,
  responseCost,
  runDigest,
  selectDigestItems,
  selectOpenStories,
  validateDigestOutput,
} from '../../server/providers/news/digest/runner.js';

const NOW = Date.parse('2026-10-26T12:00:00Z');
const theater = {
  id: 'fixture',
  name: 'Fixture theater',
  brief: ['First paragraph.', 'Second paragraph.'],
  categories: [
    { id: 'war-military', label: 'War & military', color: '#ef4444' },
    { id: 'humanitarian-casualties', label: 'Humanitarian', color: '#f59e0b' },
  ],
  gazetteer: [
    {
      name: 'Bandar Abbas',
      lat: 27.18,
      lon: 56.27,
      precision: 'city',
      aliases: ['بندرعباس'],
    },
    {
      name: 'Khan Younis',
      lat: 31.35,
      lon: 34.31,
      precision: 'city',
      aliases: ['Khan Yunis'],
    },
  ],
  actors: [
    {
      id: 'iran',
      name: 'Iran',
      type: 'state',
      role: 'party',
      aliases: ['Tehran', 'IRGC'],
    },
    { id: 'oman', name: 'Oman', type: 'state', role: 'mediator', aliases: [] },
  ],
};
const sourcesById = new Map([
  ['centcom', { id: 'centcom', name: 'US Central Command', starred: true }],
  ['irna', { id: 'irna', name: 'IRNA', starred: false }],
]);
const item = (id, sourceId = 'irna', minutesAgo = 10) => ({
  id,
  sourceId,
  kind: 'state',
  perspective: sourceId === 'irna' ? 'iran-state' : 'us-mil',
  title: `Title ${id}`,
  titleOriginal: `عنوان ${id}`,
  snippet: `Snippet ${id}`,
  publishedAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
  collectedAt: new Date(NOW).toISOString(),
});
const storyOut = (overrides = {}) => ({
  id: null,
  title: 'Strike reported at Bandar Abbas port',
  summary: 'IRNA reported a strike. CENTCOM said it targeted drone storage.',
  category: 'war-military',
  placeName: 'Bandar Abbas',
  lat: null,
  lon: null,
  eventAt: '2026-10-26T03:00:00Z',
  itemIds: ['a', 'b'],
  claims: [
    {
      text: 'A strike hit the port area',
      actor: null,
      type: 'occurrence',
      itemIds: ['a', 'b'],
    },
    {
      text: 'CENTCOM conducted it',
      actor: 'US',
      type: 'attribution',
      itemIds: ['b', 'zzz'],
    },
  ],
  whatsNew: '',
  contradictions: [],
  status: 'open',
  kind: 'event',
  actorIds: ['iran'],
  ...overrides,
});
const completed = (stories, extra = {}) => ({
  id: 'resp_1',
  object: 'response',
  model: 'anthropic/claude-sonnet-5-5',
  status: 'completed',
  output: [
    {
      type: 'message',
      role: 'assistant',
      content: [{ type: 'output_text', text: JSON.stringify({ stories }) }],
    },
  ],
  usage: {
    input_tokens: 31000,
    output_tokens: 6000,
    total_tokens: 37000,
    cost: {
      currency: 'USD',
      input_cost: 0.062,
      output_cost: 0.06,
      total_cost: 0.122,
    },
  },
  ...extra,
});
const runOptions = (fetchImpl, overrides = {}) => ({
  apiKey: 'pplx-test-secret',
  theater,
  sourcesById,
  openStories: [],
  newItems: [item('a'), item('b', 'centcom')],
  knownItemIds: new Set(['a', 'b']),
  nowMs: NOW,
  fetchImpl,
  ...overrides,
});

test('the request uses the agreed model, no tools, one step and strict schema output', async () => {
  let request;
  const result = await runDigest(
    runOptions(async (url, init) => {
      request = { url, init, body: JSON.parse(init.body) };
      return Response.json(completed([storyOut()]));
    }),
  );
  assert.equal(request.url, DIGEST_ENDPOINT);
  assert.equal(request.url, 'https://api.perplexity.ai/v1/agent');
  assert.equal(request.init.method, 'POST');
  assert.equal(request.init.headers.Authorization, 'Bearer pplx-test-secret');
  const body = request.body;
  assert.equal(body.model, 'anthropic/claude-sonnet-5-5');
  assert.deepEqual(body.tools, []);
  assert.equal(body.max_steps, 1);
  assert.equal(body.max_output_tokens, 64000);
  assert.equal(body.stream, false);
  assert.equal('effort' in body, false);
  assert.equal('preset' in body, false);
  assert.equal(body.response_format.type, 'json_schema');
  assert.equal(body.response_format.json_schema.strict, true);
  assert.equal(body.response_format.json_schema.name, 'war_monitor_digest');
  assert.deepEqual(body.input[0].type, 'message');
  assert.deepEqual(body.input[0].role, 'user');
  // The model sees original titles, publisher names and ids — never URLs.
  assert.match(body.input[0].content, /عنوان a/);
  assert.match(body.input[0].content, /US Central Command/);
  assert.doesNotMatch(body.input[0].content, /https?:/);

  assert.equal(result.model, 'anthropic/claude-sonnet-5-5');
  assert.deepEqual(result.cost, {
    costUsd: 0.122,
    estimated: false,
    inputTokens: 31000,
    outputTokens: 6000,
  });
  assert.deepEqual([...result.processedItemIds].sort(), ['a', 'b']);
  assert.equal(result.leftOut, 0);
  assert.equal(result.stories.length, 1);
  assert.deepEqual(result.stories[0].claims[1].itemIds, ['b']);
});

test('instructions carry rules, brief, categories and place names but no coordinates', () => {
  const text = buildDigestInstructions(theater);
  assert.match(text, /cite item ids exactly as given/i);
  assert.match(text, /Never output URLs/);
  assert.match(text, /Prefer updating an open story/);
  assert.match(text, /at most one story/);
  assert.match(
    text,
    new RegExp(`claims: at most ${DIGEST_CLAIM_CAP} per story`),
  );
  assert.match(text, /must fit the output limit/);
  assert.match(text, /Second paragraph\./);
  assert.match(text, /- humanitarian-casualties: Humanitarian/);
  assert.match(text, /^Khan Younis \(Khan Yunis\)$/m);
  assert.match(text, /^- iran: Iran \(Tehran, IRGC\)$/m);
  assert.match(text, /^- oman: Oman$/m);
  assert.match(text, /kind: "event"/);
  assert.match(text, /actorIds:/);
  assert.doesNotMatch(text, /27\.18|56\.27/);
  assert.equal(buildDigestInstructions(theater), text, 'stable across runs');
});

test('with prompt-flagged places the instructions list only those and say more are known', () => {
  const text = buildDigestInstructions({
    ...theater,
    gazetteer: [
      { ...theater.gazetteer[0], prompt: true },
      theater.gazetteer[1],
    ],
  });
  assert.match(text, /^Bandar Abbas$/m);
  assert.doesNotMatch(text, /Khan Younis|Khan Yunis|بندرعباس/);
  assert.match(text, /not listed here/);
  // Without a flag the heading is unchanged.
  assert.doesNotMatch(buildDigestInstructions(theater), /not listed here/);
});

test('the schema is strict: every object closed, every key required, nullables via anyOf', () => {
  const schema = digestSchema(['war-military']);
  const story = schema.properties.stories.items;
  assert.equal(schema.additionalProperties, false);
  assert.equal(story.additionalProperties, false);
  assert.deepEqual(
    [...story.required].sort(),
    Object.keys(story.properties).sort(),
  );
  assert.deepEqual(story.properties.category.enum, ['war-military']);
  assert.deepEqual(story.properties.lat, {
    anyOf: [{ type: 'number' }, { type: 'null' }],
  });
  const claim = story.properties.claims.items;
  assert.equal(claim.additionalProperties, false);
  assert.deepEqual(
    [...claim.required].sort(),
    Object.keys(claim.properties).sort(),
  );
  assert.doesNotMatch(
    JSON.stringify(schema),
    /minimum|maximum|maxLength|minLength|"url"/,
  );
});

test('unknown ids are dropped and counted; stories without valid ids are rejected', () => {
  const { stories, counts } = validateDigestOutput(
    {
      stories: [
        storyOut({ itemIds: ['a', 'ghost', 'b', 'a'] }),
        storyOut({ title: 'Second', itemIds: ['b', 'ghost2'] }),
        storyOut({ title: 'Nothing real', itemIds: ['ghost3'] }),
        null,
      ],
    },
    {
      knownItemIds: new Set(['a', 'b']),
      openStories: new Map(),
      categoryIds: ['war-military'],
      actorIds: ['iran'],
      nowMs: NOW,
    },
  );
  assert.equal(stories.length, 1);
  assert.deepEqual(stories[0].itemIds, ['a', 'b']);
  assert.deepEqual(counts, {
    droppedItemIds: 3,
    duplicateItemIds: 1,
    rejectedStories: 3,
    unknownStoryIds: 0,
    clampedCategories: 0,
    droppedActorIds: 0,
  });
});

test('kind defaults to event; unknown actor ids are dropped and counted', () => {
  const { stories, counts } = validateDigestOutput(
    {
      stories: [
        storyOut({
          itemIds: ['a'],
          kind: 'development',
          actorIds: ['oman', 'iran', 'oman'],
        }),
        storyOut({ itemIds: ['b'], kind: 'rumour', actorIds: ['hamas', 7] }),
        storyOut({ itemIds: ['c'], kind: undefined, actorIds: undefined }),
      ],
    },
    {
      knownItemIds: new Set(['a', 'b', 'c']),
      openStories: new Map(),
      categoryIds: ['war-military'],
      actorIds: ['iran', 'oman'],
      nowMs: NOW,
    },
  );
  assert.deepEqual(
    stories.map((story) => [story.kind, story.actorIds]),
    [
      ['development', ['oman', 'iran']],
      ['event', []],
      ['event', []],
    ],
  );
  assert.equal(counts.droppedActorIds, 2);
});

test('the schema offers the two kinds and only the theater actor ids', () => {
  const story = digestSchema(['war-military'], ['iran', 'oman']).properties
    .stories.items;
  assert.deepEqual(story.properties.kind, {
    type: 'string',
    enum: ['event', 'development'],
  });
  assert.deepEqual(story.properties.actorIds.items.enum, ['iran', 'oman']);
  assert.ok(story.required.includes('kind'));
  assert.ok(story.required.includes('actorIds'));
  // A theater with no actors still gets a valid (empty-enum-free) schema.
  assert.deepEqual(
    digestSchema(['war-military']).properties.stories.items.properties.actorIds
      .items,
    { type: 'string' },
  );
});

test('open stories in the input carry their kind and actor ids', async () => {
  let input;
  await runDigest(
    runOptions(
      async (url, init) => {
        input = JSON.parse(init.body).input[0].content;
        return Response.json(completed([storyOut()]));
      },
      {
        openStories: [
          {
            id: 'st_talks',
            title: 'Talks in Muscat',
            category: 'war-military',
            place: { name: 'Muscat' },
            eventAt: null,
            itemIds: ['a'],
            claims: [],
            status: 'open',
            updatedAt: new Date(NOW).toISOString(),
            kind: 'development',
            actorIds: ['oman'],
          },
        ],
      },
    ),
  );
  assert.match(input, /"kind":"development","actorIds":\["oman"\]/);
});

test('story ids continue only for open stories; categories clamp; URLs and bad values are removed', () => {
  const open = new Map([
    ['st_open', { id: 'st_open', category: 'humanitarian-casualties' }],
  ]);
  const { stories, counts } = validateDigestOutput(
    {
      stories: [
        storyOut({ id: 'st_open', category: 'sports', itemIds: ['a'] }),
        storyOut({ id: 'st_open', itemIds: ['b'] }),
        storyOut({
          id: 'st_invented',
          itemIds: ['c'],
          title: 'See https://evil.example/x for more',
          lat: 95,
          lon: 10,
          eventAt: '2027-01-01T00:00:00Z',
          status: 'archived',
          claims: [{ text: 'x', actor: '', type: 'rumour', itemIds: ['c'] }],
        }),
      ],
    },
    {
      knownItemIds: new Set(['a', 'b', 'c']),
      openStories: open,
      categoryIds: ['war-military', 'humanitarian-casualties'],
      nowMs: NOW,
    },
  );
  assert.equal(stories[0].id, 'st_open');
  assert.equal(stories[0].category, 'humanitarian-casualties');
  assert.equal(
    stories[1].id,
    null,
    'a second claim on one open id becomes a new story',
  );
  assert.equal(stories[2].id, null);
  assert.equal(stories[2].title, 'See for more');
  assert.equal(stories[2].lat, null);
  assert.equal(stories[2].lon, null);
  assert.equal(stories[2].eventAt, null);
  assert.equal(stories[2].status, 'open');
  assert.deepEqual(stories[2].claims, [
    { text: 'x', actor: null, type: 'other', itemIds: ['c'] },
  ]);
  assert.equal(counts.unknownStoryIds, 2);
  assert.equal(counts.clampedCategories, 1);
});

test('malformed JSON fails the run but still reports what the call cost', async () => {
  const body = completed([]);
  body.output[0].content[0].text = '{"stories": [ unterminated';
  await assert.rejects(
    runDigest(runOptions(async () => Response.json(body))),
    (error) =>
      error.code === 'malformed_output' && error.cost.costUsd === 0.122,
  );
  const wrongShape = completed([]);
  wrongShape.output[0].content[0].text = '{"items": []}';
  await assert.rejects(
    runDigest(runOptions(async () => Response.json(wrongShape))),
    (error) =>
      error.code === 'malformed_output' && error.cost.costUsd === 0.122,
  );
  assert.deepEqual(parseDigestText('```json\n{"stories":[]}\n```'), {
    stories: [],
  });
});

test('claims are capped per story to keep the answer inside the output limit', () => {
  const claims = Array.from({ length: 9 }, (_, i) => ({
    text: `Claim ${i}`,
    actor: null,
    type: 'statement',
    itemIds: ['a'],
  }));
  const { stories } = validateDigestOutput(
    { stories: [storyOut({ itemIds: ['a'], claims })] },
    {
      knownItemIds: new Set(['a']),
      openStories: new Map(),
      categoryIds: ['war-military'],
      nowMs: NOW,
    },
  );
  assert.equal(DIGEST_CLAIM_CAP, 5);
  assert.deepEqual(
    stories[0].claims.map((claim) => claim.text),
    ['Claim 0', 'Claim 1', 'Claim 2', 'Claim 3', 'Claim 4'],
  );
});

test('an answer cut off at the output limit fails as truncated and keeps its cost', async () => {
  const body = completed([], { status: 'incomplete' });
  body.output[0].content[0].text = '{"stories": [{"id": null, "title": "Cut';
  await assert.rejects(
    runDigest(runOptions(async () => Response.json(body))),
    (error) => {
      assert.equal(error.code, 'truncated');
      assert.match(error.message, /64,000-token output limit/);
      assert.equal(error.cost.costUsd, 0.122);
      assert.equal(error.model, 'anthropic/claude-sonnet-5-5');
      return true;
    },
  );
});

test('a missing key never reaches the network', async () => {
  let called = false;
  await assert.rejects(
    runDigest(
      runOptions(
        async () => {
          called = true;
        },
        { apiKey: '' },
      ),
    ),
    { code: 'no_key' },
  );
  assert.equal(called, false);
});

test('model and HTTP errors map to codes without echoing the key', async () => {
  for (const [response, code] of [
    [
      new Response(
        JSON.stringify({
          error: { message: 'bad key', type: 'auth', code: 401 },
        }),
        { status: 401 },
      ),
      'auth',
    ],
    [
      new Response(
        JSON.stringify({
          error: {
            message: 'slow down',
            type: 'request_rate_limit_exceeded',
            code: 429,
          },
        }),
        { status: 429 },
      ),
      'rate_limited',
    ],
    [new Response('<html>oops</html>', { status: 502 }), 'upstream'],
    [
      Response.json(
        completed([], {
          status: 'failed',
          error: { message: 'model overloaded' },
        }),
      ),
      'model_error',
    ],
  ]) {
    await assert.rejects(
      runDigest(runOptions(async () => response)),
      (error) => {
        assert.equal(error.code, code);
        assert.doesNotMatch(error.message, /pplx-test-secret/);
        return true;
      },
    );
  }
  await assert.rejects(
    runDigest(
      runOptions(async () => {
        throw new TypeError('fetch failed');
      }),
    ),
    { code: 'network' },
  );
});

test('a response without a reported cost is estimated from tokens and flagged', () => {
  assert.deepEqual(
    responseCost({
      usage: { input_tokens: 1_000_000, output_tokens: 100_000 },
    }),
    {
      costUsd: 3,
      estimated: true,
      inputTokens: 1_000_000,
      outputTokens: 100_000,
    },
  );
  assert.equal(responseCost({}).costUsd, 0);
});

test('over the cap, non-starred sources lose their oldest items first', () => {
  const items = [
    item('n-new', 'irna', 1),
    item('n-old', 'irna', 300),
    item('s-new', 'centcom', 2),
    item('s-old', 'centcom', 400),
  ];
  const kept = selectDigestItems(items, sourcesById, 3);
  assert.deepEqual(kept.items.map((i) => i.id).sort(), [
    'n-new',
    's-new',
    's-old',
  ]);
  assert.equal(kept.leftOut, 1);
  const tight = selectDigestItems(items, sourcesById, 1);
  assert.deepEqual(
    tight.items.map((i) => i.id),
    ['s-new'],
  );
  assert.equal(tight.leftOut, 3);
});

test('open stories for the input are the most recently updated open ones', () => {
  const stories = [
    { id: 'old', status: 'open', updatedAt: '2026-10-25T00:00:00Z' },
    { id: 'closed', status: 'closed', updatedAt: '2026-10-26T11:00:00Z' },
    { id: 'new', status: 'open', updatedAt: '2026-10-26T10:00:00Z' },
  ];
  assert.deepEqual(
    selectOpenStories(stories, 1).map((s) => s.id),
    ['new'],
  );
  assert.deepEqual(
    selectOpenStories(stories).map((s) => s.id),
    ['new', 'old'],
  );
});

test('a timed-out or cut-off call is charged an estimate, so the budget still counts it', async () => {
  const timedOut = async () => {
    throw new DOMException('timed out', 'TimeoutError');
  };
  const cutOff = async () => ({
    ok: true,
    status: 200,
    text: async () => {
      throw new TypeError('terminated');
    },
  });
  const refused = async () => {
    throw new TypeError('fetch failed');
  };
  const worstOutput =
    (DIGEST_MAX_OUTPUT_TOKENS * DIGEST_FALLBACK_PRICE_PER_MTOK.output) / 1e6;
  for (const [fetchImpl, code] of [
    [timedOut, 'timeout'],
    [cutOff, 'network'],
  ]) {
    await assert.rejects(runDigest(runOptions(fetchImpl)), (error) => {
      assert.equal(error.code, code);
      assert.equal(error.cost.estimated, true);
      assert.ok(error.cost.costUsd > worstOutput, String(error.cost.costUsd));
      assert.ok(error.cost.inputTokens > 0);
      return true;
    });
  }
  // A connection that never opened was never billed.
  await assert.rejects(
    runDigest(runOptions(refused)),
    (error) => error.code === 'network' && error.cost === undefined,
  );
});

test('reader answers require their own story evidence and leave the story intact', () => {
  const question = {
    question: 'Why does the closure matter?',
    answer: 'A closure could divert commercial traffic.',
    basis: 'analysis',
    sourceItemIds: ['a', 'a'],
  };
  const raw = {
    stories: [
      storyOut({
        itemIds: ['a'],
        readingPriority: 'high',
        whyReadFirst: 'The closure could divert commercial traffic.',
        whyNow: 'The port authority issued a closure order.',
        uncertainty: 'The duration of the closure is unclear.',
        contextQuestion: question,
        followUpQuestions: [
          {
            ...question,
            question: 'Which ships are affected?',
            sourceItemIds: ['a', 'b'],
          },
          {
            ...question,
            question: 'When will the port reopen?',
            basis: 'uncertain',
          },
        ],
      }),
    ],
  };
  const options = {
    knownItemIds: new Set(['a', 'b']),
    openStories: new Map(),
    categoryIds: ['war-military'],
    nowMs: NOW,
  };
  const {
    stories: [story],
  } = validateDigestOutput(raw, options);
  assert.deepEqual(story.contextQuestion, {
    ...question,
    sourceItemIds: ['a'],
  });
  assert.deepEqual(
    story.followUpQuestions.map(({ question }) => question),
    ['When will the port reopen?'],
  );
  assert.equal(story.readingPriority, 'high');
  assert.equal(story.whyNow, raw.stories[0].whyNow);
  assert.equal(story.uncertainty, raw.stories[0].uncertainty);
  raw.stories[0].contextQuestion = { ...question, basis: 'unknown' };
  const {
    stories: [withoutContext],
  } = validateDigestOutput(raw, options);
  assert.equal(withoutContext.title, story.title);
  assert.equal(withoutContext.contextQuestion, undefined);
  raw.stories[0].contextQuestion = {
    ...question,
    answer: 'Long answer. '.repeat(40),
  };
  const {
    stories: [withoutClippedAnswer],
  } = validateDigestOutput(raw, options);
  assert.equal(withoutClippedAnswer.contextQuestion, undefined);
});

test('a linked older item is only answer evidence when a cited claim was supplied', async () => {
  const contextQuestion = {
    question: 'What did the port operator say?',
    answer: 'The port operator said the crossing opened.',
    basis: 'reported',
    sourceItemIds: ['b'],
  };
  const prior = {
    id: 'st_prior',
    status: 'open',
    updatedAt: new Date(NOW).toISOString(),
    itemIds: ['b'],
    claims: [],
  };
  const fetchImpl = async () =>
    Response.json(completed([storyOut({ id: prior.id, contextQuestion })]));
  const options = runOptions(fetchImpl, {
    openStories: [prior],
    newItems: [item('a')],
  });
  const withoutClaim = await runDigest(options);
  assert.deepEqual(withoutClaim.stories[0].itemIds, ['a', 'b']);
  assert.equal(withoutClaim.stories[0].contextQuestion, undefined);
  prior.claims = [{ text: contextQuestion.answer, itemIds: ['b'] }];
  const withClaim = await runDigest(options);
  assert.deepEqual(withClaim.stories[0].contextQuestion, contextQuestion);
});
