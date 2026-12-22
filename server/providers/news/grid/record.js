import path from 'node:path';
import { promises as fsp } from 'node:fs';

/**
 * The forward record: what landed on the grid, kept from the first day this
 * build collects. One file a day, one line per event, only ever added to.
 * It lives in the app's cache folder beside the news cache and never in git:
 * it holds collected headlines.
 *
 * Lines, by their `k`:
 *   b  the baseline: the grid as it stood when the record began
 *   h  a headline and where it landed (a later line for the same id replaces
 *      the earlier one when read, e.g. after the sorter is improved)
 *   f  the filer's answer for a headline, which arrives after it is sorted
 *   r  the model's reading of a headline: the countries it named, the model
 *      and the time. Kept beside the code sorter's placement, never in its
 *      place. The first reading of a headline is the only one that counts,
 *      so what the grid shows for it does not change from one look to the
 *      next.
 *   t  a change seen in the table of ties (the slow clock)
 */

export const RECORD_VERSION = 1;
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;
const DAY_MS = 24 * 3600_000;
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * @param {{
 *   dir: string,
 *   now?: () => number,
 *   memoryDays?: number,
 *   retainDays?: ?number,
 *   log?: (line: string) => void,
 * }} options
 *   `memoryDays`: how many days of lines are held in memory for reading.
 *   `retainDays`: delete day files older than this; null keeps everything.
 */
