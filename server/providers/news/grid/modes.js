/**
 * The two modes. The engine always holds every tie. "Heavy ties only" is a
 * filter applied when the grid is read, so the two can be compared at no
 * cost and what counts as heavy can be changed on the request.
 */

export const GRID_MODES = Object.freeze(['everything', 'heavy']);

/** The starting settings for "heavy". Each can be changed on a request. */
export const HEAVY_DEFAULTS = Object.freeze({
  /** Chosen ties that count as heavy, by kind. */
  kinds: Object.freeze([
    'armed_conflict',
    'alliance',
    'defence_pact',
    'sanctions',
    'rivalry',
    'territorial_dispute',
    'diplomatic_rupture',
  ]),
  /** A supply tie is heavy from this share of the buyer's imports of a good. */
  minShare: 0.2,
  /** ... when the buyer imports at least this much of the good in a year. */
  minItemTotal: 10_000,
});

/**
 * Read the settings for "heavy" from a request's query.
 * @param {{share?: ?string, floor?: ?string, kinds?: ?string}} [query]
 */
export function heavySettings(query = {}) {
  const share = Number(query.share);
  const floor = Number(query.floor);
  const kinds = String(query.kinds || '')
    .split(',')
    .map((kind) => kind.trim())
    .filter(Boolean);
  return {
    kinds: kinds.length ? kinds : [...HEAVY_DEFAULTS.kinds],
    minShare:
      query.share != null && query.share !== '' && share >= 0 && share <= 1
        ? share
        : HEAVY_DEFAULTS.minShare,
    minItemTotal:
      query.floor != null && query.floor !== '' && floor >= 0
        ? floor
        : HEAVY_DEFAULTS.minItemTotal,
  };
}

/** Whether one tie is heavy under the settings. */
export function isHeavy(tie, settings = HEAVY_DEFAULTS) {
  if (!tie || tie.ended) return false;
  if (tie.family === 'dependence')
    return (
      Number(tie.measure?.share) >= settings.minShare &&
      Number(tie.measure?.itemTotal) >= settings.minItemTotal
    );
  return settings.kinds.includes(tie.kind);
}

/** The ties a mode shows. An unknown mode is read as "everything". */
export function tiesInMode(ties, mode, settings = HEAVY_DEFAULTS) {
  return mode === 'heavy' ? ties.filter((tie) => isHeavy(tie, settings)) : ties;
}

/**
 * The two modes side by side, in numbers: how many ties each shows, of
 * which kinds, on how many countries and pairs.
 * @param {Array<object>} ties Current ties.
 */
export function compareModes(ties, settings = HEAVY_DEFAULTS) {
  const describe = (list) => {
    const byKind = {};
    const cells = new Set();
    const pairs = new Set();
    for (const tie of list) {
      byKind[tie.kind] = (byKind[tie.kind] || 0) + 1;
      for (const code of tie.members) cells.add(code);
      if (!tie.group && tie.members.length === 2)
        pairs.add(tie.members.join('|'));
    }
    return {
      ties: list.length,
      byKind,
      countries: cells.size,
      pairs: pairs.size,
    };
  };
  const perCell = (list) => {
    const counts = new Map();
    for (const tie of list)
      for (const code of tie.members)
        counts.set(code, (counts.get(code) || 0) + 1);
    const values = [...counts.values()].sort((a, b) => a - b);
    return values.length
      ? {
          median: values[Math.floor(values.length / 2)],
          most: values[values.length - 1],
        }
      : { median: 0, most: 0 };
  };
  const heavy = tiesInMode(ties, 'heavy', settings);
  return {
    settings,
    everything: { ...describe(ties), tiesPerCountry: perCell(ties) },
    heavy: { ...describe(heavy), tiesPerCountry: perCell(heavy) },
  };
}
