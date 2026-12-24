import path from 'node:path';
import { promises as fsp } from 'node:fs';

import { claudeSlot } from '../common/claude-slot.js';
import { admitSameSite } from '../common/same-site.js';
import { clientKey, makeRateLimiter } from '../common/rate-limit.js';
import { defaultSourceRoot } from '../common/source-root.js';
import { gdeltQueue as defaultGdeltQueue } from './fetchers/gdeltDomain.js';
import { gdeltFileFeed as defaultGdeltFileFeed } from './fetchers/gdeltFiles.js';
import { createNewsCollector } from './collector.js';
import { loadNewsRegistry } from './registry.js';
import { createNewsItemStore } from './store.js';
import { DIGEST_MODEL, runDigest } from './digest/runner.js';
import { createClaudeNewsModel, newsDigestAgent } from './digest/claude.js';
import { prepareBrief, runBrief } from './digest/brief.js';
import { applyActorUpdates, effectiveActors } from './digest/actors.js';
import { mergeDigest, storyByItem, unassignedItems } from './digest/stories.js';
import { assignHotspots } from './hotspots.js';
import { createFilingRunner, filingSettings } from './filing/index.js';
import { createGrid } from './grid/index.js';
import { READER_LIST } from './grid/reader.js';
import { newsCoverage } from '../../../src/layers/news/coverage.js';
import {
  createDigestStore,
  dailyBudgetUsd,
  localDayKey,
} from './digest/store.js';

/**
 * War monitor news provider.
 *
 * Collect: feeds from the curated source directory are polled on timers
 * (RSS 10 min, Telegram 5 min, GDELT 15 min, ReliefWeb 30 min) into a 72 h
 * item store with a disk cache at .gev-cache/news/<theater>.json. Collection
 * for a theater starts on its first /api/news request and stops with the
 * server; importing or constructing the plugin performs no acquisition.
 *
 * Digest: only on POST /api/news/digest (the Refresh control or the
 * refresh_news voice action), never on a timer. One run in flight at a
 * time. Perplexity runs are capped by NEWS_DIGEST_DAILY_BUDGET_USD.
 *
 * Situation Brief: a successful digest is followed, in the same Refresh, by
 * one brief call over the finished stories. With Perplexity, remaining
 * budget must cover a worst-case brief. A failed brief keeps the stories and the previous
 * brief; POST /api/news/brief (Retry brief) reruns it only after a failure.
 * Brief runs share the run log and the Perplexity daily budget. A theater
 * with `situationBrief: false` (World) runs no brief and offers no retry.
 *
 * Filing: in a theater with `filing: true` (World), Jev files each headline
 * as kept or set aside and into one of the board's twelve areas, once, as it
 * is collected (NEWS_FILER_WHEN=collect, the default) or at the start of a
 * Refresh (NEWS_FILER_WHEN=refresh). Set-aside items never reach the digest
 * model. Filing fails open and never blocks collection or the digest.
 *
 * Model reader: with GRID_READER=on (off by default), Claude's smallest
 * model reads the countries of the World headlines Jev keeps, in rounds: at
 * most one an hour while World is collecting, and one right after a Refresh.
 * A round holds the Claude slot only until a Search or a Refresh claims it,
 * and is stopped at once when one does (grid/reader.js).
 *
 * Routes:
 *   GET  /api/news?theater=&rev=  → items, stories, lastRun, sources, budget,
 *                                   brief, briefRun, briefStatus
 *                                   ({unchanged:true} when rev matches)
 *   POST /api/news/digest?theater= → run summary and briefRun; 409 in
 *                                   flight, 429 over budget, 503 no_key,
 *                                   200 skipped
 *   POST /api/news/brief?theater=  → Retry brief; 409 nothing to retry or
 *                                   in flight, 429 over budget, 503 no_key
 *   GET  /api/news/status         → per-theater collection health
 *   GET  /api/news/grid           → the country grid: where the news landed,
 *                                   and the two modes side by side
 *        ?mode=everything|heavy &days=1..30 &share=0..1 &floor= &kinds=a,b
 *   GET  /api/news/grid/commerce   → local trade analysis and opt-in examples
 *   GET  /api/news/grid/cell?iso3=   → one country: its news and its ties
 *   GET  /api/news/grid/pair?a=&b=   → two countries: ties and shared news
 *   GET  /api/news/grid/status       → what the grid holds and how the model
 *                                      reader stands; no headlines
 */

export const DEFAULT_NEWS_THEATER = 'iran-israel-us';
export const DIGEST_PROVIDER = 'Perplexity Agent API';
const THEATER_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

