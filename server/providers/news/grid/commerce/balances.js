import { readFileSync } from 'node:fs';

const SOURCES = {
  food: {
    source: 'FAOSTAT Food Balances',
    sourceUrl: 'https://www.fao.org/faostat/en/#data/FBS',
    licence: 'CC BY 4.0, subject to FAO database terms',
    termsUrl: 'https://www.fao.org/contact-us/terms/db-terms-of-use/en/',
    unit: 'thousand tonnes',
  },
  energy: {
    source: 'U.S. Energy Information Administration, International',
    sourceUrl: 'https://www.eia.gov/opendata/browser/international',
    licence: 'EIA public domain series',
    termsUrl: 'https://www.eia.gov/about/copyrights_reuse.php',
    unit: 'quadrillion Btu',
  },
};

function sourceDetails(family, release) {
  const { accessed, version, sha256 } = release;
  const source = SOURCES[family];
  const accessText = accessed
    ? new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(accessed))
    : null;
  return {
    ...source,
    sourceVersion: version,
    sha256,
    citation:
      family === 'food'
        ? 'FAO. ' +
          version.slice(0, 4) +
          '. FAOSTAT: Food Balances (2010–). ' +
          (accessText ? '[Accessed on ' + accessText + ']. ' : '') +
          source.sourceUrl +
          ' Licence: CC-BY-4.0. Calculations by Global Eye View.'
        : 'U.S. Energy Information Administration. International energy statistics, ' +
          version +
          '. ' +
          source.sourceUrl +
          ' Calculations by Global Eye View.',
  };
}

// Leave gaps intact. A physically inconsistent share is unknown. Production
// relative to domestic supply can legitimately exceed 100% for exporters.
function ratio(part, total, bounded = false) {
  return Number.isFinite(part) &&
    part >= 0 &&
    Number.isFinite(total) &&
    total > 0 &&
    (!bounded || part <= total)
    ? part / total
    : null;
}

function format(iso3, year, code, group, row, source) {
  const { family, item, id, heading } = group;
  const food = family === 'food';
  const {
    production = null,
    imports = null,
    exports = null,
    consumption = null,
    kcal = null,
    total = null,
    flags = {},
  } = row;
  const complete = [production, imports, exports].every(
    (q) => Number.isFinite(q) && q >= 0,
  );
  const base = food
    ? complete
      ? production + imports - exports
      : null
    : consumption;
  const selfSufficiency = ratio(production, base);
  const estimated = Object.values(flags).some((f) => f === 'E' || f === 'I');
  const limits = food
    ? [
        'Food balances and customs codes can cover different products. Available calories describe the food supply. Actual intake may differ.',
        'Self-sufficiency uses production plus imports minus exports before stock changes.',
      ]
    : [
        'The national fuel group can be broader than the traded product. Its production and consumption include all delivery routes.',
        'Self-sufficiency is national fuel production divided by fuel consumption.',
      ];
  if (estimated) limits.push('FAO marked inputs as estimated or imputed.');
  if (selfSufficiency == null)
    limits.push(
      'The available figures do not establish a self-sufficiency ratio.',
    );
  return {
    iso3,
    year,
    code,
    heading,
    family,
    item,
    itemCode: id,
    scope: 'family-context',
    ...source,
    production,
    imports,
    exports,
    domesticSupply: row.domesticSupply ?? null,
    stockVariation: row.stockVariation ?? null,
    kcal,
    totalKcal: food ? total : null,
    consumption,
    totalEnergy: food ? null : total,
    calorieShare: food ? ratio(kcal, total, true) : null,
    energyShare: food ? null : ratio(consumption, total, true),
    selfSufficiency,
    estimated,
    flags: { ...flags },
    updated: row.updated ? { ...row.updated } : null,
    limits,
  };
}

function unavailable(reason) {
  return {
    info: () => ({ available: false, reason, sources: {}, coverage: {} }),
    get: () => null,
  };
}

/** Open one optional, locally generated file. No network or cross-year fallback. */
export function openBalances(path) {
  if (!path) return unavailable('No domestic balances configured.');
  try {
    const { version, sources, groups, coverage, data } = JSON.parse(
      readFileSync(path, 'utf8'),
    );
    if (version !== 1 || !data || !groups || !coverage || !sources)
      return unavailable('Incompatible domestic balances file.');
    const details = {};
    const lookup = new Map();
    for (const [id, group] of Object.entries(groups)) {
      const family = group.family;
      if (
        !Object.hasOwn(SOURCES, family) ||
        !sources[family]?.version ||
        !Array.isArray(group.codes) ||
        !group.item
      )
        return unavailable('Incomplete domestic source metadata.');
      details[family] ??= sourceDetails(family, sources[family]);
      for (const heading of group.codes) {
        if (lookup.has(heading))
          return unavailable('Ambiguous balance mapping.');
        lookup.set(heading, { ...group, id, heading });
      }
    }
    return {
      info: () => ({ available: true, sources: details, coverage }),
      get(iso3, code, year = 2024) {
        if (
          !/^[A-Z]{3}$/.test(iso3) ||
          typeof code !== 'string' ||
          !/^\d{4}(\d\d)?$/.test(code) ||
          !Number.isInteger(year)
        )
          return null;
        const group = lookup.get(code) ?? lookup.get(code.slice(0, 4));
        if (!group) return null;
        const row = data[iso3 + '/' + group.id + '/' + year];
        return row
          ? format(iso3, year, code, group, row, details[group.family])
          : null;
      },
    };
  } catch (error) {
    return unavailable(
      error.code === 'ENOENT'
        ? 'Domestic balances file unavailable.'
        : 'Could not read domestic balances.',
    );
  }
}

// Explicit opt-in example only. Never substitute it for an absent data file.
// FAO. 2026. FAOSTAT: Food Balances (2010–). [Accessed on 24 December 2026].
// https://www.fao.org/faostat/en/#data/FBS Licence: CC-BY-4.0.
// Source values marked I (imputed) or E (estimated). Ratios calculated above.
export function egyptWheatExample() {
  return format(
    'EGY',
    2024,
    '1001',
    { id: '2511', heading: '1001', family: 'food', item: 'Wheat and products' },
    {
      production: 9437,
      imports: 13430,
      exports: 1749,
      stockVariation: 2547,
      domesticSupply: 18571,
      kcal: 1054.57,
      total: 3193.72,
      flags: {
        production: 'I',
        imports: 'I',
        exports: 'I',
        stockVariation: 'I',
        domesticSupply: 'E',
        kcal: 'E',
        total: 'E',
      },
    },
    sourceDetails('food', {
      version: '2026-12-15',
      accessed: '2026-12-24',
      sha256:
        '6ffba564f0959fceb6218bb5b173cb010a6f84c8313a25270510fb64b480b16b',
    }),
  );
}
