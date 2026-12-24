/**
 * Read only from the versioned snapshot produced by scripts/commerce/build-trade.mjs.
 * Shares are fractions, values are current USD, weights are metric tonnes.
 * An unavailable flow or denominator stays unknown.
 */
import { DatabaseSync } from 'node:sqlite';

// Short reader labels for common headings. Customs codes and full HS6
// source descriptions remain available to distinguish individual lines.
const headings = {
  '0201': 'Fresh or chilled beef',
  '0202': 'Frozen beef',
  '0203': 'Pork',
  '0207': 'Poultry meat and edible offal',
  '0402': 'Concentrated or sweetened milk and cream',
  '0713': 'Dried pulses',
  '0803': 'Bananas and plantains',
  '0808': 'Apples, pears and quinces',
  '0901': 'Coffee and coffee products',
  '0805': 'Citrus fruit',
  '0701': 'Potatoes',
  1001: 'Wheat and meslin',
  1005: 'Maize',
  1006: 'Rice',
  1201: 'Soya beans',
  1507: 'Soya-bean oil',
  1511: 'Palm oil',
  1512: 'Sunflower, safflower or cottonseed oils',
  1514: 'Rape, colza or mustard oils',
  1701: 'Cane or beet sugar and sucrose',
  1801: 'Cocoa beans',
  2601: 'Iron ores and concentrates',
  2603: 'Copper ores and concentrates',
  2701: 'Coal',
  2709: 'Crude petroleum',
  2710: 'Refined petroleum products',
  2711: 'Petroleum gases and other gaseous hydrocarbons',
  2716: 'Electrical energy',
  3002: 'Blood, cultures, vaccines and other biological products',
  3004: 'Medicines in measured doses or retail packs',
  3102: 'Nitrogen fertilisers',
  3103: 'Phosphate fertilisers',
  3104: 'Potash fertilisers',
  3105: 'Mixed and other fertilisers',
  3901: 'Polymers of ethylene',
  3902: 'Polymers of propylene and other olefins',
  3921: 'Other plastic plates, sheets, film and strips',
  4407: 'Sawn or chipped wood',
  4412: 'Plywood and laminated wood',
  7108: 'Gold, including gold powder',
  7203: 'Direct reduced iron and related products',
  7204: 'Iron and steel scrap',
  7207: 'Semi-finished iron or non-alloy steel',
  7208: 'Wide hot-rolled iron or non-alloy steel',
  7213: 'Hot-rolled iron or non-alloy steel in coils',
  7214: 'Other iron or non-alloy steel bars and rods',
  7307: 'Iron and steel pipe fittings',
  7308: 'Iron and steel structures and parts',
  7403: 'Unwrought refined copper and copper alloys',
  7601: 'Unwrought aluminium',
  8411: 'Turbojets, turbopropellers and other gas turbines',
  8471: 'Computers and other data processing equipment',
  8507: 'Rechargeable batteries and parts',
  8517: 'Telephones and network communication equipment',
  8523: 'Recorded and unrecorded storage media',
  8541: 'Semiconductors and related devices',
  8542: 'Electronic integrated circuits',
  8544: 'Insulated wire and cable',
  8703: 'Passenger cars and other passenger vehicles',
  8704: 'Goods vehicles',
  8708: 'Motor vehicle parts and accessories',
  8802: 'Aircraft and spacecraft',
};

// CEPII supplies six-digit descriptions. Only use a shared description for a
// broader family if its children agree. Fall back to the numerical heading.
function catalog(db) {
  const labels = new Map();
  const prefixes = new Map();
  for (const { code, label } of db
    .prepare('SELECT code,label FROM products')
    .iterate()) {
    labels.set(code, label);
    const group = code.slice(0, 4);
    const stem = label.split(':')[0].trim();
    if (!prefixes.has(group)) prefixes.set(group, stem);
    else if (stem !== prefixes.get(group)) prefixes.set(group, null);
  }
  for (const [group, stem] of prefixes) {
    labels.set(group, headings[group] || stem || 'HS ' + group);
  }
  return labels;
}

const share = (value, total) =>
  total > 0 && value != null ? value / total : null;
const limitTo = (n, maximum) =>
  Number.isInteger(n) ? Math.min(Math.max(n, 1), maximum) : 10;
const summary = `sum(usd) AS usd,
  CASE WHEN count(*)=count(coalesce(model,raw)) THEN sum(coalesce(model,raw)) END AS tonnes,
  sum(raw) AS knownTonnes, count(raw) AS suppliedLines,
  count(*) AS lines, count(model) AS estimates`;