function roundUsd(value) {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * @param {{
 *   root?: string,
 *   cacheDir?: string,
 *   fetchImpl?: Function,
 *   env?: Record<string, string|undefined>,
 *   now?: () => number,
 *   gdeltQueue?: object,
 *   gdeltFiles?: object,
 *   timers?: {setInterval: Function, clearInterval: Function},
 *   digestRunner?: typeof runDigest,
 *   briefRunner?: typeof runBrief,
 *   claudeOptions?: Parameters<typeof createClaudeNewsModel>[0],
 *   filingSleep?: (ms: number) => Promise<void>,
 *   gridReader?: {model?: object, claudeOptions?: object},
 *   log?: (line: string) => void,
 * }} [options] `gridReader` lets a test put a stand-in in the place of the
 *   model reader's Claude run.
 */
export function createNewsService(options = {}) {
  const {
    root = defaultSourceRoot,
    cacheDir = path.join(process.cwd(), '.gev-cache', 'news'),
    fetchImpl,
    env = process.env,
    now = Date.now,
    gdeltQueue = defaultGdeltQueue,
    gdeltFiles = defaultGdeltFileFeed,
    timers = globalThis,
    digestRunner = runDigest,
    briefRunner = runBrief,
    claudeOptions,
    filingSleep,
    gridReader,
    log,
  } = options;
  /** @type {Map<string, Promise<object>>} */
  const contexts = new Map();
  /** Contexts that finished loading (filing sums their usage synchronously). */
  const readyContexts = new Set();
  let theaterList = null;
  let stopped = false;
  let runSerial = 0;

  // The country grid sorts every collected headline onto its countries and
  // keeps the forward record. It uses no key and makes no request.
  const grid = createGrid({
    root,
    cacheDir,
    env,
    now,
    log,
    reader: gridReader,
  });
  // Load the optional analysis and its local database only on first use.
  let commerce;
  async function readCommerce(query) {
    if (!commerce) {
      const { createCommerce } = await import('./grid/commerce/service.js');
      if (stopped) return { status: 503, body: { error: 'news_stopped' } };
      commerce ??= createCommerce({
        env,
        now,
        directory: path.join(cacheDir, '..', 'commerce'),
        getCountries: async () => (await grid.ready()).cells.list,
        getNews: async () => {
          await grid.ready();
          return grid.recentReports();
        },
      });
    }
    return commerce.read(query);
  }
  let gridFailure = null;
  const gridReady = () =>
    grid.ready().then(
      () => true,
      (error) => {
        gridFailure = String(error?.message || error);
        console.warn('[news] country grid unavailable:', gridFailure);
        return false;
      },
    );
  /** Sort a list's new headlines onto the grid. Never throws. */
  function sortOntoGrid(ctx) {
    try {
      const outcome = grid.sortStore({
        theaterId: ctx.theaterId,
        store: ctx.store,
      });
      if (outcome.sorted) void ctx.store.save();
    } catch (error) {
      console.warn('[news] country grid:', error?.message || error);
    }
  }
  /**
   * Let the model reader start a round if one is due. It reads the World
   * list only, and only while World is collecting. Detached: the caller
   * never waits for a round. Does nothing when the reader is off.
   */
  function considerReaderRound({ afterRefresh = false } = {}) {
    if (stopped) return;
    const pending = contexts.get(READER_LIST);
    if (!pending) return;
    void pending
      .then((ctx) =>
        grid.considerRound({
          collecting: ctx.collector.running(),
          afterRefresh,
        }),
      )
      .catch((error) => {
        console.warn('[news] model reader:', error?.message || error);
      });
  }

  const agent = newsDigestAgent(env);
  const claude =
    agent === 'claude'
      ? createClaudeNewsModel({ env, ...claudeOptions })
      : null;
  const lifecycle = new AbortController();
  const apiKey = () => String(env.PERPLEXITY_API_KEY || '').trim();
  const agentStatus = (fresh) => claude?.status({ fresh });
  const modelOptions = (signal) =>
    claude ? { callModel: claude.callModel, signal } : {};
  const busyReason = () => {
    if (!claude) return null;
    const owner = claudeSlot.owner();
    if (owner === 'search') return 'Claude is busy with a search';
    if (owner === 'news') return 'Claude is busy with War Monitor';
    return null;
  };

  async function unavailableAgent() {
    if (!claude)
      return apiKey()
        ? null
        : {
            status: 503,
            body: { error: 'no_key', keyRequired: true },
          };
    const status = await agentStatus(true);
    return status.disabledReason
      ? {
          status: 503,
          body: { error: 'agent_unavailable', reason: status.disabledReason },
        }
      : null;
  }

  const busyResponse = (reason) => ({
    status: 409,
    body: { error: 'agent_busy', reason },
  });

  const planFields = (result) =>
    result.planUsage ? { planUsage: result.planUsage } : {};
  const runUsage = (run) =>
    claude ? 'Claude plan' : `$${run.costUsd.toFixed(4)}`;

  /** Theater ids and names from public/news/theaters, validated once. */
  async function listTheaters() {
    theaterList ??= (async () => {
      let names = [];
      try {
        names = await fsp.readdir(
          path.join(root, 'public', 'news', 'theaters'),
        );
      } catch {
        return [];
      }
      const list = [];
      for (const file of names.sort()) {
        const id = file.replace(/\.json$/, '');
        if (!file.endsWith('.json') || !THEATER_ID.test(id)) continue;
        try {
          const { theater } = await loadNewsRegistry({ theaterId: id, root });
          list.push({
            id: theater.id,
            name: theater.name,
            filing: theater.filing,
          });
        } catch (error) {
          console.warn(`[news] theater ${id} skipped:`, error?.message);
        }
      }
      return list;
    })();
    return theaterList;
  }

  async function createContext(theaterId) {
    const registry = await loadNewsRegistry({ theaterId, root });
    const store = createNewsItemStore({ theaterId, cacheDir, now });
    const digest = createDigestStore({ theaterId, cacheDir, now });
    await Promise.all([store.load(), digest.load()]);
    const ctx = {
      theaterId,
      registry,
      store,
      digest,
      inFlight: null,
      healthRevision: 0,
      perspectiveGroups: new Map(
        registry.theater.perspectives.map((p) => [p.id, p.group]),
      ),
    };
    ctx.collector = createNewsCollector({
      registry,
      store,
      fetchImpl,
      env,
      now,
      queue: gdeltQueue,
      gdeltFiles,
      timers,
      onUpdate: (outcome) => {
        ctx.healthRevision++;
        if (outcome?.added > 0) sortOntoGrid(ctx);
        // The model reads after the code has sorted, at most once an hour.
        if (theaterId === READER_LIST) considerReaderRound();
        // Collect mode: file new headlines, detached; never awaited here.
        if (
          outcome?.added > 0 &&
          ctx.registry.theater.filing &&
          filingSettings(env).when === 'collect'
        )
          void ctx.filing.fileNow({ fromCollect: true });
      },
    });
    ctx.filing = createFilingRunner({
      store,
      env,
      fetchImpl,
      now,
      sleep: filingSleep,
      spentToday: filingSpentToday,
      log,
      onChange: () => {
        ctx.healthRevision++;
        // The filer's answers are added to the record beside the landing.
        sortOntoGrid(ctx);
      },
    });
    // Headlines kept from an earlier run are sorted before the list is used.
    if (await gridReady()) sortOntoGrid(ctx);
    readyContexts.add(ctx);
    return ctx;
  }

  /** Filing spend on the local day of `nowMs`, across every theater. */
  function filingSpentToday(nowMs) {
    let spent = 0;
    for (const ctx of readyContexts)
      spent += ctx.store.filingUsage(nowMs).costUsd;
    return spent;
  }

  /** Filing usage today across every theater. */
  function filingToday(nowMs) {
    const today = { requests: 0, inputTokens: 0, costUsd: 0 };
    for (const ctx of readyContexts) {
      const usage = ctx.store.filingUsage(nowMs);
      today.requests += usage.requests;
      today.inputTokens += usage.inputTokens;
      today.costUsd += usage.costUsd;
    }
    today.costUsd = Math.round(today.costUsd * 1e7) / 1e7;
    return today;
  }

  /**
   * Filing readiness for the snapshot and status. The key is never exposed,
   * only whether one is set.
   * @param {?object} ctx Theater context, or null for the server-wide view.
   */
  function filingState(ctx) {
    const settings = filingSettings(env);
    const today = filingToday(now());
    let lastError = ctx ? ctx.filing.lastError() : null;
    if (!ctx)
      for (const each of readyContexts) {
        const error = each.filing.lastError();
        if (error && (!lastError || error.at > lastError.at)) lastError = error;
      }
    return {
      enabled: settings.enabled,
      provider: 'jev',
      model: settings.model,
      when: settings.when,
      keyConfigured: settings.keyConfigured,
      ...(ctx && { theaterOptedIn: ctx.registry.theater.filing }),
      today,
      budgetUsd: settings.budgetUsd,
      exhausted: today.costUsd >= settings.budgetUsd,
      lastError,
    };
  }

  /** Resolve a theater context, or null for an unknown theater. */
  async function context(theaterId) {
    const id = theaterId || DEFAULT_NEWS_THEATER;
    const theaters = await listTheaters();
    if (!theaters.some((theater) => theater.id === id)) return null;
    if (!contexts.has(id)) {
      const pending = createContext(id);
      contexts.set(id, pending);
      pending.catch(() => contexts.delete(id));
    }
    return contexts.get(id);
  }

  /** Daily budget across every theater's digest log. */
  async function budget() {
    const nowMs = now();
    const dailyUsd = dailyBudgetUsd(env);
    let spent = 0;
    let lastRunCostUsd = null;
    let lastAt = -Infinity;
    let lastBriefCostUsd = null;
    let lastBriefAt = -Infinity;
    for (const pending of contexts.values()) {
      const ctx = await pending.catch(() => null);
      if (!ctx) continue;
      spent += ctx.digest.spentOnDay(nowMs);
      const last = ctx.digest.lastMeteredRun('digest');
      if (
        last &&
        last.status !== 'skipped' &&
        Date.parse(last.startedAt) > lastAt
      ) {
        lastAt = Date.parse(last.startedAt);
        lastRunCostUsd = Number(last.costUsd) || 0;
      }
      const brief = ctx.digest.lastMeteredRun('brief');
      if (
        brief &&
        brief.status !== 'skipped' &&
        Date.parse(brief.startedAt) > lastBriefAt
      ) {
        lastBriefAt = Date.parse(brief.startedAt);
        lastBriefCostUsd = Number(brief.costUsd) || 0;
      }
    }
    return {
      dailyUsd,
      spentTodayUsd: roundUsd(spent),
      remainingUsd: roundUsd(Math.max(0, dailyUsd - spent)),
      exhausted: spent >= dailyUsd,
      lastRunCostUsd,
      lastBriefCostUsd,
      day: localDayKey(nowMs),
    };
  }

  /** Why Refresh cannot run now, or null. */
  function unavailableReason(status) {
    return claude ? status?.disabledReason : !apiKey() ? 'no_key' : null;
  }

  function disabledReason(ctx, budgetState, status) {
    const unavailable = unavailableReason(status);
    if (unavailable) return unavailable;
    if (ctx.inFlight) return 'in_flight';
    const reason = busyReason();
    if (reason) return reason;
    if (!claude && budgetState.exhausted) return 'over_budget';
    if (!ctx.store.waiting().length) return 'nothing_new';
    return null;
  }

  function revisionOf(ctx, budgetState, status) {
    return [
      ctx.store.revision(),
      ctx.digest.revision(),
      ctx.healthRevision,
      ctx.inFlight?.phase ?? 0,
      agent,
      claude?.model ?? DIGEST_MODEL,
      apiKey() ? 1 : 0,
      status?.disabledReason ?? '',
      busyReason() ?? '',
      budgetState.day,
    ].join('.');
  }

  function sourceRows(ctx) {
    const health = new Map(
      ctx.collector.health().map((entry) => [entry.sourceId, entry]),
    );
    return ctx.registry.theater.sourceIds.map((id) => {
      const source = ctx.registry.sourcesById.get(id);
      const { sourceId, ...state } = health.get(id);
      return {
        id: source.id,
        name: source.name,
        homepage: source.homepage,
        folder: source.folder,
        kind: source.kind,
        perspective: source.perspective,
        languages: source.languages,
        starred: source.starred,
        caution: source.caution,
        credit: source.credit,
        transport: source.transport.type,
        health: state,
      };
    });
  }

  /**
   * How the current brief stands: how many digests it is behind, and whether
   * Retry brief applies (the latest digest's brief failed, or was skipped
   * because the budget could not cover it).
   */
  function briefStatus(ctx, budgetState, status) {
    const latest = ctx.digest.lastCompletedRun();
    const brief = ctx.digest.brief();
    const last = ctx.digest.lastBriefRun();
    const retryable = Boolean(
      ctx.registry.theater.situationBrief &&
      latest &&
      last?.digestRunId === latest.id &&
      brief?.digestRunId !== latest.id &&
      (last.status === 'failed' ||
        (last.status === 'skipped' && last.reason === 'over_budget')),
    );
    let retryDisabledReason = null;
    if (retryable)
      retryDisabledReason =
        unavailableReason(status) ||
        (ctx.inFlight
          ? 'in_flight'
          : busyReason() ||
            (!claude && budgetState.exhausted ? 'over_budget' : null));
    return {
      digestsBehind: brief ? ctx.digest.digestsSince(brief.digestRunId) : null,
      retryable,
      retryDisabledReason,
    };
  }

  function runId(nowMs) {
    runSerial = (runSerial + 1) % 1296;
    return `run_${nowMs.toString(36)}${runSerial.toString(36).padStart(2, '0')}`;
  }

  function failedRun(base, error, nowMs) {
    return {
      ...base,
      status: 'failed',
      finishedAt: new Date(nowMs).toISOString(),
      durationMs: nowMs - Date.parse(base.startedAt),
      error: error?.code || 'error',
      message: String(error?.message || 'digest failed').slice(0, 200),
      costUsd: roundUsd(Number(error?.cost?.costUsd) || 0),
      costEstimated: error?.cost?.estimated === true,
      inputTokens: error?.cost?.inputTokens ?? null,
      outputTokens: error?.cost?.outputTokens ?? null,
      model: error?.model ?? null,
      ...planFields(error ?? {}),
    };
  }

  /**
   * The theater with its actors as they stand: the theater file's actors
   * with the roles the stories have set, plus actors learned from them.
   */
  function withActors(ctx) {
    return {
      ...ctx.registry.theater,
      actors: effectiveActors(
        ctx.registry.theater.actors,
        ctx.digest.actorState(),
      ),
    };
  }

  /**
   * Items by id: the stories' cited-item snapshots (kept after the item
   * store drops them), then the live items.
   */
  function itemsFor(ctx, stories) {
    const itemsById = new Map();
    for (const story of stories)
      for (const id of story.itemIds) {
        const snapshot = ctx.digest.citation(id);
        if (snapshot) itemsById.set(id, snapshot);
      }
    for (const item of ctx.store.list()) itemsById.set(item.id, item);
    return itemsById;
  }

  /** Run one digest for a context already admitted by requestDigest. */
  async function digestOnce(ctx, base, signal) {
    const { theater, sourcesById } = ctx.registry;
    const nowMs = now();
    const previous = ctx.digest.stories();
    const itemsById = itemsFor(ctx, previous);
    const result = await digestRunner({
      apiKey: apiKey(),
      // Learned actors can be tagged too.
      theater: withActors(ctx),
      sourcesById,
      openStories: previous,
      // Items the filer set aside never reach the digest model.
      newItems: ctx.store.waiting(),
      knownItemIds: new Set(itemsById.keys()),
      nowMs,
      fetchImpl,
      ...modelOptions(signal),
    });
    const finishedMs = now();
    const finishedIso = new Date(finishedMs).toISOString();
    const merged = mergeDigest({
      previous,
      validated: result.stories,
      itemsById,
      theaterId: theater.id,
      gazetteer: theater.gazetteer,
      perspectiveGroups: ctx.perspectiveGroups,
      runId: base.id,
      nowIso: finishedIso,
    });
    const unassigned = unassignedItems(result.processedItemIds, merged.stories);
    const run = {
      ...base,
      status: 'ok',
      finishedAt: finishedIso,
      durationMs: finishedMs - Date.parse(base.startedAt),
      itemCount: result.processedItemIds.length,
      leftOut: result.leftOut,
      openStoriesSent: result.openStoryIds.length,
      storiesCreated: merged.created,
      storiesUpdated: merged.updated,
      storyCount: merged.stories.filter((s) => s.status === 'open').length,
      locatedCount: merged.stories.filter(
        (s) => s.status === 'open' && s.location,
      ).length,
      unassignedCount: unassigned.length,
      // Gazetteer matches over 500 km from the model's point (namesakes).
      farMatches: merged.touched.filter((s) => s.location?.farMatch).length,
      droppedItemIds: result.counts.droppedItemIds,
      duplicateItemIds: result.counts.duplicateItemIds,
      rejectedStories: result.counts.rejectedStories,
      unknownStoryIds: result.counts.unknownStoryIds,
      clampedCategories: result.counts.clampedCategories,
      costUsd: roundUsd(result.cost.costUsd),
      costEstimated: result.cost.estimated,
      inputTokens: result.cost.inputTokens,
      outputTokens: result.cost.outputTokens,
      reasoningTokens: result.reasoningTokens ?? null,
      model: result.model,
      responseId: result.responseId,
      ...planFields(result),
    };
    const citedItems = [];
    for (const story of merged.stories)
      for (const id of story.itemIds) {
        const item = itemsById.get(id);
        if (item) citedItems.push(item);
      }
    ctx.digest.commit({ stories: merged.stories, run, citedItems });
    ctx.store.markDigested(
      result.processedItemIds,
      storyByItem(merged.stories),
      finishedIso,
    );
    await Promise.all([ctx.digest.save(), ctx.store.save()]);
    return run;
  }

  /**
   * Write the brief for a finished digest. Never throws: a skipped or
   * failed brief is recorded and the previous brief stays.
   * @param {object} ctx Theater context, already holding the in-flight slot.
   * @param {object} digestRun The successful digest run it explains.
   */
  async function briefOnce(ctx, digestRun, signal) {
    const theater = withActors(ctx);
    const startedMs = now();
    const base = {
      id: runId(startedMs),
      kind: 'brief',
      ...(claude && { agent }),
      theater: ctx.theaterId,
      digestRunId: digestRun.id,
      startedAt: new Date(startedMs).toISOString(),
    };
    if (ctx.inFlight) ctx.inFlight.phase = 'brief';
    const skip = async (reason, message) => {
      const run = {
        ...base,
        status: 'skipped',
        reason,
        finishedAt: base.startedAt,
        durationMs: 0,
        message,
        costUsd: 0,
      };
      ctx.digest.recordRun(run);
      await ctx.digest.save();
      return run;
    };
    let run;
    try {
      const stories = ctx.digest.stories();
      const prepared = prepareBrief({
        theater,
        stories,
        previousBrief: ctx.digest.brief(),
        coverage: newsCoverage({
          sources: sourceRows(ctx),
          perspectives: theater.perspectives,
          items: ctx.store.list(),
          stories,
          nowMs: startedMs,
        }),
        nowMs: startedMs,
      });
      if (!prepared.storyIds.length)
        return await skip('no_stories', 'No stories to brief');
      const budgetState = claude ? null : await budget();
      if (budgetState && budgetState.remainingUsd < prepared.worstCase.costUsd)
        return await skip(
          'over_budget',
          `Brief skipped: $${budgetState.remainingUsd.toFixed(2)} of today's budget left; a brief can cost up to $${prepared.worstCase.costUsd.toFixed(2)}`,
        );
      const result = await briefRunner({
        apiKey: apiKey(),
        prepared,
        theater,
        digestRunId: digestRun.id,
        runId: base.id,
        nowMs: startedMs,
        fetchImpl,
        ...modelOptions(signal),
      });
      const finishedMs = now();
      const finishedIso = new Date(finishedMs).toISOString();
      // Roles move only on corroborated stories about that actor, and new
      // actors join only on corroborated stories that name them; either
      // way their items must name the actor from two perspective groups.
      const update = applyActorUpdates({
        actors: theater.actors,
        state: ctx.digest.actorState(),
        actorRoles: result.brief.actorRoles,
        newActors: result.brief.newActors,
        storiesById: new Map(stories.map((story) => [story.id, story])),
        itemsById: itemsFor(ctx, stories),
        perspectiveGroups: ctx.perspectiveGroups,
        nowIso: finishedIso,
        briefId: result.brief.id,
      });
      run = {
        ...base,
        status: 'ok',
        finishedAt: finishedIso,
        durationMs: finishedMs - startedMs,
        briefId: result.brief.id,
        storiesSent: result.storiesSent,
        ...result.counts,
        roleChanges: update.changed,
        roleChangesHeld: update.held,
        actorsAdded: update.added,
        actorsMerged: update.merged,
        actorsRefused: update.refused,
        costUsd: roundUsd(result.cost.costUsd),
        costEstimated: result.cost.estimated,
        inputTokens: result.cost.inputTokens,
        outputTokens: result.cost.outputTokens,
        reasoningTokens: result.reasoningTokens ?? null,
        model: result.model,
        responseId: result.responseId,
        ...planFields(result),
      };
      ctx.digest.commitBrief({
        brief: result.brief,
        run,
        actors: update.state,
      });
      await ctx.digest.save();
      console.log(
        `[news] brief ${ctx.theaterId}: ${run.storiesSent} stories, ${run.droppedLines} lines dropped, ${run.droppedStoryIds} ids dropped, ${update.changed.length} roles changed, ${update.held.length} held, ${update.added.length} actors added, ${runUsage(run)}`,
      );
    } catch (error) {
      run = failedRun(base, error, now());
      ctx.digest.recordRun(run);
      await ctx.digest.save();
      console.warn(
        `[news] brief ${ctx.theaterId} failed: ${run.error} (${runUsage(run)})`,
      );
    }
    return run;
  }

  return {
    listTheaters,
    context,
    budget,

    /**
     * Snapshot for the browser layer and Situation panel. Starts the
     * theater's collector on first use.
     * @param {string} theaterId
     * @param {{rev?: string}} [query]
     */
    async snapshot(theaterId, { rev } = {}) {
      const ctx = await context(theaterId);
      if (!ctx) return null;
      if (!stopped) ctx.collector.start();
      const budgetState = await budget();
      const stories = ctx.digest.stories();
      const status = await agentStatus();
      const revision = revisionOf(ctx, budgetState, status);
      const retrievedAt = new Date(now()).toISOString();
      if (rev && rev === revision)
        return { unchanged: true, revision, retrievedAt };
      const { theater } = ctx.registry;
      const items = ctx.store.list();
      const inStore = new Set(items.map((item) => item.id));
      const citations = [];
      for (const story of stories)
        for (const id of story.itemIds) {
          if (inStore.has(id)) continue;
          const snapshot = ctx.digest.citation(id);
          if (snapshot) citations.push(snapshot);
        }
      return {
        revision,
        retrievedAt,
        theater: {
          id: theater.id,
          name: theater.name,
          situationBrief: theater.situationBrief,
          categories: theater.categories,
          perspectives: theater.perspectives,
          actors: withActors(ctx).actors,
          drivers: theater.drivers,
          tracks: theater.tracks,
        },
        theaters: (await listTheaters()).map(({ id, name }) => ({ id, name })),
        items,
        citations,
        // Bubble grouping is computed per request: the stored digest is
        // unchanged and the browser never receives the gazetteer.
        stories: assignHotspots(stories, theater.gazetteer),
        lastRun: ctx.digest.lastRun(),
        lastDigest: ctx.digest.lastCompletedRun(),
        brief: ctx.digest.brief(),
        briefRun: ctx.digest.lastBriefRun(),
        briefStatus: briefStatus(ctx, budgetState, status),
        sources: sourceRows(ctx),
        budget: budgetState,
        digest: {
          agent,
          provider: claude ? 'Claude plan' : DIGEST_PROVIDER,
          model: claude?.model ?? DIGEST_MODEL,
          ...(claude && { agentStatus: status }),
          keyConfigured: Boolean(apiKey()),
          running: Boolean(ctx.inFlight),
          phase: ctx.inFlight?.phase ?? null,
          startedAt: ctx.inFlight?.startedAt ?? null,
          disabledReason: disabledReason(ctx, budgetState, status),
          undigestedCount: ctx.store.waiting().length,
        },
        filing: filingState(ctx),
      };
    },

    /**
     * Run one digest now. Resolves to an HTTP status and body; never throws.
     * @param {string} theaterId
     */
    async requestDigest(theaterId, { signal } = {}) {
      const ctx = await context(theaterId);
      if (!ctx) return { status: 404, body: { error: 'unknown_theater' } };
      const busy = busyReason();
      if (busy && !ctx.inFlight) return busyResponse(busy);
      const unavailable = await unavailableAgent();
      if (unavailable) return unavailable;
      // No await between the in-flight check and claiming the run below:
      // two simultaneous requests must not both pass it.
      const budgetState = await budget();
      if (ctx.inFlight)
        return {
          status: 409,
          body: { error: 'in_flight', startedAt: ctx.inFlight.startedAt },
        };
      const reason = busyReason();
      if (reason) return busyResponse(reason);
      if (!claude && budgetState.exhausted)
        return {
          status: 429,
          body: {
            error: 'over_budget',
            reason: `Today's digests cost $${budgetState.spentTodayUsd.toFixed(2)} of the $${budgetState.dailyUsd.toFixed(2)} daily budget`,
            budget: budgetState,
          },
        };
      const startedMs = now();
      const base = {
        id: runId(startedMs),
        kind: 'digest',
        ...(claude && { agent }),
        theater: ctx.theaterId,
        startedAt: new Date(startedMs).toISOString(),
      };
      // Refresh mode: file unfiled items before choosing them. The slot is
      // held meanwhile, so a second Refresh gets 409. A failure only leaves
      // items unfiled (kept): it never fails the digest.
      let filedThisRun = 0;
      if (
        ctx.registry.theater.filing &&
        filingSettings(env).when === 'refresh' &&
        filingSettings(env).enabled
      ) {
        ctx.inFlight = { startedAt: base.startedAt, phase: 'filing' };
        try {
          filedThisRun = (await ctx.filing.fileNow()).filed;
        } catch {
          /* fail open */
        } finally {
          ctx.inFlight = null;
        }
        const busyAfter = busyReason();
        if (busyAfter) return busyResponse(busyAfter);
      }
      base.setAside = ctx.store.setAside().length;
      base.filedThisRun = filedThisRun;
      if (!ctx.store.waiting().length) {
        const run = {
          ...base,
          status: 'skipped',
          finishedAt: base.startedAt,
          durationMs: 0,
          message: 'Nothing new since the last digest',
          costUsd: 0,
        };
        ctx.digest.recordRun(run);
        await ctx.digest.save();
        considerReaderRound({ afterRefresh: true });
        return {
          status: 200,
          body: { skipped: true, message: run.message, run },
        };
      }
      // Claiming the slot stops a round of the model reader at once.
      const releaseClaude = claude ? claudeSlot.claim('news') : null;
      const runSignal = signal
        ? AbortSignal.any([signal, lifecycle.signal])
        : lifecycle.signal;
      ctx.inFlight = { startedAt: base.startedAt, phase: 'digest' };
      try {
        let run;
        try {
          run = await digestOnce(ctx, base, runSignal);
        } catch (error) {
          // A skipped or failed digest runs no brief.
          const failed = failedRun(base, error, now());
          ctx.digest.recordRun(failed);
          await ctx.digest.save();
          console.warn(
            `[news] digest ${ctx.theaterId} failed: ${failed.error} (${runUsage(failed)})`,
          );
          return {
            status: error?.code === 'no_key' ? 503 : 502,
            body: { error: failed.error, message: failed.message, run: failed },
          };
        }
        console.log(
          `[news] digest ${ctx.theaterId}: ${run.storiesCreated} new, ${run.storiesUpdated} updated, ${run.unassignedCount} unassigned, ${runUsage(run)}`,
        );
        // The stories are already saved; a failed brief cannot cost them.
        const briefRun = ctx.registry.theater.situationBrief
          ? await briefOnce(ctx, run, runSignal)
          : null;
        return {
          status: 200,
          body: { ok: true, run, briefRun, budget: await budget() },
        };
      } finally {
        ctx.inFlight = null;
        releaseClaude?.();
        // The Refresh is over and the slot is free: the model reads now.
        considerReaderRound({ afterRefresh: true });
      }
    },

    /**
     * Retry brief: rerun the brief for the latest digest after its brief
     * failed (or was skipped for budget). Never runs a digest; never throws.
     * @param {string} theaterId
     */
    async requestBrief(theaterId, { signal } = {}) {
      const ctx = await context(theaterId);
      if (!ctx) return { status: 404, body: { error: 'unknown_theater' } };
      if (!ctx.registry.theater.situationBrief)
        return {
          status: 409,
          body: {
            error: 'brief_off',
            message: 'This theater has no Situation Brief',
          },
        };
      const busy = busyReason();
      if (busy && !ctx.inFlight) return busyResponse(busy);
      const unavailable = await unavailableAgent();
      if (unavailable) return unavailable;
      // As in requestDigest: no await between the checks and the claim.
      const budgetState = await budget();
      if (ctx.inFlight)
        return {
          status: 409,
          body: { error: 'in_flight', startedAt: ctx.inFlight.startedAt },
        };
      if (!briefStatus(ctx, budgetState).retryable)
        return {
          status: 409,
          body: {
            error: 'nothing_to_retry',
            message: 'Retry brief works only after a failed brief',
          },
        };
      const reason = busyReason();
      if (reason) return busyResponse(reason);
      if (!claude && budgetState.exhausted)
        return {
          status: 429,
          body: {
            error: 'over_budget',
            reason: `Today's runs cost $${budgetState.spentTodayUsd.toFixed(2)} of the $${budgetState.dailyUsd.toFixed(2)} daily budget`,
            budget: budgetState,
          },
        };
      const digestRun = ctx.digest.lastCompletedRun();
      const releaseClaude = claude ? claudeSlot.claim('news') : null;
      const runSignal = signal
        ? AbortSignal.any([signal, lifecycle.signal])
        : lifecycle.signal;
      ctx.inFlight = {
        startedAt: new Date(now()).toISOString(),
        phase: 'brief',
      };
      try {
        const briefRun = await briefOnce(ctx, digestRun, runSignal);
        if (briefRun.status === 'ok')
          return {
            status: 200,
            body: { ok: true, briefRun, budget: await budget() },
          };
        if (briefRun.status === 'skipped')
          return {
            status: briefRun.reason === 'over_budget' ? 429 : 409,
            body: {
              error: briefRun.reason,
              reason: briefRun.message,
              briefRun,
            },
          };
        return {
          status: 502,
          body: { error: briefRun.error, message: briefRun.message, briefRun },
        };
      } finally {
        ctx.inFlight = null;
        releaseClaude?.();
      }
    },

    async status() {
      const theaters = [];
      for (const { id, name } of await listTheaters()) {
        const pending = contexts.get(id);
        const ctx = pending ? await pending.catch(() => null) : null;
        const health = ctx ? ctx.collector.health() : [];
        theaters.push({
          id,
          name,
          collecting: ctx ? ctx.collector.running() : false,
          itemCount: ctx ? ctx.store.size() : 0,
          storyCount: ctx
            ? ctx.digest.stories().filter((s) => s.status === 'open').length
            : 0,
          lastRun: ctx ? ctx.digest.lastRun() : null,
          digestRunning: Boolean(ctx?.inFlight),
          filing: {
            theaterOptedIn:
              (await listTheaters()).find((t) => t.id === id)?.filing === true,
            lastError: ctx ? ctx.filing.lastError() : null,
          },
          sources: {
            total: health.length,
            ok: health.filter((h) => h.ok).length,
            degraded: health.filter((h) => h.degraded).length,
            blocked: health.filter((h) => h.blocked).length,
            disabled: health.filter((h) => h.disabled && !h.linkOnly).length,
            linkOnly: health.filter((h) => h.linkOnly).length,
            fragile: health.filter((h) => h.fragile).length,
          },
        });
      }
      return {
        keyConfigured: Boolean(apiKey()),
        filing: filingState(null),
        digest: {
          agent,
          provider: claude ? 'Claude plan' : DIGEST_PROVIDER,
          agentStatus: await agentStatus(),
        },
        budget: await budget(),
        theaters,
        gdelt: gdeltQueue.state?.() ?? null,
      };
    },

    /**
     * Read the country grid: `overview`, `cell`, `pair` or `status`. Every
     * list kept on disk is sorted first; nothing is fetched, so reading the
     * grid never starts a collection.
     * @param {'overview'|'cell'|'pair'|'status'|'commerce'} what
     * @param {Record<string, string>} [query]
     * @returns {Promise<{status: number, body: object}>}
     */
    async grid(what, query = {}) {
      if (what === 'commerce') return readCommerce(query);
      if (!(await gridReady()))
        return {
          status: 503,
          body: { error: 'grid_unavailable', reason: gridFailure },
        };
      for (const { id } of await listTheaters()) await context(id);
      const body =
        what === 'status'
          ? await grid.status()
          : what === 'cell'
            ? await grid.cell(query.iso3, query)
            : what === 'pair'
              ? await grid.pair(query.a, query.b, query)
              : await grid.overview(query);
      return body
        ? { status: 200, body }
        : { status: 404, body: { error: 'unknown_country' } };
    },

    /** Stop every collector timer (server close). */
    async stop() {
      stopped = true;
      lifecycle.abort();
      for (const pending of contexts.values()) {
        const ctx = await pending.catch(() => null);
        ctx?.collector.stop();
      }
      commerce?.close();
      grid.stop();
      await grid.idle();
    },

    /** Resolves when no round of the model reader is running (tests). */
    async readerIdle() {
      await grid.idle();
    },

    /** Resolves when no filing batch is running for the theater (tests). */
    async filingIdle(theaterId) {
      const ctx = await context(theaterId);
      await ctx?.filing.idle();
    },
  };
}

function sendJson(res, status, body) {
  if (res.headersSent) return;
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

/**
 * Vite plugin mounting /api/news on the dev and preview servers.
 * @param {Parameters<typeof createNewsService>[0]} [options]
 * @returns {import('vite').Plugin}
 */
export function newsProxy(options = {}) {
  const installMiddleware = (server) => {
    const service = createNewsService(options);
    // Digests cost money: a few per minute per client is far above any
    // real use of the Refresh control.
    const allowDigest = makeRateLimiter({
      windowMs: 60_000,
      max: 4,
      globalMax: 12,
    });
    server.httpServer?.once?.('close', () => void service.stop());
    server.middlewares.use('/api/news', async (req, res) => {
      try {
        const url = new URL(String(req.url || '/'), 'http://local');
        const subPath = url.pathname.replace(/\/+$/, '') || '/';
        const theaterId = url.searchParams.get('theater') || undefined;
        if (subPath === '/status') {
          if (req.method !== 'GET')
            return sendJson(res, 405, { error: 'method_not_allowed' });
          return sendJson(res, 200, await service.status());
        }
        if (subPath === '/digest' || subPath === '/brief') {
          if (req.method !== 'POST')
            return sendJson(res, 405, { error: 'method_not_allowed' });
          if (admitSameSite(req, res)) return undefined;
          if (!allowDigest(clientKey(req)))
            return sendJson(res, 429, { error: 'rate_limited' });
          const controller = new AbortController();
          const onClose = () => controller.abort();
          res.once?.('close', onClose);
          try {
            const run =
              subPath === '/digest'
                ? service.requestDigest
                : service.requestBrief;
            const { status, body } = await run(theaterId, {
              signal: controller.signal,
            });
            if (!controller.signal.aborted) return sendJson(res, status, body);
          } finally {
            res.removeListener?.('close', onClose);
          }
          return undefined;
        }
        const gridRoute = /^\/grid(?:\/(cell|pair|status|commerce))?$/.exec(
          subPath,
        );
        if (gridRoute) {
          if (req.method !== 'GET')
            return sendJson(res, 405, { error: 'method_not_allowed' });
          const { status, body } = await service.grid(
            gridRoute[1] || 'overview',
            Object.fromEntries(url.searchParams),
          );
          return sendJson(res, status, body);
        }
        if (subPath === '/') {
          if (req.method !== 'GET')
            return sendJson(res, 405, { error: 'method_not_allowed' });
          const payload = await service.snapshot(theaterId, {
            rev: url.searchParams.get('rev') || undefined,
          });
          if (!payload) return sendJson(res, 404, { error: 'unknown_theater' });
          return sendJson(res, 200, payload);
        }
        return sendJson(res, 404, { error: 'not_found' });
      } catch (error) {
        console.warn('[news] request failed:', error?.message || error);
        return sendJson(res, 500, { error: 'news provider error' });
      }
    });
  };
  return {
    name: 'news-proxy',
    configureServer: installMiddleware,
    configurePreviewServer: installMiddleware,
  };
}
