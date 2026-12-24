/** Experimental value-based screens. They never change the grid's Heavy settings. */
export const STRATEGY_DEFAULTS = Object.freeze({
  minShare: 0.2,
  minMarketUsd: 1_000_000,
  minProductShare: 0.001,
  minNationalShare: 0.01,
  minPartnerShare: 0.05,
  minDomesticUse: 0.1,
  minGrowth: 0.1,
  reasons: Object.freeze([
    'scale',
    'supplier',
    'customer',
    'essential',
    'replacement',
    'emerging',
  ]),
});

const positive = (n) => Number.isFinite(n) && n > 0;
const validShare = (n) => positive(n) && n <= 1;
const percent = (n) =>
  n < 0.0005 ? 'under 0.05%' : (n * 100).toFixed(1) + '%';
const sideOf = (flow, side) => (side === 'buyer' ? flow.to : flow.from);

export function strategySettings(input = {}) {
  const settings = {};
  for (const [key, fallback] of Object.entries(STRATEGY_DEFAULTS)) {
    const value = input?.[key];
    if (key === 'reasons') {
      settings.reasons = Array.isArray(value)
        ? fallback.filter((id) => value.includes(id))
        : fallback;
    } else {
      settings[key] =
        Number.isFinite(value) &&
        value >= 0 &&
        (key === 'minMarketUsd' || value <= 1)
          ? value
          : fallback;
    }
  }
  return settings;
}

function reason(flow, id, side, label, detail, value, threshold) {
  return {
    id,
    side,
    country: sideOf(flow, side),
    label,
    detail,
    value,
    threshold,
  };
}

/** For an all-products pair only. Never promote every product of a large partner. */
export function assessPartner(pair, input) {
  const { minPartnerShare } = strategySettings(input);
  const reasons = [];
  for (const [side, value, direction] of [
    ['buyer', pair?.importShare, 'imports'],
    ['seller', pair?.exportShare, 'exports'],
  ]) {
    if (validShare(value) && value >= minPartnerShare)
      reasons.push(
        reason(
          pair,
          'partner',
          side,
          'Major trading partner',
          `${percent(value)} of all merchandise ${direction} by value.`,
          value,
          minPartnerShare,
        ),
      );
  }
  return { strategic: reasons.length > 0, reasons };
}

// The same product can be material to only one of the trading partners.
function market(flow, side) {
  const buyer = side === 'buyer';
  const total = buyer ? flow.importsUsd : flow.exportsUsd;
  const national = buyer ? flow.nationalImportsUsd : flow.nationalExportsUsd;
  const share = buyer ? flow.importShare : flow.exportShare;
  return {
    total,
    share: validShare(share) && total >= flow.usd ? share : null,
    weight:
      positive(national) && total <= national && positive(total)
        ? total / national
        : null,
    scale:
      positive(national) && flow.usd <= national ? flow.usd / national : null,
    direction: buyer ? 'imports' : 'exports',
    key: buyer ? 'importShare' : 'exportShare',
  };
}

// Require three consecutive years on a comparable basis and two increases.
// Six-digit codes, pair, year and revision are scoped by the trade query.
function rise(flow, key, share) {
  const at = (year) => flow.history?.find((row) => row.year === year)?.[key];
  const start = at(flow.year - 2);
  const middle = at(flow.year - 1);
  return validShare(start) &&
    validShare(middle) &&
    start < middle &&
    middle < share
    ? share - start
    : null;
}

function domesticContext(flow) {
  const d = flow.domestic;
  return d?.iso3 === flow.to && d?.year === flow.year && d?.code === flow.code
    ? d
    : null;
}

function essentialUse(flow, d, settings) {
  // Evidence about a broad commodity group cannot qualify a particular grade.
  if (
    !d ||
    !d.source ||
    flow.code?.length !== 4 ||
    !['food', 'energy'].includes(d.family)
  )
    return null;
  const food = d.family === 'food';
  const use = food ? d.calorieShare : d.energyShare;
  const ssr = d.selfSufficiency;
  if (
    !validShare(use) ||
    use < settings.minDomesticUse ||
    !Number.isFinite(ssr) ||
    ssr < 0 ||
    ssr >= 1
  )
    return null;
  const basis = food ? 'available dietary calories' : 'energy use';
  return reason(
    flow,
    'essential',
    'buyer',
    'Essential use to review',
    `${d.item} accounted for ${percent(use)} of ${basis}. Self-sufficiency was ${percent(ssr)}. Product scopes may differ.`,
    use,
    settings.minDomesticUse,
  );
}

