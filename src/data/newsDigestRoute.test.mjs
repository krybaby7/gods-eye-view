import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createClaudeNewsModel } from '../../server/providers/news/digest/claude.js';
import { createSearchAgents } from '../../server/providers/search/agents/index.js';
import { createSearchService } from '../../server/providers/search/index.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createGdeltQueue } from '../../server/providers/news/fetchers/gdeltDomain.js';
import { createGdeltFileFeed } from '../../server/providers/news/fetchers/gdeltFiles.js';
import {
  createNewsService,
  newsProxy,
} from '../../server/providers/news/index.js';
import { gdeltDataResponse, gkgZip } from '../testSupport/gdeltFiles.mjs';
import { newsRootWithGdelt } from '../testSupport/newsRoot.mjs';

const NOW = Date.parse('2026-10-26T12:00:00Z');
const KEY = 'pplx-fixture-secret';

/**
 * Feeds answer with one headline each; Perplexity groups what it is sent.
 * Brief calls (the second call after a digest) go to their own double and
 * are logged as `api.perplexity.ai#brief`.
 */
function upstream({ perplexity, brief, calls }) {
  return async (raw, init) => {
    const url = new URL(raw);
    const body = url.hostname === 'api.perplexity.ai' && JSON.parse(init.body);
    if (body?.response_format?.json_schema?.name === 'situation_brief') {
      calls.push('api.perplexity.ai#brief');
      return brief(body, init);
    }
    calls.push(url.hostname);
    if (url.hostname === 'api.perplexity.ai') return perplexity(body, init);
    // CENTCOM has no current feed and arrives through GDELT's files.
    if (url.hostname === 'data.gdeltproject.org')
      return gdeltDataResponse(url, {
        latest: '20261026080000',
        files: {
          20261026080000: gkgZip('20261026080000', [
            [
              'https://www.centcom.mil/story',
              'CENTCOM strikes drone storage site near Bandar Abbas',
            ],
          ]),
        },
      });
    if (url.hostname === 'api.gdeltproject.org')
      return Response.json({
        articles: url.searchParams.get('query').includes('domainis:centcom.mil')
          ? [
              {
                url: 'https://www.centcom.mil/story',
                title: 'CENTCOM strikes drone storage site near Bandar Abbas',
                seendate: '20261026T080000Z',
                language: 'English',
              },
            ]
          : [],
      });
    if (url.hostname === 't.me') return new Response('<html></html>');
    const title =
      url.hostname === 'en.irna.ir'
        ? 'Explosion at Bandar Abbas port warehouse, officials say; Saudi Arabia urges calm'
        : url.hostname === 'www.aljazeera.com'
          ? 'Blast reported at Iranian port of Bandar Abbas as Saudi Arabia watches'
          : `${url.hostname} unrelated headline`;
    return new Response(
      `<rss><channel><item><title>${title}</title><link>https://${url.hostname}/story</link><pubDate>Mon, 26 Oct 2026 08:00:00 GMT</pubDate></item></channel></rss>`,
    );
  };
}

/** A Perplexity double that cites the three Bandar Abbas items. */
function groupingModel(costs = []) {
  return (body) => {
    const input = body.input[0].content;
    const items = JSON.parse(
      input.slice(input.indexOf('New items')).replace(/^[^\n]*\n/, ''),
    );
    const pick = (publisher) =>
      items.find((item) => item.publisher === publisher)?.id;
    const ids = [
      pick('US Central Command'),
      pick('IRNA'),
      pick('Al Jazeera English'),
      'invented-id',
    ];
    const cost = costs.shift() ?? 0.15;
    return Response.json({
      id: 'resp_fixture',
      object: 'response',
      model: 'anthropic/claude-sonnet-5-5',
      status: 'completed',
      output: [
        {
          type: 'message',
          role: 'assistant',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                stories: [
                  {
                    id: null,
                    title: 'Strike reported at Bandar Abbas port',
                    summary:
                      'CENTCOM said it struck a drone storage site. IRNA said a warehouse exploded.',
                    category: 'war-military',
                    placeName: 'Bandar Abbas',
                    lat: 27.2,
                    lon: 56.3,
                    eventAt: '2026-10-26T03:00:00Z',
                    itemIds: ids,
                    claims: [
                      {
                        text: 'A blast hit the port',
                        actor: null,
                        type: 'occurrence',
                        itemIds: [ids[1], ids[2]],
                      },
                      {
                        text: 'CENTCOM conducted the strike',
                        actor: 'US',
                        type: 'attribution',
                        itemIds: [ids[0]],
                      },
                    ],
                    whatsNew: '',
                    readingPriority: 'normal',
                    whyReadFirst:
                      'The accounts differ on what the port strike hit.',
                    whyNow: 'CENTCOM issued an account of the strike.',
                    uncertainty: 'The target is disputed.',
                    contextQuestion: {
                      question: 'What did the strike hit?',
                      answer:
                        'CENTCOM said it hit drone storage. IRNA described a warehouse explosion.',
                      basis: 'reported',
                      sourceItemIds: [ids[0], ids[1]],
                    },
                    followUpQuestions: [],
                    contradictions: [
                      'IRNA says a civilian warehouse; CENTCOM says a drone storage site.',
                    ],
                    status: 'open',
                    kind: 'event',
                    actorIds: ['united-states', 'iran', 'saudi-arabia'],
                  },
                ],
              }),
            },
          ],
        },
      ],
      usage: {
        input_tokens: 30000,
        output_tokens: 4000,
        total_tokens: 34000,
        cost: {
          currency: 'USD',
          input_cost: cost / 2,
          output_cost: cost / 2,
          total_cost: cost,
        },
      },
    });
  };
}

