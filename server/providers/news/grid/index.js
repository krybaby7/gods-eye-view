import path from 'node:path';
import { promises as fsp } from 'node:fs';

import { defaultSourceRoot } from '../../common/source-root.js';
import { loadGridSorter } from './build.js';
import { pairKey } from './cells.js';
import { isPlaced, landHeadline } from './landing.js';
import { compareModes, heavySettings, isHeavy, tiesInMode } from './modes.js';
import { placementsOf } from './placement.js';
import { createClaudeGridReader } from './reader-claude.js';
import { createGridReader, READER_LIST } from './reader.js';
import { createGridRecord } from './record.js';
import { buildTies, loadTieInputs, TIE_KINDS } from './ties.js';

/**
 * The country grid: the engine behind the globe. It sorts every collected
 * headline onto the countries it is about, keeps a forward record of what
 * landed, holds one table of ties, and answers what is on a country, on a
 * pair and on a group, with everything or with heavy ties only.
 *
 * It makes no request and uses no key. A failure here never stops the news
 * from being collected: every entry point is guarded by its caller.
 *
 * One part can start a Claude run: the model reader (reader.js), which reads
 * the countries of kept headlines in rounds. It is off unless GRID_READER=on.
 * Its reading is kept beside the code sorter's placement, and every placement
 * of a read headline says who made it (placement.js).
 */

const DAY_MS = 24 * 3600_000;
const DEFAULT_WINDOW_DAYS = 7;
const MAX_WINDOW_DAYS = 30;
const LIST_CAP = 60;

/**
 * @param {{
 *   root?: string,
 *   cacheDir: string,
 *   env?: Record<string, string|undefined>,
 *   now?: () => number,
 *   log?: (line: string) => void,
 *   reader?: {model?: object, claudeOptions?: object, slot?: object},
 * }} options `cacheDir` is the news cache folder. The record is kept in
 *   `<cacheDir>/grid/record`; the saved World Board is looked for beside the
 *   news cache, in `<cacheDir>/../world/state.json`. `reader` is for tests:
 *   a stand-in for the model, or for the Claude Code program.
 */
