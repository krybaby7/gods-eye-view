#!/usr/bin/env node
/**
 * Compare two filters on identical bilateral flows with the same denominators.
 * Use audit-trade.mjs for the earlier comparison of route vs full-flow inputs.
 * No network, data builds, application writes or changes to grid defaults.
 */
import { parseArgs } from 'node:util';
import { loadWorldRegistry } from '../../server/providers/world/registry.js';
import { openTrade } from '../../server/providers/news/grid/commerce/trade.js';
import { openBalances } from '../../server/providers/news/grid/commerce/balances.js';
import {
  assessStrategy,
  STRATEGY_DEFAULTS,
} from '../../server/providers/news/grid/commerce/strategy.js';
import {
  isHeavy,
  HEAVY_DEFAULTS,
} from '../../server/providers/news/grid/modes.js';

const ENERGY = ['2701', '2709', '2710', '271111'];
const CASES = [
  // Compare both trade directions, high and low scale, agriculture,
  // manufactured goods, hubs, a small market and the ambiguous 100% case.
  ['RUS', 'EGY', '1001'],
  ['EGY', 'RUS', '0805'],
  ['EGY', 'RUS', '0701'],
  ['EGY', 'RUS', '160510'],
  ['USA', 'IND', '271111'],
  ['SAU', 'CHN', '2709'],
  ['CAN', 'BRA', '3104'],
  ['GHA', 'NLD', '1801'],
  ['TWN', 'USA', '8542'],
  ['TWN', 'USA', '854231'],
  ['KOR', 'SGP', '8542'],
  ['FJI', 'KIR', '1006'],
];

function heavy(flow) {
  if (!(flow.importTonnes > 0 && flow.tonnes != null)) return null;
  return isHeavy({
    family: 'dependence',
    measure: {
      share: flow.tonnes / flow.importTonnes,
      itemTotal: flow.importTonnes,
    },
  });
}

function describe(flow, assessment) {
  return {
    from: flow.from,
    to: flow.to,
    code: flow.code,
    year: flow.year,
    usd: flow.usd,
    tonnes: flow.tonnes,
    importTonnes: flow.importTonnes,
    importEstimated: flow.importEstimated,
    importsUsd: flow.importsUsd,
    exportsUsd: flow.exportsUsd,
    nationalImportsUsd: flow.nationalImportsUsd,
    nationalExportsUsd: flow.nationalExportsUsd,
    importHHI: flow.importHHI,
    exportHHI: flow.exportHHI,
    importShare: flow.importShare,
    exportShare: flow.exportShare,
    fullHeavy: heavy(flow),
    selected: assessment.strategic,
    reasons: assessment.reasons.map((r) => r.id + '-' + r.side),
    evidence: assessment.evidence,
  };
}

// Compute imports and exports once per country and product. Count endpoints
// from the board, but retain other partners in the full published totals.
function energyRows(trade, balances, countries, year, history) {
  const totals = new Map(
    [...countries].map((iso3) => [
      iso3,
      trade.country(iso3, { year, limit: 1 }),
    ]),
  );
  const flows = [];
  for (const code of ENERGY) {
    const market = new Map(
      [...countries].map((iso3) => [iso3, trade.market(iso3, code, year, 250)]),
    );
    for (const [to, imports] of market) {
      if (!imports) continue;
      const domestic = balances.get(to, code, year);
      for (const row of imports.suppliers) {
        const from = row.iso3;
        if (!countries.has(from)) continue;
        const exportsUsd = market.get(from).exportsUsd;
        const key = from + '/' + to + '/' + code;
        if (!history.has(key)) history.set(key, []);
        const annual = history.get(key);
        const obs = {
          year,
          usd: row.usd,
          importShare: row.share,
          exportShare: row.usd / exportsUsd,
        };
        annual.push(obs);
        flows.push({
          from,
          to,
          code,
          ...obs,
          tonnes: row.tonnes,
          estimated: row.estimated,
          importTonnes: imports.importTonnes,
          importEstimated: imports.importEstimated,
          importHHI: imports.importHHI,
          exportHHI: market.get(from).exportHHI,
          importsUsd: imports.importsUsd,
          exportsUsd,
          nationalImportsUsd: totals.get(to).importsUsd,
          nationalExportsUsd: totals.get(from).exportsUsd,
          domestic,
          history: annual,
        });
      }
    }
  }
  return flows;
}