function dependency(
  from,
  to,
  code,
  label,
  year,
  item,
  imports,
  exports,
  totals,
) {
  return {
    from,
    to,
    code,
    label,
    year,
    ...totals,
    usd: item.usd,
    tonnes: item.tonnes,
    knownTonnes: item.knownTonnes,
    suppliedLines: item.suppliedLines,
    lines: item.lines,
    estimated: item.estimates > 0,
    importsUsd: imports.usd,
    exportsUsd: exports.usd,
    importShare: share(item.usd, imports.usd),
    exportShare: share(item.usd, exports.usd),
    importHHI: imports.hhi,
    exportHHI: exports.hhi,
    importTonnes: imports.tonnes,
    exportTonnes: exports.tonnes,
    importEstimated: imports.estimates > 0,
    exportEstimated: exports.estimates > 0,
    importTonneShare: share(item.tonnes, imports.tonnes),
    exportTonneShare: share(item.tonnes, exports.tonnes),
  };
}

function observation({ year, usd, importShare, exportShare }) {
  return { year, usd, importShare, exportShare };
}

function directions(db, side) {
  const buyer = side === 'M';
  const home = buyer ? 'dst' : 'src';
  const peer = buyer ? 'src' : 'dst';
  const totalQuery = db.prepare(
    'SELECT sum(usd) AS usd FROM partners WHERE year=? AND ' + home + '=?',
  );
  const partners = db.prepare(`SELECT ${peer} AS iso3, usd FROM partners
    WHERE year=? AND ${home}=? ORDER BY usd DESC,iso3 LIMIT ?`);
  const products = db.prepare(`SELECT code, usd, hhi FROM markets
    WHERE year=? AND iso3=? AND side=? ORDER BY usd DESC,code LIMIT ?`);
  const byProduct = db.prepare(`SELECT ${peer} AS iso3, ${summary} FROM flows
    WHERE year=? AND ${home}=? AND code BETWEEN ? AND ?
    GROUP BY ${peer} ORDER BY usd DESC, iso3`);
  const total = (iso3, year) => totalQuery.get(year, iso3).usd;

  function market(iso3, code, year) {
    const rows = byProduct.all(
      year,
      iso3,
      code.padEnd(6, '0'),
      code.padEnd(6, '9'),
    );
    const usd = rows.length ? rows.reduce((s, r) => s + r.usd, 0) : null;
    const tonnes =
      rows.length && rows.every((row) => row.tonnes != null)
        ? rows.reduce((s, r) => s + r.tonnes, 0)
        : null;
    const hhi = usd ? rows.reduce((s, r) => s + (r.usd / usd) ** 2, 0) : null;
    const estimates = rows.reduce((s, r) => s + r.estimates, 0);
    return { rows, usd, tonnes, hhi, estimates };
  }
  function top(iso3, year, limit, labels) {
    const usd = total(iso3, year);
    return {
      usd,
      partners: partners
        .all(year, iso3, limit)
        .map((row) => ({ ...row, share: share(row.usd, usd) })),
      products: products.all(year, iso3, side, limit).map((row) => ({
        ...row,
        label: labels.get(row.code),
        share: share(row.usd, usd),
      })),
    };
  }
  return { total, market, top };
}

function listPartners(market, limit) {
  return market.rows
    .slice(0, limitTo(limit, 250))
    .map(({ iso3, usd, tonnes, estimates }) => ({
      iso3,
      usd,
      share: share(usd, market.usd),
      tonnes,
      estimated: estimates > 0,
    }));
}

