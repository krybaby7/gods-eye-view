/**
 * Read-only, one-step evidence between an event and a directed trade flow.
 * This code does not place news, alter the country grid or fetch sources.
 * Demo examples use the same conservative headline path as ordinary reports.
 */
export const demoEvents = Object.freeze(
  [
    ['agreement', 'Egypt and Russia sign a wheat agreement', ['EGY', 'RUS']],
    ['restriction', 'Russia introduces restrictions on wheat exports', ['RUS']],
    ['vehicle', 'Russia changes vehicle regulations', ['RUS']],
    [
      'exemption',
      'Russia exempts Egypt from wheat export restrictions',
      ['RUS', 'EGY'],
    ],
    ['missing', 'Russia restricts wheat exports', ['RUS']],
  ].map(([id, title, countries]) =>
    Object.freeze({
      id,
      title,
      date: '2026-02-01',
      countries: Object.freeze(countries),
      hypothetical: true,
      ...(id === 'missing' && { missingDomestic: true }),
    }),
  ),
);

const DAY = 86_400_000;

// A title must identify a product at this resolution. General headings such
// as "grain" or a reference to wheat flour cannot identify a wheat flow.
const GOODS = new Map([
  ['wheat', '1001'],
  ['wheat and meslin', '1001'],
  ['maize', '1005'],
  ['corn', '1005'],
  ['rice', '1006'],
  ['soybeans', '1201'],
  ['citrus fruit', '0805'],
  ['oranges', '080510'],
  ['potatoes', '0701'],
  ['coal', '2701'],
  ['crude oil', '2709'],
  ['refined petroleum', '2710'],
  ['lng', '271111'],
  ['liquefied natural gas', '271111'],
  ['nitrogen fertilisers', '3102'],
  ['nitrogen fertilizers', '3102'],
  ['phosphate fertilisers', '3103'],
  ['phosphate fertilizers', '3103'],
  ['potash fertilisers', '3104'],
  ['potash fertilizers', '3104'],
  ['mixed fertilisers', '3105'],
  ['mixed fertilizers', '3105'],
  ['palm oil', '1511'],
  ['soybean oil', '1507'],
  ['electronic integrated circuits', '8542'],
  ['integrated circuits', '8542'],
]);

const clean = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const nameFor = (code, name) =>
  name || { RUS: 'Russia', EGY: 'Egypt' }[code] || code;

// This is a lookup hint only. A word match can never establish exposure.
export function eventProducts(event) {
  if (event?.product != null)
    return typeof event.product === 'string' &&
      /^\d{4}(?:\d{2})?$/.test(event.product)
      ? [event.product]
      : [];
  if (typeof event?.title !== 'string' || event.title.length > 600) return [];
  const title = ' ' + clean(event.title).replace(/[^a-z]+/g, ' ') + ' ';
  const products = new Set();
  for (const [name, code] of GOODS)
    if (title.includes(' ' + name + ' ')) products.add(code);
  return [...products];
}

function placedCountries(report) {
  const cells = report.cells ?? report.grid?.cells;
  const codes = new Set();
  if (Array.isArray(cells)) {
    for (const cell of cells) {
      const [code, role, via] = Array.isArray(cell)
        ? cell
        : [cell?.iso3, cell?.role, cell?.via];
      if (role === 'main' && via !== 'outlet' && code) codes.add(code);
    }
  } else if (Array.isArray(report.countries)) {
    for (const code of report.countries) codes.add(code);
  }
  return codes;
}

function dayOf(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value))
    return null;
  const day = value.slice(0, 10);
  const parsed = Date.parse(value);
  if (
    !Number.isFinite(parsed) ||
    new Date(day).toISOString().slice(0, 10) !== day
  )
    return null;
  return new Date(parsed).toISOString().slice(0, 10);
}