/**
 * A brief double that cites the first story it is sent, plus one invented
 * id. `answers` queues per-call overrides: `{status}`, `{cost}`, or actor
 * lines as functions of the cited ids: `{actorRoles, newActors}`.
 */
function briefModel(answers = [], requests = []) {
  return (body) => {
    requests.push(body);
    const input = body.input[0].content;
    const stories = JSON.parse(
      input.slice(input.indexOf('Stories (')).split('\n')[1],
    );
    const {
      status = 'completed',
      cost = 0.12,
      actorRoles = () => [],
      newActors = () => [],
    } = answers.shift() ?? {};
    const cite = [stories[0].id, 'st_invented'];
    const line = (text) => ({ text, storyIds: cite });
    return Response.json({
      id: 'resp_brief',
      object: 'response',
      model: 'anthropic/claude-sonnet-5-5',
      status,
      output: [
        {
          type: 'message',
          role: 'assistant',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                headline: line('A strike was reported at Bandar Abbas port.'),
                changes: [
                  line('CENTCOM and IRNA describe the target differently.'),
                ],
                trigger: null,
                tracks: [
                  {
                    id: 'military',
                    state: 'unclear',
                    reason: 'One strike reported.',
                    storyIds: cite,
                  },
                ],
                affected: [],
                scenarios: [],
                unknowns: [line('What was hit is disputed.')],
                actorRoles: actorRoles(cite),
                newActors: newActors(cite),
              }),
            },
          ],
        },
      ],
      usage: {
        input_tokens: 20000,
        output_tokens: 4800,
        output_tokens_details: { reasoning_tokens: 3200 },
        cost: { currency: 'USD', total_cost: cost },
      },
    });
  };
}

async function setup(
  t,
  {
    env = {},
    perplexity = groupingModel(),
    brief = briefModel(),
    digestRunner,
    theaterId,
    claudeOptions,
  } = {},
) {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'gev-news-digest-route-'));
  t.after(() => rm(cacheDir, { recursive: true, force: true }));
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'log', () => {});
  const calls = [];
  const options = {
    root: await newsRootWithGdelt(t),
    cacheDir,
    now: () => NOW,
    env: {
      NEWS_DIGEST_AGENT: 'perplexity',
      PERPLEXITY_API_KEY: KEY,
      NEWS_GDELT_FILES: 'on',
      ...env,
    },
    claudeOptions,
    fetchImpl: upstream({ perplexity, brief, calls }),
    gdeltQueue: createGdeltQueue({ sleep: async () => {} }),
    gdeltFiles: createGdeltFileFeed({ log: () => {} }),
    timers: { setInterval: () => ({}), clearInterval() {} },
    ...(digestRunner ? { digestRunner } : {}),
  };
  const news = createNewsService(options);
  await news.snapshot(theaterId);
  await (await news.context(theaterId)).collector.collectAll();
  return { news, calls, options };
}

test('collection never calls the model; only an explicit digest does', async (t) => {
  const { calls } = await setup(t);
  assert.equal(calls.includes('api.perplexity.ai'), false);
});

