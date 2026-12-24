import { existsSync } from 'node:fs';
import path from 'node:path';
import { openTrade } from './trade.js';
import { openBalances, egyptWheatExample } from './balances.js';
import { assessPartner, assessStrategy, strategySettings } from './strategy.js';
import { assessRelevance, demoEvents, eventProducts } from './relevance.js';
import { disruptionScenario } from './scenario.js';
import { demoFlow, demoSource } from './sample.js';

// All reads are local. Query parameters never select files or trigger data builds.
const country = (text) => /^[A-Z]{3}$/.test(text ?? '');
const product = (text) => /^\d{4}(?:\d{2})?$/.test(text ?? '');
const response = (body, status = 200) => ({ status, body });
const invalid = () => response({ error: 'invalid_commerce_query' }, 400);
const missing = () => response({ error: 'no_trade_record' }, 404);
const offline = () => response({ error: 'trade_data_unavailable' }, 503);

function readSettings(query) {
  const settings = {};
  for (const key of Object.keys(strategySettings())) {
    if (query[key] === undefined) continue;
    if (key === 'reasons') settings.reasons = String(query[key]).split(',');
    else if (String(query[key]).trim()) settings[key] = Number(query[key]);
  }
  return strategySettings(settings);
}

function evaluatePair(pair, balances, settings, query) {
  const { products, ...summary } = pair;
  const selected = [];
  let strategic = 0;
  for (const row of products) {
    const { from, to, year } = pair;
    const assessment = assessStrategy(
      {
        from,
        to,
        year,
        ...row,
        domestic: balances?.get(to, row.code, year),
      },
      settings,
    );
    if (assessment.strategic) strategic++;
    if (!assessment.strategic && query.filter === 'strategic') continue;
    const { code, label, usd, importShare, exportShare } = row;
    selected.push({
      code,
      label,
      usd,
      importShare,
      exportShare,
      reasons: assessment.reasons,
    });
  }
  const offset = Number(query.offset || 0);
  return {
    ...summary,
    partner: assessPartner(pair, settings),
    count: products.length,
    strategic,
    matched: selected.length,
    offset,
    products: selected.slice(offset, offset + 25),
  };
}

// Reading the local headline record never runs a collector. Limit the work even
// with long histories. A stored placement is never extended by an inference.
function relatedNews(events, flow, names, asOf) {
  const options = {
    fromName: names.get(flow.from),
    toName: names.get(flow.to),
    asOf,
  };
  const latest = new Map();
  const readings = [];
  // Read the whole window before limiting results. A later exemption (or
  // a same-day conflict) withholds the older inference for this flow only.
  for (const event of events) {
    const reading = assessRelevance(event, flow, options);
    if (reading.withdrawsExposure) {
      const prior = latest.get(reading.action);
      if (!prior || reading.date > prior)
        latest.set(reading.action, reading.date);
    } else if (!['potential', 'direct'].includes(reading.kind)) continue;
    readings.push({ event, reading });
  }
  const results = [];
  const seen = new Set();
  for (const { event, reading } of readings) {
    if (
      reading.kind === 'potential' &&
      latest.get(reading.action) >= reading.date
    )
      continue;
    const id = event.url || event.id || event.title;
    if (seen.has(id)) continue;
    seen.add(id);
    results.push({
      ...reading,
      id: event.id,
      url: event.url,
      source: event.source,
    });
    if (results.length === 8) break;
  }
  return results;
}