// Intentionally small, anchored English grammar. Do not infer an actor from
// mention order alone, or accept an unsupported qualifier after the policy.
function headlineAction(title, actorName, otherName, direction) {
  const plural = direction + 's';
  const bilateral = actorName + ' and ' + otherName + ' ';
  if (title.startsWith(bilateral)) {
    const agreement = title
      .slice(bilateral.length)
      .match(
        /^(?:sign|reach|approve) (?:a |an )?(?:new )?(.+?) (?:supply |trade )?(?:agreement|deal|accord)$/,
      );
    if (agreement)
      return { action: 'agreement', product: GOODS.get(agreement[1]) };
  }
  if (!title.startsWith(actorName + ' ')) return null;
  let action = title.slice(actorName.length + 1);
  const lift = action.match(
    /^lifts (?:its )?(.+?) (export|import) (?:restrictions|ban|limits)$/,
  );
  if (lift?.[2] === direction)
    return { action: 'restriction', product: GOODS.get(lift[1]), lifted: true };
  const removal = action.match(
    /^lifts (?:the )?(?:restrictions|ban) on (.+?) (exports|imports)$/,
  );
  if (removal?.[2] === plural)
    return {
      action: 'restriction',
      product: GOODS.get(removal[1]),
      lifted: true,
    };
  const explicit = 'exempts ' + otherName + ' from ';
  if (action.startsWith(explicit)) {
    const exemption = action
      .slice(explicit.length)
      .match(/^(?:its )?(.+?) (export|import) (?:restrictions|ban|limits)$/);
    if (exemption && exemption[2] === direction)
      return {
        action: 'restriction',
        product: GOODS.get(exemption[1]),
        exempt: true,
      };
  }
  const exception = action.match(
    /,? (?:except(?: for)?|excluding|exempting) (.+)$/,
  );
  if (exception) {
    if (exception[1] !== otherName) return null;
    action = action.slice(0, exception.index);
  }
  const destination = (direction === 'export' ? ' to ' : ' from ') + otherName;
  if (action.endsWith(destination))
    action = action.slice(0, -destination.length);
  const restriction = action.match(
    /^(?:restricts|bans|curbs|suspends|halts|limits|blocks|introduces restrictions on|announces restrictions on|imposes restrictions on|imposes a ban on) (.+?) (exports|imports)$/,
  );
  const noun = action.match(
    /^(?:imposes|introduces|announces) (?:a |an )?(.+?) (export|import) (?:restrictions|ban|limits)$/,
  );
  if (restriction?.[2] === plural || noun?.[2] === direction)
    return {
      action: 'restriction',
      product: GOODS.get((restriction ?? noun)[1]),
      exempt: Boolean(exception),
    };
  return null;
}

function matchedAction(event, flow, title, cells, options) {
  const pair = cells.has(flow.from) && cells.has(flow.to) && cells.size <= 4;
  const seller = nameFor(flow.from, options.fromName);
  const buyer = nameFor(flow.to, options.toName);
  const typed =
    event.action != null || event.actor != null || event.product != null;
  for (const [actor, target, actorName, targetName, direction] of [
    [flow.from, flow.to, seller, buyer, 'export'],
    [flow.to, flow.from, buyer, seller, 'import'],
  ]) {
    if (!cells.has(actor)) continue;
    const action = 'restrict-' + direction + 's';
    const actorNames = [clean(actorName)];
    if (actor === 'USA')
      actorNames.push('us', 'u.s.', 'united states', 'the united states');
    if (actor === 'GBR') actorNames.push('uk', 'u.k.', 'the united kingdom');
    const parsed = actorNames
      .map((name) => headlineAction(title, name, clean(targetName), direction))
      .find(Boolean);
    if (typed) {
      if (event.product !== flow.code || (event.actor && event.actor !== actor))
        continue;
      if (event.action === 'agreement' && pair) return { action: 'agreement' };
      if (event.actor !== actor || event.action !== action) continue;
      if (
        event.targets != null &&
        (!Array.isArray(event.targets) || !event.targets.includes(target))
      )
        continue;
      if (event.exemptions != null && !Array.isArray(event.exemptions))
        continue;
      // Unparsed geographic qualifiers can invalidate even a typed action.
      if (
        !parsed &&
        /\b(?:except|excluding|exempt\w*|carve-out|exports to|imports from|lifts)\b/.test(
          title,
        )
      )
        continue;
      if (
        parsed &&
        (parsed.action !== 'restriction' || parsed.product !== flow.code)
      )
        continue;
    } else {
      if (!parsed || parsed.product !== flow.code) continue;
      if (parsed.action === 'agreement')
        return pair ? { action: 'agreement' } : null;
    }
    return {
      actor,
      target,
      action,
      targetName,
      actorName,
      lifted: parsed?.lifted,
      exempt: parsed?.exempt || Boolean(event.exemptions?.includes(target)),
    };
  }
  return null;
}

/**
 * A report carries title, publishedAt (or date), and main placement cells
 * (or countries as ISO3 codes). Reviewed policy records may additionally set
 * actor, action, product, targets, exemptions, startsOn and endsOn.
 * Supply options.asOf to replay from a particular day against a fixed vintage.
 */
