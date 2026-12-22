import path from 'node:path';
import { promises as fsp } from 'node:fs';

import { claudeSlot } from '../../common/claude-slot.js';
import { localDayKey } from '../digest/store.js';
import { compareItemsNewestFirst } from '../store.js';
import {
  READER_SCHEMA,
  readerInput,
  readerInstructions,
} from './reader-instructions.js';

/**
 * The model reader: Claude's smallest model reads the headlines Jev keeps
 * and names the countries each is about, after the code sorter has placed
 * them (docs/superpowers/plans/2026-12-21-country-grid-plan.md, section 9).
 *
 * It works in rounds. A round is one Claude run over at most 100 headlines,
 * on the owner's Claude plan, so it is switched off unless GRID_READER=on.
 * This module chooses what a round reads, checks the answer, keeps count of
 * the rounds and steps aside for a Refresh or a Search. How Claude is run is
 * in reader-claude.js. Nothing here throws into collection or a Refresh.
 */

export const READER_DEFAULT_MODEL = 'haiku';
export const READER_DEFAULT_DAILY_ROUNDS = 30;
/** Headlines in one round, at most. The rest wait for the next round. */
export const READER_ROUND_SIZE = 100;
/** A round starts when the last one began at least this long ago. */
export const READER_ROUND_GAP_MS = 3600_000;
/** When first switched on, the newest this many are read and nothing older. */
export const READER_FIRST_HEADLINES = 300;
/** A headline with no answer is sent again this many times, then left. */
export const READER_RESENDS = 3;
/** Only this list is read. */
export const READER_LIST = 'world';

const STATE_VERSION = 1;
const ROUNDS_KEPT = 200;
const ROUNDS_SHOWN = 30;

/**
 * The reader's settings from the server environment. Off unless
 * GRID_READER is exactly "on".
 * @param {Record<string, string|undefined>} env
 */
export function readerSettings(env = process.env) {
  const raw = String(env.GRID_READER_DAILY_ROUNDS ?? '').trim();
  const cap = raw === '' ? NaN : Number(raw);
  return {
    on:
      String(env.GRID_READER ?? '')
        .trim()
        .toLowerCase() === 'on',
    model: String(env.GRID_READER_MODEL ?? '').trim() || READER_DEFAULT_MODEL,
    dailyRounds:
      Number.isInteger(cap) && cap >= 0 ? cap : READER_DEFAULT_DAILY_ROUNDS,
  };
}

const timeOf = (item) => {
  const published = Date.parse(item.publishedAt || '');
  return Number.isNaN(published) ? Date.parse(item.collectedAt) : published;
};

/**
 * The headlines the model has still to read, newest first.
 *
 * A headline waits when Jev has kept it or has not filed it (the app treats
 * an unfiled headline as kept), the code sorter has placed it on the record,
 * the model has not read it, and it has not been sent in vain too often.
 * Headlines already in the store when the reader was first switched on wait
 * only if they are among the newest then.
 *
 * @param {Array<object>} items The list's stored items.
 * @param {{
 *   lineOf: (id: string) => ?{reading?: object},
 *   misses?: Record<string, number>,
 *   firstOnAt?: ?string,
 *   olderThan?: ?string,
 * }} known `lineOf` gives a headline's line on the record. `misses` counts
 *   the rounds a headline was sent in and came back without an answer.
 */
export function unreadHeadlines(
  items,
  { lineOf, misses = {}, firstOnAt = null, olderThan = null },
) {
  const since = Date.parse(firstOnAt || '');
  const floor = Date.parse(olderThan || '');
  return items
    .filter((item) => {
      if (item?.filing?.keep === false) return false;
      const line = lineOf(item.id);
      if (!line || line.reading) return false;
      if ((misses[item.id] || 0) > READER_RESENDS) return false;
      const there = Date.parse(item.collectedAt) <= since;
      return !(there && timeOf(item) < floor);
    })
    .sort(compareItemsNewestFirst);
}

/**
 * Check the model's answer against what was sent.
 *
 * An answer for a headline that was not sent is dropped, and so is a second
 * answer for the same headline. A code that is not a cell is dropped. A
 * headline with no answer is reported as missing: it stays unread.
 *
 * @param {unknown} answer `{labels: [{id, countries: [codes]}]}`.
 * @param {Map<string, string>} sent The id given to the model → the
 *   headline's own id, for every headline of the round.
 * @param {{has: (code: string) => boolean}} cells The codes that are cells.
 * @returns {{
 *   readings: Map<string, string[]>,
 *   missing: string[],
 *   dropped: {notSent: number, repeated: number, notACell: number},
 * }}
 */