test('a digest turns items into a story with code-owned fields', async (t) => {
  const { news, calls } = await setup(t);
  const before = await news.snapshot();
  assert.equal(before.digest.disabledReason, null);
  assert.equal(before.digest.keyConfigured, true);
  assert.equal(
    JSON.stringify(before).includes(KEY),
    false,
    'the key never leaves the server',
  );
  const { status, body } = await news.requestDigest();
  assert.equal(status, 200);
  assert.equal(calls.filter((host) => host === 'api.perplexity.ai').length, 1);
  assert.equal(body.run.status, 'ok');
  assert.equal(body.run.costUsd, 0.15);
  assert.equal(body.run.model, 'anthropic/claude-sonnet-5-5');
  assert.equal(body.run.storiesCreated, 1);
  assert.equal(body.run.droppedItemIds, 1, 'the invented id was dropped');
  assert.equal(body.run.itemCount, before.items.length);
  assert.equal(body.run.unassignedCount, before.items.length - 3);
  assert.equal(body.run.farMatches, 0);

  const after = await news.snapshot();
  const [story] = after.stories;
  assert.match(story.id, /^st_[0-9a-f]{8}$/);
  assert.equal(story.itemIds.length, 3);
  assert.deepEqual(story.location, {
    lat: 27.1832,
    lon: 56.2666,
    precision: 'city',
    method: 'gazetteer',
    name: 'Bandar Abbas',
  });
  // The snapshot groups it under its country, placed at the country row.
  assert.deepEqual(story.hotspot, {
    key: 'country:Iran',
    label: 'Iran',
    kind: 'country',
    lat: 32.43,
    lon: 53.69,
  });
  assert.deepEqual(story.perspectives, [
    'international-regional',
    'iran-state',
    'us-mil',
  ]);
  assert.equal(story.sourceCount, 3);
  // Al Jazeera (independent, international) with IRNA (iran) corroborates,
  // which outranks the recorded contradiction.
  assert.equal(story.verification, 'corroborated');
  assert.deepEqual(
    story.claims.map((claim) => claim.status),
    ['corroborated', 'participant-claim'],
  );
  assert.equal(after.lastRun.id, body.run.id);
  // The brief that followed the digest counts toward the same budget.
  assert.equal(after.budget.spentTodayUsd, 0.27);
  assert.equal(after.budget.remainingUsd, 1.73);
  assert.equal(after.budget.lastRunCostUsd, 0.15);
  assert.equal(after.budget.lastBriefCostUsd, 0.12);
  const cited = new Set(story.itemIds);
  for (const item of after.items) {
    assert.ok(item.digestedAt, 'every processed item is marked');
    assert.equal(item.storyId, cited.has(item.id) ? story.id : null);
  }
  assert.equal(after.digest.disabledReason, 'nothing_new');
});

test('nothing new skips without calling the model and records the skip', async (t) => {
  const { news, calls } = await setup(t);
  await news.requestDigest();
  const { status, body } = await news.requestDigest();
  assert.equal(status, 200);
  assert.equal(body.skipped, true);
  assert.equal(body.message, 'Nothing new since the last digest');
  assert.equal(calls.filter((host) => host === 'api.perplexity.ai').length, 1);
  assert.equal((await news.snapshot()).lastRun.status, 'skipped');
});

test('no key answers 503 and never reaches Perplexity', async (t) => {
  const { news, calls } = await setup(t, { env: { PERPLEXITY_API_KEY: '' } });
  const snapshot = await news.snapshot();
  assert.equal(snapshot.digest.disabledReason, 'no_key');
  assert.deepEqual(await news.requestDigest(), {
    status: 503,
    body: { error: 'no_key', keyRequired: true },
  });
  assert.equal(calls.includes('api.perplexity.ai'), false);
});

test('one run in flight at a time', async (t) => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const model = groupingModel();
  const { news } = await setup(t, {
    perplexity: async (body, init) => {
      await gate;
      return model(body, init);
    },
  });
  const first = news.requestDigest();
  await new Promise((resolve) => setImmediate(resolve));
  const snapshot = await news.snapshot();
  assert.equal(snapshot.digest.running, true);
  assert.equal(snapshot.digest.disabledReason, 'in_flight');
  const second = await news.requestDigest();
  assert.equal(second.status, 409);
  assert.equal(second.body.error, 'in_flight');
  release();
  assert.equal((await first).status, 200);
});

test("the daily budget refuses runs once today's costs reach it", async (t) => {
  const { news, options } = await setup(t, {
    env: { NEWS_DIGEST_DAILY_BUDGET_USD: '0.10' },
  });
  assert.equal((await news.requestDigest()).status, 200);
  // New items arrive; the spent 0.15 already exceeds 0.10.
  const ctx = await news.context();
  ctx.store.ingest(
    [
      {
        sourceId: 'reuters',
        title: 'Fresh item',
        url: 'https://reuters.com/fresh',
        publishedAt: '2026-10-26T11:00:00Z',
        transport: 'gdelt-domain',
      },
    ],
    ctx.registry.sourcesById,
  );
  const refused = await news.requestDigest();
  assert.equal(refused.status, 429);
  assert.equal(refused.body.error, 'over_budget');
  assert.match(refused.body.reason, /\$0\.15 of the \$0\.10 daily budget/);
  assert.equal((await news.snapshot()).digest.disabledReason, 'over_budget');
  assert.equal(options.env.NEWS_DIGEST_DAILY_BUDGET_USD, '0.10');
});