// A documented constraint may matter even for inexpensive inputs. A sole
// observed supplier, an HHI or an empty alternatives list is insufficient.
function barrierEvidence(flow) {
  const b = flow.verifiedReplacementBarrier;
  if (
    !b ||
    !['buyer', 'seller'].includes(b.side) ||
    b.year !== flow.year ||
    b.code !== flow.code ||
    b.from !== flow.from ||
    b.to !== flow.to ||
    typeof b.source !== 'string' ||
    !b.source.trim() ||
    typeof b.detail !== 'string' ||
    !b.detail.trim()
  )
    return null;
  return {
    ...reason(
      flow,
      'replacement',
      b.side,
      'Replacement constraint',
      b.detail,
      null,
      null,
    ),
    source: b.source,
  };
}

/**
 * Select one direction of one buyer/seller/product relationship. A match is
 * evidence for inspection, not proof of vulnerability. All trade shares are
 * by value. Physical quantity gaps cannot silently change a value ranking.
 */
export function assessStrategy(flow, input) {
  const settings = strategySettings(input);
  const reasons = [];
  const unknowns = [];
  const d = flow && domesticContext(flow);
  const evidence = {
    trade: positive(flow?.usd) ? 'reconciled value' : 'unknown',
    quantity: !positive(flow?.tonnes)
      ? 'unknown'
      : flow.estimated
        ? 'modelled'
        : 'source-provided',
    domestic: !d ? 'unknown' : d.estimated ? 'estimated' : 'published',
  };
  const result = () => ({
    strategic: reasons.length > 0,
    reasons,
    unknowns,
    evidence,
    confidence:
      evidence.trade === 'unknown'
        ? 'Missing trade value'
        : evidence.quantity === 'modelled'
          ? 'Value data · estimated weight'
          : evidence.quantity === 'unknown'
            ? 'Value data · weight unknown'
            : 'Value data',
  });
  if (!positive(flow?.usd)) {
    unknowns.push('Positive annual trade value unavailable.');
    return result();
  }
  const barrier = barrierEvidence(flow);
  if (barrier && settings.reasons.includes('replacement'))
    reasons.push(barrier);
  if (!barrier)
    unknowns.push('Feasibility and timing of replacements are unknown.');
  if (!d)
    unknowns.push('No matching domestic balance for this buyer and year.');
  const selected = (id) => settings.reasons.includes(id);
  for (const side of ['buyer', 'seller']) {
    const { total, share, scale, weight, direction, key } = market(flow, side);
    if (scale === null || share === null || weight === null)
      unknowns.push(`Incomplete totals for ${direction}.`);
    if (
      selected('scale') &&
      scale !== null &&
      scale >= settings.minNationalShare
    )
      reasons.push(
        reason(
          flow,
          'scale',
          side,
          'Major trade flow',
          `${percent(scale)} of all merchandise ${direction} by value.`,
          scale,
          settings.minNationalShare,
        ),
      );

    const buyer = side === 'buyer';
    const minWeight = buyer
      ? settings.minProductShare
      : settings.minNationalShare;
    if (
      share === null ||
      weight === null ||
      total < settings.minMarketUsd ||
      weight < minWeight
    )
      continue;
    if (share >= settings.minShare) {
      const id = buyer ? 'supplier' : 'customer';
      if (selected(id))
        reasons.push(
          reason(
            flow,
            id,
            side,
            buyer ? 'Supplier reliance' : 'Customer reliance',
            `${percent(share)} of this product’s ${direction} by value. The product is ${percent(weight)} of national merchandise ${direction}.`,
            share,
            settings.minShare,
          ),
        );
      if (buyer && selected('essential')) {
        const use = essentialUse(flow, d, settings);
        if (use) reasons.push(use);
      }
    }
    if (selected('emerging')) {
      const growth = rise(flow, key, share);
      if (growth !== null && growth + Number.EPSILON >= settings.minGrowth)
        reasons.push(
          reason(
            flow,
            'emerging',
            side,
            'Rising reliance',
            `Share of product ${direction} by value rose in both years from ${flow.year - 2} to ${flow.year}, up ${(growth * 100).toFixed(1)} percentage points.`,
            growth,
            settings.minGrowth,
          ),
        );
    }
  }
  return result();
}