function tradeReports(iso3, year, events, trade, balances, names, asOf) {
  const checked = new Map();
  const byFlow = new Map();
  for (const event of events) {
    for (const code of eventProducts(event)) {
      if (!checked.has(code) && checked.size < 24)
        checked.set(code, trade.market(iso3, code, year, 250));
      const market = checked.get(code);
      if (!market) continue;
      for (const cell of event.cells ?? event.grid?.cells ?? []) {
        const peer = Array.isArray(cell) ? cell[0] : cell?.iso3;
        if (!peer || peer === iso3) continue;
        for (const buying of [true, false]) {
          const from = buying ? peer : iso3;
          const to = buying ? iso3 : peer;
          const key = [from, to, code].join('/');
          if (!byFlow.has(key)) {
            const partners = buying ? market.suppliers : market.customers;
            const partner = partners?.find((p) => p.iso3 === peer);
            if (!partner) continue;
            const flow = {
              from,
              to,
              year,
              code,
              label: market.label,
              usd: partner.usd,
              [buying ? 'importShare' : 'exportShare']: partner.share,
              domestic: balances?.get(to, code, year),
            };
            byFlow.set(key, { flow, reports: [] });
          }
          byFlow.get(key).reports.push(event);
        }
      }
    }
  }
  const matches = [];
  for (const { flow, reports } of byFlow.values()) {
    const { from, to, code, label } = flow;
    for (const reading of relatedNews(reports, flow, names, asOf))
      matches.push({ from, to, year, code, label, reading });
  }
  return matches
    .sort((a, b) => (b.reading.date || '').localeCompare(a.reading.date || ''))
    .slice(0, 5);
}

// An event is a starting point, never a shortcut around the relevance
// rules. Bound the candidate search to the actor's leading trade partners.
// A destination explicitly placed on the report is also checked.
function reportLinks(event, events, trade, balances, names, year, asOf) {
  const cells = event.cells ?? event.grid?.cells ?? [];
  const actors = new Set();
  for (const cell of cells) {
    const [id, role, via] = Array.isArray(cell)
      ? cell
      : [cell?.iso3, cell?.role, cell?.via];
    if (role === 'main' && via !== 'outlet' && names.has(id)) actors.add(id);
  }
  if (!actors.size || actors.size > 2) return [];
  const codes = eventProducts(event);
  if (codes.length !== 1) return [];
  const [code] = codes;
  const related = events.filter((item) => eventProducts(item).includes(code));
  const checked = new Set();
  const matches = [];
  for (const actor of actors) {
    const market = trade.market(actor, code, year, 250);
    if (!market) continue;
    for (const selling of [true, false]) {
      const partners = selling ? market.customers : market.suppliers;
      for (const [index, partner] of (partners ?? []).entries()) {
        const other = partner.iso3;
        if (
          (index >= 8 && !actors.has(other)) ||
          !names.has(other) ||
          actor === other
        )
          continue;
        const from = selling ? actor : other;
        const to = selling ? other : actor;
        const key = from + '/' + to;
        if (checked.has(key)) continue;
        checked.add(key);
        const counterpart = trade.market(other, code, year, 250);
        const reverse = (
          selling ? counterpart?.suppliers : counterpart?.customers
        )?.find((r) => r.iso3 === actor);
        if (!reverse) continue;
        const flow = {
          from,
          to,
          code,
          year,
          usd: partner.usd,
          importShare: selling ? reverse.share : partner.share,
          exportShare: selling ? partner.share : reverse.share,
          domestic: balances?.get(to, code, year),
        };
        const reading = relatedNews(related, flow, names, asOf).find(
          (row) => row.id === event.id,
        );
        if (reading)
          matches.push({ from, to, code, year, label: market.label, reading });
      }
    }
  }
  return matches.sort(
    (a, b) => (b.reading.share ?? 0) - (a.reading.share ?? 0),
  );
}