function createReader(db, info) {
  const labels = catalog(db);
  const buying = directions(db, 'M');
  const selling = directions(db, 'X');
  const national = (from, to, year) => ({
    nationalImportsUsd: buying.total(to, year),
    nationalExportsUsd: selling.total(from, year),
  });

  function country(iso3, { year = 2024, limit = 10 } = {}) {
    const imports = buying.top(iso3, year, limitTo(limit, 2000), labels);
    const exports = selling.top(iso3, year, limitTo(limit, 2000), labels);
    if (!imports.usd && !exports.usd) return null;
    return {
      iso3,
      year,
      importsUsd: imports.usd,
      exportsUsd: exports.usd,
      suppliers: imports.partners,
      customers: exports.partners,
      imports: imports.products,
      exports: exports.products,
    };
  }

  function market(iso3, code, year = 2024, limit = 10) {
    if (!labels.has(code)) return null;
    const imports = buying.market(iso3, code, year);
    const exports = selling.market(iso3, code, year);
    if (!imports.usd && !exports.usd) return null;
    return {
      iso3,
      code,
      label: labels.get(code),
      year,
      importsUsd: imports.usd,
      exportsUsd: exports.usd,
      importHHI: imports.hhi,
      exportHHI: exports.hhi,
      importTonnes: imports.tonnes,
      exportTonnes: exports.tonnes,
      importEstimated: imports.estimates > 0,
      exportEstimated: exports.estimates > 0,
      suppliers: listPartners(imports, limit),
      customers: listPartners(exports, limit),
    };
  }

  function flow(from, to, code, year = 2024) {
    if (!labels.has(code)) return null;
    const history = [];
    let result = null;
    for (const period of info.years) {
      const imports = buying.market(to, code, period);
      const row = imports.rows.find((r) => r.iso3 === from);
      if (!row) continue;
      const exports = selling.market(from, code, period);
      const data = dependency(
        from,
        to,
        code,
        labels.get(code),
        period,
        row,
        imports,
        exports,
        national(from, to, period),
      );
      history.push(observation(data));
      if (period === year)
        result = {
          ...data,
          suppliers: listPartners(imports, 10),
          customers: listPartners(exports, 10),
          history,
        };
    }
    return result;
  }

  const pairTotal = db.prepare(
    'SELECT usd FROM partners WHERE year=? AND src=? AND dst=?',
  );
  // A change of direction in the sheet needs just the reverse amount.
  // Avoid calculating all reverse-direction products and their histories.
  const pairValue = (from, to, year = 2024) =>
    pairTotal.get(year, from, to)?.usd ?? null;
  const pairLines = db.prepare(`
    WITH items AS (
      SELECT substr(code,1,4) AS heading, ${summary} FROM flows
      WHERE year=? AND src=? AND dst=? GROUP BY heading
    )
    SELECT items.*, m.usd AS mu, m.tonnes AS mt, m.estimates AS me, m.hhi AS mh,
      x.usd AS xu, x.tonnes AS xt, x.estimates AS xe, x.hhi AS xh
    FROM items
      JOIN markets m ON m.year=? AND m.iso3=? AND m.side='M' AND m.code=heading
      JOIN markets x ON x.year=? AND x.iso3=? AND x.side='X' AND x.code=heading
    ORDER BY items.usd DESC, heading
  `);
  function pair(from, to, { year = 2024, limit = 10 } = {}) {
    if (pairValue(from, to, year) == null) return null;
    const history = [];
    const byProduct = new Map();
    let result;
    for (const period of info.years) {
      const total = pairTotal.get(period, from, to);
      if (!total) continue;
      const totals = national(from, to, period);
      const item = {
        year: period,
        usd: total.usd,
        importShare: share(total.usd, totals.nationalImportsUsd),
        exportShare: share(total.usd, totals.nationalExportsUsd),
      };
      history.push(item);
      const products = [];
      for (const row of pairLines.iterate(
        period,
        from,
        to,
        period,
        to,
        period,
        from,
      )) {
        const code = row.heading;
        const details = dependency(
          from,
          to,
          code,
          labels.get(code),
          period,
          row,
          { usd: row.mu, tonnes: row.mt, estimates: row.me, hhi: row.mh },
          { usd: row.xu, tonnes: row.xt, estimates: row.xe, hhi: row.xh },
          totals,
        );
        if (!byProduct.has(code)) byProduct.set(code, []);
        const annual = byProduct.get(code);
        annual.push(observation(details));
        if (period === year) products.push({ ...details, history: annual });
      }
      if (period === year)
        result = {
          from,
          to,
          ...item,
          ...totals,
          history,
          productCount: products.length,
          products: products.slice(0, limitTo(limit, 2000)),
        };
    }
    return result;
  }

  const catalogRows = Array.from(labels, ([code, label]) => ({
    code,
    label,
  })).sort((a, b) => a.code.localeCompare(b.code));
  function search(q, limit = 10) {
    const term = String(q ?? '')
      .trim()
      .toLowerCase();
    if (!term) return [];
    return catalogRows
      .filter(
        ({ code, label }) =>
          code.startsWith(term) || label.toLowerCase().includes(term),
      )
      .slice(0, limitTo(limit, 100));
  }
  return {
    close: () => db.close(),
    info: () => structuredClone(info),
    market,
    flow,
    pair,
    pairValue,
    country,
    search,
  };
}

export function openTrade(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    if (db.prepare('PRAGMA user_version').get().user_version !== 1)
      throw new Error('Unsupported commercial database schema');
    const info = JSON.parse(db.prepare('SELECT data FROM metadata').get().data);
    // Reuse annual market pages across related pair and product queries.
    // A negative cache_size is a target in KiB, local to this connection.
    db.exec('PRAGMA cache_size=-32768');
    return createReader(db, info);
  } catch (err) {
    db.close();
    throw err;
  }
}