export function checkAnswer(answer, sent, cells) {
  const readings = new Map();
  const dropped = { notSent: 0, repeated: 0, notACell: 0 };
  const rows = Array.isArray(answer?.labels) ? answer.labels : [];
  for (const row of rows) {
    const id = sent.get(typeof row?.id === 'string' ? row.id.trim() : '');
    if (!id) {
      dropped.notSent++;
      continue;
    }
    if (readings.has(id)) {
      dropped.repeated++;
      continue;
    }
    if (!Array.isArray(row.countries)) continue;
    const codes = [];
    for (const raw of row.countries) {
      const code = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
      if (!cells.has(code)) dropped.notACell++;
      else if (!codes.includes(code)) codes.push(code);
    }
    readings.set(id, codes);
  }
  const missing = [...sent.values()].filter((id) => !readings.has(id));
  return { readings, missing, dropped };
}

const blankState = () => ({
  v: STATE_VERSION,
  firstOnAt: null,
  olderThan: null,
  lastBeganAt: null,
  readUpTo: null,
  misses: {},
  rounds: [],
  lastFailure: null,
});

const count = (value) => (Number.isFinite(value) && value >= 0 ? value : null);

/**
 * @param {{
 *   dir: string,
 *   record: ReturnType<import('./record.js').createGridRecord>,
 *   cells: () => {list: Array<{iso3: string, name: string, kind: string}>, byCode: Map<string, object>},
 *   outletName: (sourceId: string) => string,
 *   model: {
 *     status: (options: {signal: AbortSignal}) => Promise<{disabledReason: ?string}>,
 *     read: (request: {instructions: string, input: string, schema: object, model: string, signal: AbortSignal}) =>
 *       Promise<{json: unknown, model?: ?string, usage?: ?object}>,
 *   },
 *   env?: Record<string, string|undefined>,
 *   now?: () => number,
 *   log?: (line: string) => void,
 *   slot?: typeof claudeSlot,
 * }} options
 *   `dir` is the grid's folder in the news cache; the reader keeps its
 *   counts in `<dir>/reader.json`. `model` is how Claude is run; a test
 *   passes a stand-in.
 */