test('a failed run is recorded with what it cost and counts toward the budget', async (t) => {
  const { news } = await setup(t, {
    digestRunner: async () => {
      throw Object.assign(new Error('digest output was not valid JSON'), {
        code: 'malformed_output',
        cost: {
          costUsd: 0.2,
          estimated: false,
          inputTokens: 1,
          outputTokens: 1,
        },
        model: 'anthropic/claude-sonnet-5-5',
      });
    },
  });
  const { status, body } = await news.requestDigest();
  assert.equal(status, 502);
  assert.equal(body.error, 'malformed_output');
  assert.equal(body.run.status, 'failed');
  assert.equal(body.run.costUsd, 0.2);
  const snapshot = await news.snapshot();
  assert.equal(snapshot.budget.spentTodayUsd, 0.2);
  assert.deepEqual(snapshot.stories, []);
  assert.ok(
    snapshot.items.every((item) => item.digestedAt === null),
    'items stay undigested',
  );
});

test('stories survive a restart, with cited items kept after the item store drops them', async (t) => {
  const { news, options } = await setup(t);
  await news.requestDigest();
  const restarted = createNewsService({
    ...options,
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  const snapshot = await restarted.snapshot();
  assert.equal(snapshot.stories.length, 1);
  const [story] = snapshot.stories;
  assert.equal(story.readingPriority, 'normal');
  assert.equal(story.whyNow, 'CENTCOM issued an account of the strike.');
  assert.equal(story.contextQuestion.basis, 'reported');
  assert.equal(story.contextQuestion.sourceItemIds.length, 2);
  assert.ok(
    story.contextQuestion.sourceItemIds.every((id) =>
      story.itemIds.includes(id),
    ),
  );
  assert.equal(snapshot.lastDigest.status, 'ok');
  await restarted.stop();
});

function install(plugin) {
  let handler;
  plugin.configureServer({
    httpServer: new EventEmitter(),
    middlewares: { use: (route, callback) => (handler = callback) },
  });
  return async (url, { method = 'POST', headers = {} } = {}) => {
    const res = {
      headersSent: false,
      statusCode: 200,
      headers: {},
      writeHead(status, h) {
        Object.assign(this, {
          statusCode: status,
          headers: h,
          headersSent: true,
        });
      },
      setHeader(name, value) {
        this.headers[name] = value;
      },
      end(body) {
        this.body = JSON.parse(body);
      },
    };
    await handler(
      {
        url,
        method,
        headers: { host: 'localhost:5173', ...headers },
        socket: { remoteAddress: '127.0.0.1' },
      },
      res,
    );
    return res;
  };
}

test('the digest route is POST-only, same-site gated and rate limited', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'gev-news-digest-gate-'));
  t.after(() => rm(cacheDir, { recursive: true, force: true }));
  const request = install(
    newsProxy({
      cacheDir,
      env: { NEWS_DIGEST_AGENT: 'perplexity' },
      fetchImpl: async () => new Response('', { status: 503 }),
      timers: { setInterval: () => ({}), clearInterval() {} },
    }),
  );
  assert.equal((await request('/digest', { method: 'GET' })).statusCode, 405);
  const crossSite = await request('/digest', {
    headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' },
  });
  assert.equal(crossSite.statusCode, 403);
  const statuses = [];
  for (let i = 0; i < 6; i++)
    statuses.push((await request('/digest')).statusCode);
  assert.deepEqual(statuses, [503, 503, 503, 503, 429, 429]);
});