export function createCommerce({
  env = process.env,
  directory,
  now = Date.now,
  getNews = async () => [],
  getCountries,
  loadTrade = openTrade,
  loadBalances = openBalances,
  exists = existsSync,
}) {
  const tradeFile = env.GEV_TRADE_DB || path.join(directory, 'commerce.sqlite');
  const balanceFile =
    env.GEV_BALANCES_FILE || path.join(directory, 'balances.json');
  let trade, balances, names;
  let stopped = false;
  async function read(query) {
    if (stopped) return offline();
    const { view = 'info', iso3, from, to, code, demo } = query;
    const year = Number(query.year || 2024);
    if (![2022, 2023, 2024].includes(year)) return invalid();
    const settings = readSettings(query);
    const fraction = Number(query.fraction ?? 0.25);
    if (!(fraction >= 0 && fraction <= 1)) return invalid();
    if (demo !== undefined && !['flow', 'info'].includes(view))
      return invalid();
    const example = demoEvents.find((item) => item.id === demo);
    if (demo !== undefined && view === 'flow' && !example) return invalid();
    if (!trade && exists(tradeFile)) trade = loadTrade(tradeFile);
    if (!balances && exists(balanceFile)) balances = loadBalances(balanceFile);
    const info = trade?.info();
    if (view === 'info') {
      return response({
        available: Boolean(trade),
        trade: info ?? null,
        balances: balances?.info() ?? null,
        ...(demo !== undefined && { examples: demoEvents }),
        settings,
      });
    }
    if (!trade && !example) return offline();
    if (view === 'search') {
      const q = String(query.q || '').trim();
      if (!q || q.length > 80) return invalid();
      return response({ products: trade.search(q, 20) });
    }
    if (!names)
      names = new Map(
        (await getCountries()).map((row) => [row.iso3, row.name]),
      );
    if (stopped) return offline();
    const valid = (id) => country(id) && names.has(id);
    const asOf = new Date(now()).toISOString().slice(0, 10);
    if (view === 'reports') {
      const events = await getNews();
      if (stopped) return offline();
      const candidates = events.filter(
        (event) => event.id && eventProducts(event).length === 1,
      );
      if (query.id == null)
        return response({
          reports: candidates
            .slice(0, 8)
            .map(({ id, title, publishedAt, source }) => ({
              id,
              title,
              publishedAt,
              source,
            })),
        });
      const event = candidates.find((item) => item.id === query.id);
      if (!event) return missing();
      return response({
        links: reportLinks(event, events, trade, balances, names, year, asOf),
      });
    }
    if (view === 'country' || view === 'market') {
      if (!valid(iso3)) return invalid();
      if (view === 'market') {
        if (!product(code)) return invalid();
        const market = trade.market(iso3, code, year, 250);
        return market
          ? response({
              ...market,
              domestic: balances?.get(iso3, code, year) ?? null,
            })
          : missing();
      }
      const row = trade.country(iso3, { year, limit: 20 });
      if (!row) return missing();
      const news = await getNews();
      if (stopped) return offline();
      return response({
        ...row,
        events: tradeReports(iso3, year, news, trade, balances, names, asOf),
      });
    }
    if (!valid(from) || !valid(to) || from === to) return invalid();
    if (view === 'pair') {
      if (!/^\d{1,4}$/.test(query.offset ?? '0')) return invalid();
      const pair = trade.pair(from, to, { year, limit: 2000 });
      const reverse = trade.pairValue(to, from, year);
      return response({
        pair: pair ? evaluatePair(pair, balances, settings, query) : null,
        reverse,
        settings,
      });
    }
    if (view !== 'flow' || !product(code)) return invalid();
    if (
      example &&
      !(from === 'RUS' && to === 'EGY' && code === '1001' && year === 2024)
    )
      return invalid();
    const record = trade?.flow(from, to, code, year);
    if (!record && !example) return missing();
    const domestic = example?.missingDomestic
      ? null
      : (balances?.get(to, code, year) ??
        (example ? egyptWheatExample() : null));
    const flow = { ...(record ?? demoFlow), domestic };
    const events = example
      ? [assessRelevance(example, flow, { asOf: example.date })]
      : relatedNews(await getNews(), flow, names, asOf);
    const { release, source, updated, url, sha256 } = record
      ? info
      : demoSource;
    return response({
      flow,
      baseline: { release, source, updated, url, sha256 },
      example,
      events,
      settings,
      assessment: assessStrategy(flow, settings),
      scenario: disruptionScenario(flow, fraction),
    });
  }
  return {
    read,
    close() {
      stopped = true;
      trade?.close();
      trade = null;
      balances = null;
    },
  };
}