export function createGridReader({
  dir,
  record,
  cells,
  outletName,
  model,
  env = process.env,
  now = Date.now,
  log = () => {},
  slot = claudeSlot,
}) {
  const stateFile = path.join(dir, 'reader.json');
  let state = null;
  let loading = null;
  let saving = Promise.resolve();
  /** The round in progress, from the first check to the last write. */
  let running = null;
  /** Stops the Claude run of the round in progress. */
  let current = null;
  let stopped = false;

  const iso = (ms) => new Date(ms).toISOString();

  function loadState() {
    loading ??= (async () => {
      let saved = null;
      try {
        saved = JSON.parse(await fsp.readFile(stateFile, 'utf8'));
      } catch {
        /* first use, or a file that cannot be read: start clean */
      }
      state = blankState();
      if (saved?.v !== STATE_VERSION) return;
      for (const key of ['firstOnAt', 'olderThan', 'lastBeganAt', 'readUpTo'])
        if (typeof saved[key] === 'string') state[key] = saved[key];
      if (saved.misses && typeof saved.misses === 'object')
        for (const [id, n] of Object.entries(saved.misses))
          if (Number.isInteger(n) && n > 0) state.misses[id] = n;
      if (Array.isArray(saved.rounds))
        state.rounds = saved.rounds
          .filter((round) => typeof round?.startedAt === 'string')
          // The app closed during a round: the run had begun, so it counts.
          .map((round) =>
            round.outcome === 'running'
              ? { ...round, outcome: 'interrupted' }
              : round,
          );
      if (typeof saved.lastFailure?.message === 'string')
        state.lastFailure = saved.lastFailure;
    })();
    return loading;
  }

  /** Writes are queued, so a later save never lands before an earlier one. */
  function saveState() {
    const body = JSON.stringify(state);
    saving = saving.then(async () => {
      try {
        await fsp.mkdir(dir, { recursive: true });
        await fsp.writeFile(stateFile, body, 'utf8');
      } catch (error) {
        log(
          `[grid] reader: could not save its counts: ${error?.code || error}`,
        );
      }
    });
    return saving;
  }

  const roundsOn = (day) =>
    state.rounds.filter(
      (round) => localDayKey(Date.parse(round.startedAt)) === day,
    );

  const waitingIn = (store) =>
    unreadHeadlines(store.list(), {
      lineOf: (id) => record.get(id),
      misses: state.misses,
      firstOnAt: state.firstOnAt,
      olderThan: state.olderThan,
    });

  function fail(message, atMs) {
    state.lastFailure = { at: iso(atMs), message };
    log(`[grid] reader: ${message}`);
  }

  const skipped = (reason) => ({ started: false, reason });

  /**
   * One round, from deciding whether to run to keeping the answer. Resolves
   * to what happened; never rejects.
   */
  async function round({ store, afterRefresh }) {
    const settings = readerSettings(env);
    await loadState();
    const startedMs = now();
    if (roundsOn(localDayKey(startedMs)).length >= settings.dailyRounds)
      return skipped('daily_cap');
    const lastBegan = Date.parse(state.lastBeganAt || '');
    if (
      !afterRefresh &&
      !Number.isNaN(lastBegan) &&
      startedMs - lastBegan < READER_ROUND_GAP_MS
    )
      return skipped('too_soon');

    if (!state.firstOnAt) {
      // First switched on: of what the store already holds, the newest are
      // read and nothing older. Everything collected from now on is read.
      state.firstOnAt = iso(startedMs);
      const there = waitingIn(store);
      state.olderThan =
        there.length > READER_FIRST_HEADLINES
          ? iso(timeOf(there[READER_FIRST_HEADLINES - 1]))
          : null;
      await saveState();
    }

    const batch = waitingIn(store).slice(0, READER_ROUND_SIZE);
    if (!batch.length) return skipped('nothing_to_read');

    const controller = new AbortController();
    let takenBy = null;
    const release = slot.claimYielding('grid-reader', (purpose) => {
      takenBy = purpose;
      controller.abort();
    });
    // Claude is busy with a Search or a Refresh: try again at the next pass.
    if (!release) return skipped('claude_busy');
    current = controller;
    const stoppedAs = () => (takenBy ? 'gave_way' : 'stopped');
    try {
      state.lastBeganAt = iso(startedMs);
      let readiness;
      try {
        readiness = await model.status({ signal: controller.signal });
      } catch {
        readiness = { disabledReason: 'Could not check Claude Code.' };
      }
      if (controller.signal.aborted) {
        await saveState();
        return skipped(stoppedAs());
      }
      if (readiness?.disabledReason) {
        fail(`Claude Code is not ready. ${readiness.disabledReason}`, now());
        await saveState();
        return skipped('not_ready');
      }

      const sent = new Map(
        batch.map((item, index) => [
          `H${String(index + 1).padStart(3, '0')}`,
          item.id,
        ]),
      );
      const ids = [...sent.keys()];
      const entry = {
        startedAt: iso(startedMs),
        outcome: 'running',
        afterRefresh: Boolean(afterRefresh),
        model: settings.model,
        sent: batch.length,
        read: 0,
        missing: 0,
      };
      // Counted before the run, so a crash cannot make the day's cap forget it.
      state.rounds.push(entry);
      if (state.rounds.length > ROUNDS_KEPT)
        state.rounds.splice(0, state.rounds.length - ROUNDS_KEPT);
      const kept = new Set(store.list().map((item) => item.id));
      for (const id of Object.keys(state.misses))
        if (!kept.has(id)) delete state.misses[id];
      await saveState();

      const usageOf = (usage) => ({
        tokens: {
          input: count(usage?.inputTokens),
          output: count(usage?.outputTokens),
          cacheWrite: count(usage?.cacheWriteTokens),
          cacheRead: count(usage?.cacheReadTokens),
        },
        costUsd: count(usage?.costUsd),
        claudeMs: count(usage?.durationMs),
      });
      const finish = (fields) => {
        const finishedMs = now();
        Object.assign(entry, {
          finishedAt: iso(finishedMs),
          durationMs: finishedMs - startedMs,
          ...fields,
        });
        return finishedMs;
      };

      try {
        const result = await model.read({
          instructions: readerInstructions(cells().list),
          input: readerInput(
            batch.map((item, index) => ({
              id: ids[index],
              headline: item.title,
              outlet: outletName(item.sourceId),
            })),
          ),
          schema: READER_SCHEMA,
          model: settings.model,
          signal: controller.signal,
        });
        const { readings, missing, dropped } = checkAnswer(
          result?.json,
          sent,
          cells().byCode,
        );
        const readBy = result?.model || settings.model;
        await record.addReadings(
          [...readings].map(([id, codes]) => ({ id, codes, model: readBy })),
        );
        for (const id of readings.keys()) delete state.misses[id];
        for (const id of missing)
          state.misses[id] = (state.misses[id] || 0) + 1;
        const finishedMs = finish({
          outcome: readings.size ? 'ok' : 'failed',
          model: readBy,
          read: readings.size,
          missing: missing.length,
          dropped,
          ...usageOf(result?.usage),
        });
        if (readings.size) state.readUpTo = entry.startedAt;
        else {
          entry.message =
            batch.length === 1
              ? 'Claude gave no answer for the one headline sent.'
              : `Claude gave no answer for any of the ${batch.length} headlines sent.`;
          fail(entry.message, finishedMs);
        }
        log(
          `[grid] reader: read ${readings.size} of ${batch.length} headlines, ${missing.length} without an answer`,
        );
      } catch (error) {
        const gaveWay = controller.signal.aborted;
        const message = gaveWay
          ? takenBy
            ? `Stopped at once to give way to ${takenBy === 'search' ? 'a Search' : 'a Refresh'}.`
            : 'Stopped because the app was closing.'
          : String(
              error?.reason || 'Claude Code did not finish the round.',
            ).slice(0, 200);
        const finishedMs = finish({
          outcome: gaveWay ? stoppedAs() : 'failed',
          ...(takenBy && { gaveWayTo: takenBy }),
          message,
          ...usageOf(error?.usage),
        });
        if (!gaveWay) fail(message, finishedMs);
        else log(`[grid] reader: ${message}`);
      }
      await saveState();
      return { started: true, round: { ...entry } };
    } finally {
      current = null;
      release();
    }
  }

  /**
   * Start a round if one is due. Called after a collection pass and after a
   * Refresh; returns at once when the reader is off. One round at a time: a
   * call during a round shares its outcome.
   * @param {{store: ?object, collecting?: boolean, afterRefresh?: boolean}} context
   *   `collecting`: whether the app is collecting for the list. Nothing runs
   *   when it is not.
   * @returns {Promise<{started: boolean, reason?: string, round?: object}>}
   */
  function consider({ store, collecting = false, afterRefresh = false } = {}) {
    if (stopped || !readerSettings(env).on)
      return Promise.resolve(skipped('off'));
    if (!store || !collecting)
      return Promise.resolve(skipped('not_collecting'));
    if (running) return running;
    running = round({ store, afterRefresh })
      .catch((error) => {
        log(`[grid] reader: ${error?.message || error}`);
        return skipped('error');
      })
      .finally(() => {
        running = null;
      });
    return running;
  }

  const sum = (rounds, pick) =>
    rounds.reduce((total, round) => total + (pick(round) || 0), 0);

  /** A round as the status shows it. It holds no headline. */
  const shown = (round) => {
    if (!round) return null;
    const tokens = round.tokens || {};
    const parts = [
      tokens.input,
      tokens.output,
      tokens.cacheWrite,
      tokens.cacheRead,
    ].filter((value) => value != null);
    return {
      ...round,
      tokens: {
        ...tokens,
        total: parts.length ? parts.reduce((a, b) => a + b, 0) : null,
      },
    };
  };

  /**
   * How many headlines wait. Before the first round, what the first-day
   * rule would leave is counted, since no round has yet applied it.
   */
  function waitingCount(store, on) {
    if (!on || !store) return null;
    const waiting = waitingIn(store).length;
    return state.firstOnAt
      ? waiting
      : Math.min(waiting, READER_FIRST_HEADLINES);
  }

  /**
   * Whether the reader is on, how much waits, and how its rounds went. No
   * headline text, and no Claude run.
   * @param {{store?: ?object}} [context]
   */
  async function status({ store = null } = {}) {
    await loadState();
    const settings = readerSettings(env);
    const today = roundsOn(localDayKey(now()));
    const last = state.rounds.at(-1) || null;
    return {
      on: settings.on,
      model: settings.model,
      list: READER_LIST,
      roundSize: READER_ROUND_SIZE,
      dailyRounds: settings.dailyRounds,
      running: Boolean(current),
      waiting: waitingCount(store, settings.on),
      gaveUp: Object.values(state.misses).filter((n) => n > READER_RESENDS)
        .length,
      firstOnAt: state.firstOnAt,
      readUpTo: state.readUpTo,
      lastRound: shown(last),
      roundsToday: today.length,
      today: {
        rounds: today.length,
        sent: sum(today, (round) => round.sent),
        read: sum(today, (round) => round.read),
        durationMs: sum(today, (round) => round.durationMs),
        tokens: {
          input: sum(today, (round) => round.tokens?.input),
          output: sum(today, (round) => round.tokens?.output),
          cacheWrite: sum(today, (round) => round.tokens?.cacheWrite),
          cacheRead: sum(today, (round) => round.tokens?.cacheRead),
        },
        costUsd: Math.round(sum(today, (round) => round.costUsd) * 1e6) / 1e6,
      },
      lastFailure: state.lastFailure,
      recentRounds: state.rounds.slice(-ROUNDS_SHOWN).map(shown),
    };
  }

  /** The little the News tab needs: on or off, read up to when, how many wait. */
  async function summary({ store = null } = {}) {
    await loadState();
    const { on } = readerSettings(env);
    return {
      on,
      readUpTo: state.readUpTo,
      waiting: waitingCount(store, on),
    };
  }

  return {
    consider,
    status,
    summary,
    /** Stop the round in progress and start no other (server close). */
    stop() {
      stopped = true;
      current?.abort();
    },
    /** Resolves when no round is in progress and its counts are on disk. */
    async idle() {
      while (running) await running;
      await saving;
    },
  };
}
