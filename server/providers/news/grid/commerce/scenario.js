/**
 * Gross value of an interrupted fraction of one year's trade. No volumes,
 * price response, substitution or inventory assumptions are inferred here.
 * A zero residual market gives an undefined replacement ratio, never zero.
 */
export function disruptionScenario(flow, fraction = 0.25) {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) {
    throw new RangeError('Expected a disruption fraction between 0 and 1.');
  }
  const usd = flow?.usd;
  const exposedUsd = Number.isFinite(usd) && usd > 0 ? fraction * usd : null;
  function side(share) {
    if (
      exposedUsd == null ||
      !Number.isFinite(share) ||
      share <= 0 ||
      share > 1
    )
      return { exposure: null, increase: null };
    const exposure = fraction * share;
    return {
      exposure,
      increase: share < 1 ? exposure / (1 - share) : null,
    };
  }
  const buyer = side(flow?.importShare);
  const seller = side(flow?.exportShare);
  return {
    fraction,
    year: flow?.year ?? null,
    exposedUsd,
    importShare: buyer.exposure,
    exportShare: seller.exposure,
    otherSuppliersIncrease: buyer.increase,
    otherCustomersIncrease: seller.increase,
    caveat:
      'One year at unchanged prices and product mix, before any response. Gross exposure does not predict shortages or losses. Past trade does not establish spare capacity.',
  };
}