export function assessRelevance(event, flow, options = {}) {
  const headline = typeof event?.title === 'string' ? event.title.trim() : '';
  const date = dayOf(event?.publishedAt ?? event?.date ?? event?.pub);
  const base = { headline, date, hypothetical: event?.hypothetical === true };
  const result = (kind, explanation, extra) => ({
    ...base,
    kind,
    explanation,
    caveats: [],
    ...extra,
  });
  if (!headline || headline.length > 600 || event.filing?.keep === false)
    return result('none', 'No usable headline.');
  if (
    typeof flow?.code !== 'string' ||
    !flow.from ||
    !flow.to ||
    flow.from === flow.to ||
    !/^(?:\d{4}|\d{6})$/.test(flow.code)
  )
    return result('none', 'A directed product flow is required.');
  if (event.retracted || event.cancelled || event.superseded)
    return result('excluded', 'The report has been withdrawn or superseded.');
  // Strip only the exact source suffix. Leave qualifiers in place.
  let title = clean(headline);
  const suffix = title.split(/ [-–—|] /).at(-1);
  if (suffix && suffix !== title && suffix === clean(event.source))
    title = title.slice(0, -suffix.length - 3).trimEnd();
  title = title.replace(/[.]$/, '');
  if (
    /\?|\b(?:not|no|never|may|might|could|would|denies|cancel\w*|considers|proposes|plans|rolls back|unlikely)\b/.test(
      title,
    )
  )
    return result('none', 'A new restriction or agreement is unconfirmed.');
  const match = matchedAction(
    event,
    flow,
    title,
    placedCountries(event),
    options,
  );
  if (!match)
    return result(
      'none',
      'No supported action on this product in this direction.',
    );
  base.product = flow.code;
  base.action = match.action;
  const asOf = dayOf(options.asOf ?? date);
  if (date && asOf && date > asOf)
    return result(
      'excluded',
      'The report had not been published at the selected date.',
    );
  if (match.action === 'agreement')
    return result(
      'direct',
      'The report names both countries and their agreement on this product.',
    );
  base.actor = match.actor;
  const start = dayOf(event.startsOn ?? date);
  const end = event.endsOn == null ? null : dayOf(event.endsOn);
  if (!date || !start || !asOf || (event.endsOn != null && !end))
    return result('excluded', 'The report or policy date is unknown.');
  if (start > asOf || (end && end < asOf))
    return result(
      'excluded',
      'The report or policy falls outside the selected dates.',
    );
  if (
    !end &&
    Date.parse(asOf) - Date.parse(date) > (options.maxReportDays ?? 30) * DAY
  )
    return result('excluded', 'The report needs a current check.');
  if (match.exempt || match.lifted) {
    const explanation = match.exempt
      ? `${match.targetName} is exempt. The existing trade connection remains.`
      : 'The restriction was lifted. The existing trade connection remains.';
    return result('excluded', explanation, { withdrawsExposure: true });
  }
  const age = Number(asOf.slice(0, 4)) - flow.year;
  if (
    !Number.isInteger(flow.year) ||
    flow.year > Number(date.slice(0, 4)) ||
    age > (options.maxAgeYears ?? 2)
  )
    return result(
      'excluded',
      'The trade year does not support this assessment.',
    );

  const sellerAction = match.action === 'restrict-exports';
  const share = sellerAction ? flow.importShare : flow.exportShare;
  if (
    !Number.isFinite(flow.usd) ||
    !(flow.usd > 0) ||
    !Number.isFinite(share) ||
    !(share > 0 && share <= 1)
  )
    return result('none', 'No measured trade exposure in this direction.');
  const percent = share < 0.001 ? 'under 0.1%' : (share * 100).toFixed(1) + '%';
  const measurement = sellerAction
    ? `${match.actorName} supplied ${percent} of ${match.targetName}’s imports of this product`
    : `${match.actorName} bought ${percent} of ${match.targetName}’s exports of this product`;
  const consequence = sellerAction
    ? 'Some buyers may have to find other suppliers.'
    : 'Some sellers may have to find other customers.';
  const caveats = [
    'Check covered grades, existing contracts and any exemptions.',
    'Trading partners and terms may have changed since the baseline.',
  ];
  if (
    sellerAction &&
    (event.missingDomestic ||
      flow.domestic?.iso3 !== flow.to ||
      flow.domestic?.year !== flow.year ||
      flow.domestic?.code !== flow.code)
  )
    caveats.push(
      'Domestic supply evidence is missing. Any shortage is unknown.',
    );
  return result(
    'potential',
    `${measurement} by value in ${flow.year}. ${consequence}`,
    {
      affected: match.target,
      year: flow.year,
      share,
      caveats,
    },
  );
}