export function createGrid({
  root = defaultSourceRoot,
  cacheDir,
  env = process.env,
  now = Date.now,
  log = () => {},
  reader: readerOptions = {},
}) {
  const gridDir = path.join(cacheDir, 'grid');
  const retain = Number(env.GRID_RECORD_DAYS);
  const record = createGridRecord({
    dir: path.join(gridDir, 'record'),
    now,
    memoryDays: MAX_WINDOW_DAYS,
    retainDays: retain > 0 ? retain : null,
    log,
  });
  const homeDesks = String(env.GRID_HOME_DESKS || '').toLowerCase() !== 'off';
  let loading = null;
  /** @type {?{cells: object, sorter: object, lexicon: object, ties: object, notes: string[], people: number, board: boolean}} */
  let state = null;
  /** The item store of each list that has been sorted, by list id. */
  const stores = new Map();
  const reader = createGridReader({
    dir: gridDir,
    record,
    cells: () => state.cells,
    outletName: (sourceId) => state.outletNames.get(sourceId) || sourceId,
    model:
      readerOptions.model ??
      createClaudeGridReader({ env, ...readerOptions.claudeOptions }),
    env,
    now,
    log,
    ...(readerOptions.slot && { slot: readerOptions.slot }),
  });

  async function load() {
    const inputs = await loadTieInputs({
      root,
      worldCacheDir: path.dirname(cacheDir),
    });
    const built = await loadGridSorter({
      root,
      people: inputs.board.people,
      homeDesks,
    });
    const ties = buildTies({
      cells: built.cells,
      ...inputs,
      today: new Date(now()).toISOString().slice(0, 10),
    });
    await record.load();
    state = {
      ...built,
      ties,
      notes: inputs.notes,
      people: inputs.board.people.length,
      board: inputs.board.present,
    };
    await noteTies();
    return state;
  }

  /** Resolves when the grid is built. Rejects if a shipped file is broken. */
  function ready() {
    loading ??= load().catch((error) => {
      loading = null;
      throw error;
    });
    return loading;
  }

  /**
   * The slow clock. The first time, write the baseline. After that, compare
   * the table of ties with the one last seen and record what changed.
   */
  async function noteTies() {
    const seenFile = path.join(gridDir, 'ties-seen.json');
    const ids = state.ties.current.map((tie) => tie.id).sort();
    let seen = null;
    try {
      seen = JSON.parse(await fsp.readFile(seenFile, 'utf8'));
    } catch {
      /* first run */
    }
    const summary = state.ties.summary();
    if (!Array.isArray(seen?.ids)) {
      await record.addBaseline({
        cells: state.cells.list.length,
        ties: summary.ties,
        byKind: summary.byKind,
        sorter: state.sorter.version,
        board: state.board,
      });
    } else {
      const before = new Set(seen.ids);
      const after = new Set(ids);
      const added = ids.filter((id) => !before.has(id));
      const removed = seen.ids.filter((id) => !after.has(id));
      if (added.length || removed.length)
        await record.addTieChange({
          added: added
            .slice(0, 500)
            .map((id) => tieLine(state.ties.byId.get(id))),
          removed: removed.slice(0, 500),
          addedCount: added.length,
          removedCount: removed.length,
          ties: summary.ties,
        });
      else return;
    }
    try {
      await fsp.mkdir(gridDir, { recursive: true });
      await fsp.writeFile(seenFile, JSON.stringify({ ids }), 'utf8');
    } catch (error) {
      log(
        `[grid] could not save the list of ties seen: ${error?.code || error}`,
      );
    }
  }

  const tieLine = (tie) => ({
    id: tie.id,
    kind: tie.kind,
    members: tie.members,
    ...(tie.group && { group: tie.group }),
  });

  /** What an item carries once sorted; small, it travels to the browser. */
  const compact = (landing) => ({
    v: landing.v,
    cells: landing.cells,
    groups: landing.groups,
    scope: landing.scope,
    ...(landing.unplaced && { unplaced: landing.unplaced }),
  });

  const filingOf = (item) =>
    item.filing
      ? {
          keep: Boolean(item.filing.keep),
          area: item.filing.area ?? null,
          area2: item.filing.area2 ?? null,
        }
      : null;

  /**
   * Sort every headline of one list that this version of the sorter has not
   * placed yet, note where each landed, and add filings that have arrived
   * since. The sorting itself happens at once, in the caller's turn, so a
   * reader never sees a list half sorted; the record is written behind it.
   * Does nothing until the grid is ready. Idempotent, and cheap when nothing
   * is new.
   *
   * @param {{theaterId: string, store: object}} context
   * @returns {{sorted: number, filed: number, written: Promise<void>}}
   */
  function sortStore({ theaterId, store }) {
    if (!state) return { sorted: 0, filed: 0, written: Promise.resolve() };
    stores.set(theaterId, store);
    const { sorter } = state;
    const lines = [];
    const filings = [];
    for (const item of store.list()) {
      const known = record.get(item.id);
      if (known?.v === sorter.version) {
        // Already on record: put the landing back on the item if a restart
        // lost it, and note a filing that arrived after the sorting.
        if (item.grid?.v !== sorter.version)
          store.setGrid(item.id, compact(lineLanding(known)));
        const filing = filingOf(item);
        if (filing && !known.filing) filings.push({ id: item.id, filing });
        continue;
      }
      const landing = landHeadline(sorter.sort(item));
      store.setGrid(item.id, compact(landing));
      const filing = filingOf(item);
      lines.push({
        id: item.id,
        list: theaterId,
        src: item.sourceId,
        per: item.perspective,
        title: item.title,
        url: item.url,
        pub: item.publishedAt || item.collectedAt,
        col: item.collectedAt,
        lang: item.language,
        v: landing.v,
        cells: landing.cells.map(({ iso3, role, via }) => [iso3, role, via]),
        pairs: landing.pairs,
        groups: landing.groups,
        places: landing.places,
        scope: landing.scope,
        ...(landing.unplaced && { unplaced: landing.unplaced }),
        ...(landing.manyCountries && { many: true }),
        ...(filing && { filing }),
      });
    }
    let written = Promise.resolve();
    if (lines.length) written = record.addHeadlines(lines);
    if (filings.length) written = record.addFilings(filings);
    return { sorted: lines.length, filed: filings.length, written };
  }

  /** The landing a record line holds, in the shape an item carries. */
  const lineLanding = (line) => ({
    v: line.v,
    cells: line.cells.map(([iso3, role, via]) => ({ iso3, role, via })),
    groups: line.groups || [],
    scope: line.scope,
    ...(line.unplaced && { unplaced: line.unplaced }),
  });

  // ---- Reading the grid -------------------------------------------------

  const windowOf = (days) => {
    const n = Number(days);
    const span = n > 0 ? Math.min(n, MAX_WINDOW_DAYS) : DEFAULT_WINDOW_DAYS;
    return { days: span, sinceMs: now() - span * DAY_MS };
  };

  /**
   * A record line as the grid shows it. A headline the model has read is
   * shown with the code sorter's placement and the model's reading joined;
   * the line on the record keeps the two apart.
   */
  const shownLine = (line) =>
    line.reading ? { ...line, ...placementsOf(line) } : line;

  /** A record line as the readers of the grid see a headline. */
  const view = (line) => ({
    id: line.id,
    title: line.title,
    url: line.url,
    sourceId: line.src,
    source: state.outletNames.get(line.src) || line.src,
    perspective: line.per,
    publishedAt: line.pub,
    list: line.list,
    cells: line.cells.map(([iso3, role, via, by]) => ({
      iso3,
      role,
      via,
      ...(by && { by }),
    })),
    groups: line.groups || [],
    scope: line.scope,
    ...(line.filing && { filing: line.filing }),
    ...(line.reading && { read: true }),
  });

  const isSetAside = (line) => line.filing?.keep === false;
  const mainCodes = (line) =>
    line.cells.filter(([, role]) => role === 'main').map(([iso3]) => iso3);

  /** Headlines in the window, split into kept and set aside by the filer. */
  function windowed(days) {
    const span = windowOf(days);
    const kept = [];
    let setAside = 0;
    for (const line of record.headlines({ sinceMs: span.sinceMs }))
      if (isSetAside(line)) setAside++;
      else kept.push(shownLine(line));
    return { ...span, kept, setAside };
  }

  const tieView = (tie, settings, partner) => ({
    id: tie.id,
    kind: tie.kind,
    label: tie.label,
    family: tie.family,
    heavy: isHeavy(tie, settings),
    ...(tie.group ? { group: tie.group } : {}),
    members: tie.members,
    ...(partner && { with: partner }),
    ...(tie.others.length && { others: tie.others }),
    directed: tie.directed,
    from: tie.from,
    to: tie.to,
    start: tie.start,
    detail: tie.detail,
    sources: tie.sources,
    basis: tie.basis,
    reviewed: tie.reviewed,
    origin: tie.origin,
    ...(tie.measure && { measure: tie.measure }),
    ...(tie.scope && { scope: tie.scope }),
  });

  const byDay = (lines) => {
    const counts = new Map();
    for (const line of lines) {
      const day = String(line.pub || line.at).slice(0, 10);
      counts.set(day, (counts.get(day) || 0) + 1);
    }
    return [...counts].sort().map(([day, count]) => ({ day, count }));
  };

  const byArea = (lines) => {
    const counts = {};
    for (const line of lines)
      for (const area of [line.filing?.area, line.filing?.area2])
        if (area) counts[area] = (counts[area] || 0) + 1;
    return counts;
  };

  const nameOf = (code) => state.cells.byCode.get(code)?.name || code;

  /**
   * One country: its news, its ties with the news on each, and the
   * countries it is in the news with.
   * @param {string} iso3
   * @param {{mode?: string, days?: number|string, share?: string, floor?: string, kinds?: string}} [query]
   */
  async function cell(iso3, query = {}) {
    await ready();
    const found = state.cells.byCode.get(String(iso3 || '').toUpperCase());
    if (!found) return null;
    const code = found.iso3;
    const settings = heavySettings(query);
    const mode = query.mode === 'heavy' ? 'heavy' : 'everything';
    const { days, kept, setAside } = windowed(query.days);
    const main = [];
    const mentioned = [];
    const partners = new Map();
    // Who placed each headline on this country; `unread` has no reading.
    const placedBy = { both: 0, model: 0, code: 0, unread: 0 };
    for (const line of kept) {
      const entry = line.cells.find(([c]) => c === code);
      if (!entry) continue;
      if (entry[1] !== 'main') {
        mentioned.push(line);
        continue;
      }
      main.push(line);
      placedBy[entry[3] || 'unread']++;
      for (const other of mainCodes(line))
        if (other !== code) {
          if (!partners.has(other)) partners.set(other, []);
          partners.get(other).push(line);
        }
    }
    const allTies = state.ties.ofCell(code);
    const shown = tiesInMode(allTies, mode, settings);
    const groupNews = new Map();
    for (const line of kept)
      for (const group of line.groups || []) {
        if (!groupNews.has(group)) groupNews.set(group, []);
        groupNews.get(group).push(line);
      }
    const ties = shown.map((tie) => {
      const partner = tie.group
        ? null
        : tie.members.find((member) => member !== code) || null;
      const news = tie.group
        ? groupNews.get(tie.group) || []
        : tie.members.length === 2 && partner
          ? partners.get(partner) || []
          : main.filter((line) => {
              const codes = mainCodes(line);
              return tie.members.some((m) => m !== code && codes.includes(m));
            });
      return {
        ...tieView(tie, settings, partner),
        ...(partner && { withName: nameOf(partner) }),
        news: { count: news.length, latest: news.slice(0, 3).map(view) },
      };
    });
    ties.sort(
      (a, b) =>
        b.news.count - a.news.count ||
        Number(b.heavy) - Number(a.heavy) ||
        (b.measure?.share || 0) - (a.measure?.share || 0) ||
        a.kind.localeCompare(b.kind) ||
        a.id.localeCompare(b.id),
    );
    const tiedTo = new Set();
    for (const tie of allTies)
      for (const member of tie.members) if (member !== code) tiedTo.add(member);
    const together = [...partners]
      .map(([other, lines]) => ({
        iso3: other,
        name: nameOf(other),
        count: lines.length,
        hasTie: tiedTo.has(other),
        heavyTie: state.ties
          .between(code, other)
          .some((tie) => isHeavy(tie, settings)),
        latest: lines.slice(0, 3).map(view),
      }))
      .sort((a, b) => b.count - a.count || a.iso3.localeCompare(b.iso3));
    return {
      cell: found,
      mode,
      settings,
      window: { days },
      news: {
        main: main.slice(0, LIST_CAP).map(view),
        mentioned: mentioned.slice(0, 20).map(view),
        counts: {
          main: main.length,
          mentioned: mentioned.length,
          inside: main.filter((line) => line.scope === 'inside').length,
          between: main.filter((line) => line.scope === 'between').length,
          placedBy,
        },
        byArea: byArea(main),
        byDay: byDay(main),
      },
      reader: await reader.summary({ store: stores.get(READER_LIST) }),
      ties,
      tieCounts: {
        everything: allTies.length,
        heavy: tiesInMode(allTies, 'heavy', settings).length,
        shown: ties.length,
      },
      together,
      setAsideInWindow: setAside,
    };
  }

  /** Two countries: the ties between them and the news that names both. */
  async function pair(a, b, query = {}) {
    await ready();
    const first = state.cells.byCode.get(String(a || '').toUpperCase());
    const second = state.cells.byCode.get(String(b || '').toUpperCase());
    if (!first || !second || first.iso3 === second.iso3) return null;
    const settings = heavySettings(query);
    const mode = query.mode === 'heavy' ? 'heavy' : 'everything';
    const { days, kept } = windowed(query.days);
    const key = pairKey(first.iso3, second.iso3);
    const news = kept.filter((line) => {
      const codes = mainCodes(line);
      return codes.includes(first.iso3) && codes.includes(second.iso3);
    });
    const all = state.ties.between(first.iso3, second.iso3);
    return {
      pair: key,
      a: first,
      b: second,
      mode,
      settings,
      window: { days },
      ties: tiesInMode(all, mode, settings).map((tie) =>
        tieView(tie, settings),
      ),
      tieCounts: {
        everything: all.length,
        heavy: tiesInMode(all, 'heavy', settings).length,
      },
      news: {
        count: news.length,
        items: news.slice(0, LIST_CAP).map(view),
        byDay: byDay(news),
        byArea: byArea(news),
      },
      onlyInTheNewsTogether: all.length === 0 && news.length > 0,
    };
  }

  /** The whole grid in one answer: where the news is, and the two modes. */
  async function overview(query = {}) {
    await ready();
    const settings = heavySettings(query);
    const mode = query.mode === 'heavy' ? 'heavy' : 'everything';
    const { days, kept, setAside } = windowed(query.days);
    const perCell = new Map();
    const perPair = new Map();
    const perGroup = new Map();
    const unplaced = [];
    let inside = 0;
    let between = 0;
    let readByModel = 0;
    const placedBy = { both: 0, model: 0, code: 0 };
    for (const line of kept) {
      if (line.reading) readByModel++;
      for (const [, , , by] of line.cells) if (by) placedBy[by]++;
      if (!isPlaced({ cells: line.cells, groups: line.groups })) {
        unplaced.push(line);
        continue;
      }
      if (line.scope === 'inside') inside++;
      if (line.scope === 'between') between++;
      for (const [code, role] of line.cells) {
        if (!perCell.has(code))
          perCell.set(code, { main: 0, mentioned: 0, latest: null });
        const entry = perCell.get(code);
        entry[role === 'main' ? 'main' : 'mentioned']++;
        if (role === 'main') entry.latest ??= line;
      }
      for (const key of line.pairs || []) {
        if (!perPair.has(key)) perPair.set(key, []);
        perPair.get(key).push(line);
      }
      for (const group of line.groups || []) {
        if (!perGroup.has(group)) perGroup.set(group, []);
        perGroup.get(group).push(line);
      }
    }
    const cells = state.cells.list
      .map((found) => {
        const news = perCell.get(found.iso3);
        const ties = state.ties.ofCell(found.iso3);
        return {
          ...found,
          main: news?.main || 0,
          mentioned: news?.mentioned || 0,
          ties: tiesInMode(ties, mode, settings).length,
          latest: news?.latest ? view(news.latest) : null,
        };
      })
      .sort((x, y) => y.main - x.main || x.iso3.localeCompare(y.iso3));
    const pairs = [...perPair]
      .map(([key, lines]) => {
        const [a, b] = key.split('|');
        const ties = state.ties.between(a, b);
        const shown = tiesInMode(ties, mode, settings);
        return {
          pair: key,
          a,
          b,
          aName: nameOf(a),
          bName: nameOf(b),
          count: lines.length,
          ties: shown.length,
          tieKinds: [...new Set(shown.map((tie) => tie.kind))],
          heavy: ties.some((tie) => isHeavy(tie, settings)),
          onlyInTheNewsTogether: ties.length === 0,
          latest: view(lines[0]),
        };
      })
      .sort((x, y) => y.count - x.count || x.pair.localeCompare(y.pair));
    const groups = [...perGroup]
      .map(([name, lines]) => ({
        name,
        count: lines.length,
        ties: state.ties.ofGroup(name).length,
        latest: view(lines[0]),
      }))
      .sort((x, y) => y.count - x.count || x.name.localeCompare(y.name));
    return {
      mode,
      settings,
      window: { days },
      totals: {
        headlines: kept.length,
        placed: kept.length - unplaced.length,
        notPlaced: unplaced.length,
        insideOneCountry: inside,
        betweenCountries: between,
        setAsideByFiler: setAside,
        readByModel,
        placedBy,
        countriesInTheNews: cells.filter((entry) => entry.main > 0).length,
        pairsInTheNews: pairs.length,
        pairsWithNoTieOnFile: pairs.filter((p) => p.onlyInTheNewsTogether)
          .length,
      },
      cells,
      pairs: pairs.slice(0, 200),
      groups,
      notPlaced: unplaced.slice(0, 40).map(view),
      modes: compareModes(state.ties.current, settings),
      marks: record.marks().slice(-20),
    };
  }

  /** What the grid is made of and how the record stands. No headlines. */
  async function status() {
    await ready();
    return {
      sorter: {
        version: state.sorter.version,
        spellings: state.lexicon.entries.size,
        officeHolders: state.people,
        homeDesks: homeDesks ? state.lexicon.homeDesks.size : 0,
      },
      cells: state.cells.list.length,
      ties: state.ties.summary(),
      kinds: TIE_KINDS,
      savedBoard: state.board,
      notes: state.notes,
      record: record.state(),
      reader: await reader.status({ store: stores.get(READER_LIST) }),
    };
  }

  /**
   * Let the model reader start a round if one is due: after a collection
   * pass, or right after a Refresh. Returns at once when the reader is off
   * or the grid is not built. Never rejects.
   * @param {{collecting?: boolean, afterRefresh?: boolean}} [context]
   *   `collecting`: whether the app is collecting for the list the reader
   *   reads. Nothing runs when it is not.
   */
  function considerRound({ collecting = false, afterRefresh = false } = {}) {
    if (!state) return Promise.resolve({ started: false, reason: 'not_ready' });
    return reader.consider({
      store: stores.get(READER_LIST),
      collecting,
      afterRefresh,
    });
  }

  return {
    ready,
    sortStore,
    cell,
    pair,
    overview,
    status,
    considerRound,
    // Never collect, file, reassign or rewrite a headline for a trade query.
    recentReports: () =>
      windowed(DEFAULT_WINDOW_DAYS).kept.slice(0, 500).map(view),
    /** Stop a round of the model reader in progress (server close). */
    stop: () => reader.stop(),
    /** Resolves when no round runs and every record line is on disk. */
    async idle() {
      await reader.idle();
      await record.idle();
    },
  };
}