export function createGridRecord({
  dir,
  now = Date.now,
  memoryDays = 30,
  retainDays = null,
  log = () => {},
}) {
  /** Headlines of the days in memory, by id. */
  const headlines = new Map();
  /** Tie changes and baselines of the days in memory, oldest first. */
  const marks = [];
  /** Every day file on disk: day → number of lines. */
  const days = new Map();
  let loaded = null;
  let writing = Promise.resolve();
  let failed = null;

  function take(line) {
    if (!line || typeof line !== 'object') return;
    if (line.k === 'h' && typeof line.id === 'string') {
      const earlier = headlines.get(line.id);
      headlines.set(line.id, {
        ...line,
        // The first time it was recorded stays; the landing is the latest.
        first: earlier?.first ?? line.at,
        ...(earlier?.filing && !line.filing && { filing: earlier.filing }),
        // A headline sorted again keeps the reading it was given.
        ...(earlier?.reading && { reading: earlier.reading }),
      });
    } else if (line.k === 'f' && typeof line.id === 'string') {
      const headline = headlines.get(line.id);
      if (headline) headline.filing = line.filing;
    } else if (line.k === 'r' && typeof line.id === 'string') {
      const headline = headlines.get(line.id);
      if (headline && !headline.reading && Array.isArray(line.codes))
        headline.reading = {
          codes: line.codes.filter((code) => typeof code === 'string'),
          model: typeof line.model === 'string' ? line.model : null,
          at: line.at ?? null,
        };
    } else if (line.k === 't' || line.k === 'b') {
      marks.push(line);
    }
  }

  async function load() {
    loaded ??= (async () => {
      let names = [];
      try {
        names = await fsp.readdir(dir);
      } catch (error) {
        if (error?.code !== 'ENOENT') failed = error?.code || 'unreadable';
        return;
      }
      const files = names
        .map((name) => DAY_FILE.exec(name)?.[1])
        .filter(Boolean)
        .sort();
      const today = dayOf(now());
      const keepFrom =
        retainDays != null ? dayOf(now() - retainDays * DAY_MS) : null;
      const memoryFrom = dayOf(now() - memoryDays * DAY_MS);
      for (const day of files) {
        const file = path.join(dir, `${day}.jsonl`);
        if (keepFrom && day < keepFrom && day !== today) {
          await fsp.rm(file, { force: true });
          log(
            `[grid] record day ${day} deleted (older than ${retainDays} days)`,
          );
          continue;
        }
        let body = '';
        try {
          body = await fsp.readFile(file, 'utf8');
        } catch {
          continue;
        }
        const lines = body.split('\n').filter(Boolean);
        days.set(day, lines.length);
        if (day < memoryFrom) continue;
        for (const raw of lines) {
          try {
            take(JSON.parse(raw));
          } catch {
            /* a torn last line after a crash is skipped */
          }
        }
      }
    })();
    return loaded;
  }

  /** Add lines to today's file. Writes are queued, never interleaved. */
  function append(lines) {
    if (!lines.length) return writing;
    const at = now();
    const day = dayOf(at);
    const stamped = lines.map((line) => ({
      ...line,
      at: line.at ?? new Date(at).toISOString(),
    }));
    for (const line of stamped) take(line);
    days.set(day, (days.get(day) || 0) + stamped.length);
    const body = stamped.map((line) => JSON.stringify(line)).join('\n') + '\n';
    writing = writing.then(async () => {
      try {
        await fsp.mkdir(dir, { recursive: true });
        await fsp.appendFile(path.join(dir, `${day}.jsonl`), body, 'utf8');
        failed = null;
      } catch (error) {
        failed = error?.code || error?.message || 'write failed';
        log(`[grid] record write failed: ${failed}`);
      }
    });
    return writing;
  }

  return {
    dir,
    load,

    /** Whether a headline is on record with this sorter version. */
    has(id, version) {
      const line = headlines.get(id);
      return Boolean(line && (version == null || line.v === version));
    },

    get(id) {
      return headlines.get(id) || null;
    },

    /** Record headlines and where they landed. */
    addHeadlines(entries) {
      return append(entries.map((entry) => ({ k: 'h', ...entry })));
    },

    /** Record the filer's answers for headlines already on record. */
    addFilings(entries) {
      return append(
        entries
          .filter(({ id }) => headlines.has(id))
          .map(({ id, filing }) => ({ k: 'f', id, filing })),
      );
    },

    /**
     * Record the model's reading of headlines already on record. A headline
     * that has a reading keeps it: a second one is not written.
     * @param {Array<{id: string, codes: string[], model: ?string}>} entries
     */
    addReadings(entries) {
      return append(
        entries
          .filter(({ id }) => headlines.has(id) && !headlines.get(id).reading)
          .map(({ id, codes, model }) => ({ k: 'r', id, codes, model })),
      );
    },

    /** Record the baseline, once, when the record is empty. */
    addBaseline(baseline) {
      if (days.size || marks.some((mark) => mark.k === 'b')) return writing;
      return append([{ k: 'b', record: RECORD_VERSION, ...baseline }]);
    },

    /** Record a change seen in the table of ties. */
    addTieChange(change) {
      return append([{ k: 't', ...change }]);
    },

    /** Headlines in memory, newest first, optionally since a time. */
    headlines({ sinceMs = 0 } = {}) {
      const out = [];
      for (const line of headlines.values())
        if (Date.parse(line.pub || line.at) >= sinceMs) out.push(line);
      return out.sort(
        (a, b) =>
          Date.parse(b.pub || b.at) - Date.parse(a.pub || a.at) ||
          (a.id < b.id ? -1 : 1),
      );
    },

    /** Baselines and tie changes in memory, oldest first. */
    marks() {
      return [...marks];
    },

    /** What the record holds on disk, in numbers. */
    state() {
      const all = [...days.keys()].sort();
      return {
        folder: dir,
        days: all.length,
        firstDay: all[0] || null,
        lastDay: all[all.length - 1] || null,
        lines: [...days.values()].reduce((sum, n) => sum + n, 0),
        headlinesInMemory: headlines.size,
        readingsInMemory: [...headlines.values()].filter((line) => line.reading)
          .length,
        memoryDays,
        retainDays,
        writeError: failed,
      };
    },

    /** Resolves when every queued line is on disk (tests, shutdown). */
    idle() {
      return writing;
    },
  };
}