test('two Refreshes in the same moment make one paid call', async (t) => {
  let modelCalls = 0;
  const model = groupingModel();
  const { news } = await setup(t, {
    perplexity: async (body, init) => {
      modelCalls++;
      return model(body, init);
    },
  });
  const results = await Promise.all([
    news.requestDigest(),
    news.requestDigest(),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal(modelCalls, 1);
});

/** New items arrive after a digest, so Refresh has something to do. */
function arrive(ctx, title) {
  ctx.store.ingest(
    [
      {
        sourceId: 'reuters',
        title,
        url: `https://reuters.com/${encodeURIComponent(title)}`,
        publishedAt: '2026-10-26T11:00:00Z',
        transport: 'gdelt-domain',
      },
    ],
    ctx.registry.sourcesById,
  );
}

test('a successful digest is followed by one brief in the same Refresh', async (t) => {
  const { news, calls } = await setup(t);
  const before = await news.snapshot();
  assert.equal(before.brief, null);
  assert.equal(before.briefRun, null);
  assert.equal(before.theater.situationBrief, true);
  assert.equal(before.theater.actors.length, 16);
  assert.equal(before.theater.drivers.length, 3);
  assert.deepEqual(
    before.theater.tracks.map((track) => track.id),
    ['military', 'diplomatic', 'humanitarian'],
  );
  const { status, body } = await news.requestDigest();
  assert.equal(status, 200);
  assert.deepEqual(
    calls.filter((host) => host.startsWith('api.perplexity.ai')),
    ['api.perplexity.ai', 'api.perplexity.ai#brief'],
  );
  assert.equal(body.briefRun.kind, 'brief');
  assert.equal(body.briefRun.status, 'ok');
  assert.equal(body.briefRun.digestRunId, body.run.id);
  assert.equal(body.briefRun.costUsd, 0.12);
  assert.equal(body.briefRun.reasoningTokens, 3200);
  assert.equal(body.briefRun.storiesSent, 1);
  assert.equal(body.briefRun.droppedStoryIds, 4, 'the invented id, each line');
  assert.equal(body.briefRun.droppedLines, 0);
  const after = await news.snapshot();
  const [story] = after.stories;
  assert.equal(after.brief.digestRunId, body.run.id);
  assert.deepEqual(after.brief.headline, {
    text: 'A strike was reported at Bandar Abbas port.',
    storyIds: [story.id],
  });
  assert.equal(after.briefRun.id, body.briefRun.id);
  assert.equal(after.lastRun.id, body.run.id, 'lastRun stays the digest');
  assert.deepEqual(after.briefStatus, {
    digestsBehind: 0,
    retryable: false,
    retryDisabledReason: null,
  });
});

test('a theater with the Situation Brief off runs and records no brief after a digest', async (t) => {
  const { news, calls } = await setup(t, { theaterId: 'world' });
  const before = await news.snapshot('world');
  assert.equal(before.theater.id, 'world');
  assert.equal(before.theater.situationBrief, false);
  const { status, body } = await news.requestDigest('world');
  assert.equal(status, 200);
  assert.equal(body.run.status, 'ok');
  assert.equal(body.briefRun, null);
  assert.deepEqual(
    calls.filter((host) => host.startsWith('api.perplexity.ai')),
    ['api.perplexity.ai'],
  );
  const after = await news.snapshot('world');
  assert.equal(after.stories.length, 1);
  assert.equal(after.brief, null);
  assert.equal(after.briefRun, null, 'no brief run is recorded');
  assert.deepEqual(after.briefStatus, {
    digestsBehind: null,
    retryable: false,
    retryDisabledReason: null,
  });
  const retry = await news.requestBrief('world');
  assert.equal(retry.status, 409);
  assert.equal(retry.body.error, 'brief_off');
  assert.equal(calls.includes('api.perplexity.ai#brief'), false);
});

test('a failed digest runs no brief', async (t) => {
  const { news, calls } = await setup(t, {
    digestRunner: async () => {
      throw Object.assign(new Error('boom'), { code: 'upstream' });
    },
  });
  assert.equal((await news.requestDigest()).status, 502);
  assert.equal(calls.includes('api.perplexity.ai#brief'), false);
  const snapshot = await news.snapshot();
  assert.equal(snapshot.briefRun, null);
  assert.equal(snapshot.briefStatus.retryable, false);
});

test('a failed brief keeps the stories and the previous brief; Retry brief works only after it', async (t) => {
  const { news, calls } = await setup(t, {
    brief: briefModel([{}, { status: 'incomplete', cost: 0.09 }, {}]),
  });
  // Nothing has failed yet: there is nothing to retry.
  assert.equal((await news.requestBrief()).status, 409);
  await news.requestDigest();
  const first = (await news.snapshot()).brief;
  arrive(await news.context(), 'Second strike reported near Bandar Abbas');
  const { status, body } = await news.requestDigest();
  assert.equal(status, 200, 'the digest itself succeeded');
  assert.equal(body.run.status, 'ok');
  assert.equal(body.briefRun.status, 'failed');
  assert.equal(body.briefRun.error, 'truncated');
  assert.equal(body.briefRun.costUsd, 0.09, 'a billed failure keeps its cost');
  const failed = await news.snapshot();
  assert.equal(failed.brief.id, first.id, 'the previous brief stays');
  // The digest's result stands: its run is the latest, its stories remain.
  assert.equal(failed.lastDigest.id, body.run.id);
  assert.equal(failed.stories.length, 1);
  assert.ok(
    failed.items.every((item) => item.digestedAt),
    'the new item was digested',
  );
  assert.deepEqual(failed.briefStatus, {
    digestsBehind: 1,
    retryable: true,
    retryDisabledReason: null,
  });
  assert.equal(failed.budget.spentTodayUsd, 0.51);

  const retry = await news.requestBrief();
  assert.equal(retry.status, 200);
  assert.equal(retry.body.briefRun.status, 'ok');
  const retried = await news.snapshot();
  assert.equal(retried.brief.digestRunId, failed.lastDigest.id);
  assert.equal(retried.briefStatus.digestsBehind, 0);
  assert.equal(retried.briefStatus.retryable, false);
  assert.equal(
    calls.filter((host) => host === 'api.perplexity.ai').length,
    2,
    'Retry brief never runs a digest',
  );
  const again = await news.requestBrief();
  assert.equal(again.status, 409);
  assert.equal(again.body.error, 'nothing_to_retry');
});

test('a brief the budget cannot cover is skipped with its reason', async (t) => {
  const { news, calls } = await setup(t, {
    env: { NEWS_DIGEST_DAILY_BUDGET_USD: '0.30' },
  });
  const { body } = await news.requestDigest();
  assert.equal(body.run.status, 'ok');
  assert.equal(body.briefRun.status, 'skipped');
  assert.equal(body.briefRun.reason, 'over_budget');
  assert.equal(body.briefRun.costUsd, 0);
  assert.match(
    body.briefRun.message,
    /^Brief skipped: \$0\.15 of today's budget left; a brief can cost up to \$0\.\d\d$/,
  );
  assert.equal(calls.includes('api.perplexity.ai#brief'), false);
  const snapshot = await news.snapshot();
  assert.equal(snapshot.briefRun.status, 'skipped');
  assert.equal(snapshot.briefStatus.retryable, true);
  // Retrying still cannot fit the worst case: refused before any call.
  const retry = await news.requestBrief();
  assert.equal(retry.status, 429);
  assert.equal(retry.body.error, 'over_budget');
  assert.equal(calls.includes('api.perplexity.ai#brief'), false);
});

test('the brief survives a restart', async (t) => {
  const { news, options } = await setup(t);
  await news.requestDigest();
  const restarted = createNewsService({
    ...options,
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  const snapshot = await restarted.snapshot();
  assert.equal(snapshot.brief.headline.storyIds.length, 1);
  assert.equal(snapshot.briefRun.status, 'ok');
  await restarted.stop();
});

test('the Retry brief route is POST-only, same-site gated and rate limited', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'gev-news-brief-gate-'));
  t.after(() => rm(cacheDir, { recursive: true, force: true }));
  const request = install(
    newsProxy({
      cacheDir,
      env: { NEWS_DIGEST_AGENT: 'perplexity' },
      fetchImpl: async () => new Response('', { status: 503 }),
      timers: { setInterval: () => ({}), clearInterval() {} },
    }),
  );
  assert.equal((await request('/brief', { method: 'GET' })).statusCode, 405);
  const crossSite = await request('/brief', {
    headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' },
  });
  assert.equal(crossSite.statusCode, 403);
  const statuses = [];
  for (let i = 0; i < 6; i++)
    statuses.push((await request('/brief')).statusCode);
  assert.deepEqual(statuses, [503, 503, 503, 503, 429, 429]);
});

test('briefs move roles only on corroborated stories about that actor and add actors under code-made ids', async (t) => {
  const digests = [];
  const model = groupingModel();
  const { news, options } = await setup(t, {
    perplexity: (body, init) => {
      digests.push(body);
      return model(body, init);
    },
    brief: briefModel([
      {
        actorRoles: (cite) => [
          {
            actorId: 'saudi-arabia',
            role: 'party',
            text: 'Its forces are named in the strike story.',
            storyIds: cite,
          },
          {
            actorId: 'pakistan',
            role: 'party',
            text: 'Said to be sending troops.',
            storyIds: cite,
          },
          {
            actorId: 'united-states',
            role: 'party',
            text: 'CENTCOM said it struck.',
            storyIds: cite,
          },
        ],
        newActors: (cite) => [
          {
            name: 'CENTCOM',
            type: 'institution',
            role: 'party',
            aliases: [],
            text: 'Struck the port.',
            storyIds: cite,
          },
          // Only IRNA's item says "Bandar Abbas port": one group, refused.
          {
            name: 'Bandar Abbas port',
            type: 'institution',
            role: 'affected',
            aliases: ['Shahid Rajaee port'],
            text: 'The port was hit.',
            storyIds: cite,
          },
          // "Bandar Abbas" is in all three items: three groups, added.
          {
            name: 'Bandar Abbas port authority',
            type: 'institution',
            role: 'affected',
            aliases: ['Bandar Abbas'],
            text: 'The port was hit.',
            storyIds: cite,
          },
        ],
      },
    ]),
  });
  const { body } = await news.requestDigest();
  const after = await news.snapshot();
  const [story] = after.stories;
  assert.equal(story.verification, 'corroborated');
  assert.deepEqual(story.actorIds, ['united-states', 'iran', 'saudi-arabia']);
  // Saudi Arabia: corroborated story tagged with it, named by IRNA (Iran)
  // and Al Jazeera (international). Pakistan: not tagged.
  assert.deepEqual(body.briefRun.roleChanges, [
    {
      actorId: 'saudi-arabia',
      from: 'external',
      to: 'party',
      storyIds: [story.id],
    },
  ]);
  assert.deepEqual(body.briefRun.roleChangesHeld, [
    {
      actorId: 'pakistan',
      from: 'mediator',
      to: 'party',
      reason: 'no-corroborated-story',
    },
  ]);
  // "CENTCOM" is an alias of the United States: no duplicate.
  assert.equal(body.briefRun.actorsMerged, 1);
  assert.deepEqual(body.briefRun.actorsRefused, [
    { name: 'Bandar Abbas port', reason: 'named-by-one-perspective-group' },
  ]);
  assert.deepEqual(body.briefRun.actorsAdded, [
    {
      id: 'bandar-abbas-port-authority',
      name: 'Bandar Abbas port authority',
      role: 'affected',
      storyIds: [story.id],
    },
  ]);
  const actors = new Map(after.theater.actors.map((a) => [a.id, a]));
  const saudi = actors.get('saudi-arabia');
  assert.deepEqual(
    [
      saudi.role,
      saudi.startingRole,
      saudi.changedFrom,
      saudi.roleStoryIds,
      saudi.roleSince,
    ],
    ['party', 'external', 'external', [story.id], body.briefRun.finishedAt],
  );
  assert.equal(actors.get('pakistan').role, 'mediator');
  assert.equal(actors.get('pakistan').roleSince, null);
  assert.deepEqual(
    [
      actors.get('bandar-abbas-port-authority').learned,
      actors.get('bandar-abbas-port-authority').type,
    ],
    [true, 'institution'],
  );
  assert.ok(!actors.has('bandar-abbas-port'), 'the refused one is not added');
  assert.equal(after.theater.actors.length, 17);

  // The next digest may tag the learned actor; the next brief sees the roles.
  arrive(
    await news.context(),
    'Port authority describes damage at Bandar Abbas',
  );
  await news.requestDigest();
  const schema = digests.at(-1).response_format.json_schema.schema;
  assert.ok(
    schema.properties.stories.items.properties.actorIds.items.enum.includes(
      'bandar-abbas-port-authority',
    ),
  );
  assert.match(
    digests.at(-1).instructions,
    /^- bandar-abbas-port-authority: Bandar Abbas port authority \(Bandar Abbas\)$/m,
  );

  // Roles and learned actors survive a restart.
  const restarted = createNewsService({
    ...options,
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  const reloaded = new Map(
    (await restarted.snapshot()).theater.actors.map((a) => [a.id, a]),
  );
  assert.equal(reloaded.get('saudi-arabia').role, 'party');
  assert.ok(reloaded.has('bandar-abbas-port-authority'));
  await restarted.stop();
});

const fakeClaudePath = fileURLToPath(
  new URL(
    '../../server/providers/search/agents/fixtures/fake-cli.mjs',
    import.meta.url,
  ),
);
const fakeClaude = (options) => ({
  executable: process.execPath,
  executableArgs: [fakeClaudePath, JSON.stringify(options)],
  env: process.env,
});

test('default Claude uses the plan with no key and ignores historic budget exhaustion', async (t) => {
  const { options, news, calls } = await setup(t, {
    env: { NEWS_DIGEST_DAILY_BUDGET_USD: '0.01' },
  });
  assert.equal((await news.requestDigest()).status, 200);
  const [story] = (await news.snapshot()).stories;
  await news.stop();
  const reply = path.join(options.cacheDir, 'digest-reply.json');
  const briefReply = path.join(options.cacheDir, 'brief-reply.json');
  const response = (structured_output) =>
    JSON.stringify({
      type: 'result',
      subtype: 'success',
      structured_output,
      duration_ms: 65_000,
      usage: { input_tokens: 5, output_tokens: 20 },
      total_cost_usd: 0.02,
    });
  await writeFile(reply, response({ stories: [] }));
  await writeFile(
    briefReply,
    response({
      headline: { text: 'Reported strike at the port', storyIds: [story.id] },
    }),
  );
  const claude = createNewsService({
    ...options,
    env: {
      ...options.env,
      NEWS_DIGEST_AGENT: undefined,
      PERPLEXITY_API_KEY: '',
    },
    claudeOptions: fakeClaude({ reply, briefReply }),
  });
  t.after(() => claude.stop());
  arrive(await claude.context(), 'New headline for Claude');
  const before = await claude.snapshot();
  assert.equal(before.digest.agent, 'claude');
  assert.equal(before.digest.disabledReason, null);
  assert.equal(before.budget.exhausted, true);
  const previousSpend = before.budget.spentTodayUsd;
  const count = calls.filter((host) =>
    host.startsWith('api.perplexity.ai'),
  ).length;
  const { status, body } = await claude.requestDigest();
  assert.equal(status, 200);
  assert.equal(body.run.planUsage.costUsd, 0.02);
  assert.equal(body.briefRun.status, 'ok');
  assert.equal(body.briefRun.planUsage.costUsd, 0.02);
  assert.equal((await claude.budget()).spentTodayUsd, previousSpend);
  assert.equal(
    calls.filter((host) => host.startsWith('api.perplexity.ai')).length,
    count,
  );
  await claude.stop();
  const restored = createNewsService(options);
  t.after(() => restored.stop());
  const after = await restored.snapshot();
  assert.equal(after.digest.agent, 'perplexity');
  assert.equal(after.digest.disabledReason, 'over_budget');
  assert.equal(after.budget.spentTodayUsd, previousSpend);
  assert.equal(after.budget.lastRunCostUsd, 0.15);
  assert.equal(after.lastRun.planUsage.costUsd, 0.02);
  assert.equal(after.briefRun.planUsage.costUsd, 0.02);
});

test('Claude readiness refuses Refresh and Retry without leaking authentication data', async (t) => {
  const { news } = await setup(t, {
    env: { NEWS_DIGEST_AGENT: 'claude' },
    claudeOptions: fakeClaude({ authMethod: 'api_key' }),
  });
  const snapshot = await news.snapshot();
  assert.match(
    snapshot.digest.disabledReason,
    /Sign in with your Claude subscription/,
  );
  assert.equal(JSON.stringify(snapshot).includes('private@example.com'), false);
  for (const request of [news.requestDigest, news.requestBrief]) {
    const { status, body } = await request();
    assert.equal(status, 503);
    assert.equal(body.error, 'agent_unavailable');
    assert.match(body.reason, /claude auth login/);
  }
});

test('Claude reports outdated and missing installations separately', async () => {
  const outdated = createClaudeNewsModel(
    fakeClaude({ version: '2.1.247 (Claude Code)' }),
  );
  assert.match((await outdated.status()).disabledReason, /Update Claude Code/);
  const missing = createClaudeNewsModel({
    executable: 'gev-missing-claude-fixture',
  });
  assert.match((await missing.status()).disabledReason, /Install Claude Code/);
});

test('Search owns Claude until it cancels and Refresh can then run', async (t) => {
  const { news, options } = await setup(t, {
    env: { NEWS_DIGEST_AGENT: 'claude' },
    claudeOptions: fakeClaude({}),
  });
  const search = createSearchService({
    cacheDir: options.cacheDir,
    agents: createSearchAgents({
      cacheDir: options.cacheDir,
      ...fakeClaude({ mode: 'hang' }),
    }),
  });
  t.after(() => search.dispose());
  const { id } = await search.ask({
    question: 'Which port reported an explosion?',
  });
  const refused = await news.requestDigest();
  assert.equal(refused.status, 409);
  assert.equal(refused.body.reason, 'Claude is busy with a search');
  await search.cancel(id);
  for (let i = 0; i < 500; i++) {
    if (!(await search.snapshot()).agents.claude.busy) break;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal((await news.requestDigest()).status, 502); // Fixture called and validated.
});

test('canceling a Claude Refresh stops the run and releases Search admission', async (t) => {
  const { news, options } = await setup(t, {
    env: { NEWS_DIGEST_AGENT: 'claude' },
    claudeOptions: fakeClaude({ mode: 'hang' }),
  });
  const search = createSearchService({
    cacheDir: options.cacheDir,
    agents: createSearchAgents({
      cacheDir: options.cacheDir,
      ...fakeClaude({ mode: 'hang' }),
    }),
  });
  t.after(() => search.dispose());
  const abort = new AbortController();
  const pending = news.requestDigest(undefined, { signal: abort.signal });
  try {
    for (let i = 0; i < 500; i++) {
      if ((await news.snapshot()).digest.running) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    await assert.rejects(search.ask({ question: 'What happened?' }), {
      status: 409,
    });
  } finally {
    abort.abort();
  }
  assert.equal((await pending).body.error, 'cancelled');
  const { id } = await search.ask({ question: 'What happened?' });
  await search.cancel(id);
});