function summarize(flows, includeDetails) {
  const counts = {
    flows: flows.length,
    unknownHeavy: 0,
    selectedWithUnknownHeavy: 0,
    fullHeavy: 0,
    selected: 0,
    retained: 0,
    entered: 0,
    left: 0,
    missingBalance: 0,
    modelledQuantity: 0,
  };
  const byReason = Object.fromEntries(
    STRATEGY_DEFAULTS.reasons.map((id) => [id, 0]),
  );
  const sensitivity = { 10: 0, 20: 0, 50: 0 };
  // Keep national weight gates fixed. Turning off the scale reason is
  // equivalent to taking the union of the other five reasons.
  const withoutScale = {
    scaleOnly: 0,
    selected: 0,
    retained: 0,
    entered: 0,
    left: 0,
    selectedWithUnknownHeavy: 0,
  };
  const differences = [];
  for (const flow of flows) {
    const baseline = heavy(flow);
    const assessment = assessStrategy(flow);
    const { strategic, reasons } = assessment;
    if (baseline === null) {
      counts.unknownHeavy++;
      if (strategic) counts.selectedWithUnknownHeavy++;
    }
    if (baseline) counts.fullHeavy++;
    if (strategic) counts.selected++;
    const otherReason = reasons.some((r) => r.id !== 'scale');
    if (strategic && !otherReason) withoutScale.scaleOnly++;
    if (otherReason) {
      withoutScale.selected++;
      if (baseline === null) withoutScale.selectedWithUnknownHeavy++;
      else if (baseline) withoutScale.retained++;
      else withoutScale.entered++;
    } else if (baseline) withoutScale.left++;
    if (!flow.domestic) counts.missingBalance++;
    if (flow.estimated) counts.modelledQuantity++;
    if (baseline && strategic) counts.retained++;
    if (baseline === false && strategic) counts.entered++;
    if (baseline && !strategic) counts.left++;
    if (includeDetails && baseline !== strategic)
      differences.push(describe(flow, assessment));
    for (const id of new Set(reasons.map((r) => r.id))) byReason[id]++;
    for (const percent of Object.keys(sensitivity)) {
      const match =
        Number(percent) / 100 === STRATEGY_DEFAULTS.minShare
          ? assessment
          : assessStrategy(flow, { minShare: Number(percent) / 100 });
      if (match.strategic) sensitivity[percent]++;
    }
  }
  return {
    counts,
    byReason,
    selectedByThresholdPercent: sensitivity,
    withoutScale,
    ...(includeDetails && { differences }),
  };
}

// Match the pair explorer at HS4 resolution. The 20% comparator here is a
// pure value-share screen, distinct from the grid's weight-based Heavy mode.
function comparePair(trade, balances, from, to, details) {
  const year = 2024;
  const pair = trade.pair(from, to, { year, limit: 2000 });
  if (!pair) return { from, to, year, unavailable: true };
  if (pair.products.length !== pair.productCount)
    throw new Error('Pair would be truncated.');
  const counts = {
    headings: pair.productCount,
    supplierShareOnly: 0,
    selected: 0,
    retained: 0,
    entered: 0,
    left: 0,
  };
  const selectedCodes = [];
  for (const row of pair.products) {
    const flow = { ...row, domestic: balances.get(to, row.code, year) };
    const match = assessStrategy(flow);
    const baseline = row.importShare >= 0.2;
    if (baseline) counts.supplierShareOnly++;
    if (baseline && !match.strategic) counts.left++;
    if (!match.strategic) continue;
    counts.selected++;
    if (baseline) counts.retained++;
    else counts.entered++;
    if (details)
      selectedCodes.push({
        code: row.code,
        reasons: match.reasons.map((r) => r.id + '-' + r.side),
      });
  }
  return { from, to, year, ...counts, ...(details && { selectedCodes }) };
}

export async function compareStrategy({ db, balances, details = false }) {
  if (!db || !balances)
    throw new Error('Pass --db PATH --balances PATH [--details]');
  const context = openBalances(balances);
  if (!context.info().available) throw new Error(context.info().reason);
  const registry = new Set(
    (await loadWorldRegistry()).countries.map((row) => row.iso3),
  );
  const trade = openTrade(db);
  try {
    const { source, release, updated, years, countries } = trade.info();
    if (countries.length > 250)
      throw new Error('Partner lists would be truncated.');
    const endpoints = new Set(countries.filter((c) => registry.has(c)));
    const energy = {};
    const history = new Map();
    for (const year of years.toSorted((a, b) => a - b)) {
      const flows = energyRows(trade, context, endpoints, year, history);
      energy[year] = summarize(flows, details);
    }
    const cases = CASES.map(([from, to, code]) => {
      const year = 2024;
      const flow = trade.flow(from, to, code, year);
      if (!flow) return { from, to, code, year, unavailable: true };
      flow.domestic = context.get(to, code, year);
      return describe(flow, assessStrategy(flow));
    });
    return {
      source,
      release,
      updated,
      balances: context.info().sources,
      energyCodes: ENERGY,
      heavy: HEAVY_DEFAULTS,
      strategy: STRATEGY_DEFAULTS,
      energy,
      pairs: [
        ['RUS', 'EGY'],
        ['CHN', 'USA'],
        ['FJI', 'KIR'],
      ].flatMap(([a, b]) => [
        comparePair(trade, context, a, b, details),
        comparePair(trade, context, b, a, details),
      ]),
      cases,
    };
  } finally {
    trade.close();
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      db: { type: 'string' },
      balances: { type: 'string' },
      details: { type: 'boolean' },
    },
  });
  console.log(JSON.stringify(await compareStrategy(values), null, 2));
}
