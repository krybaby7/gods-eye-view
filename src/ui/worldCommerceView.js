// The sheet uses textContent throughout, including for third-party reports.
const money = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: 3,
});
const numeric = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const usd = (n) => (Number.isFinite(n) ? money.format(n) : 'Unknown');
const amount = (n) => (Number.isFinite(n) ? numeric.format(n) : 'Unknown');
export function percent(n) {
  if (!Number.isFinite(n)) return 'Unknown';
  if (n > 0 && n < 0.0005) return '<0.05%';
  if (n < 1 && n > 0.9995) return '>99.95%';
  return (100 * n).toFixed(1) + '%';
}
const kinds = {
  direct: 'Direct report',
  potential: 'Potential exposure',
  excluded: 'Does not apply',
  none: 'No supported connection',
};
const reasonNames = {
  scale: 'National scale',
  supplier: 'Supplier reliance',
  customer: 'Customer reliance',
  essential: 'Essential use',
  replacement: 'Replacement constraint (needs independent evidence)',
  emerging: 'Rising reliance',
};

export function renderTrade(context) {
  const {
    node,
    go,
    content,
    params: p,
    data,
    info,
    demo,
    selected,
    countryName: name,
    open,
    countries,
    settings,
    changeSettings,
    navigate,
    read,
    frame,
    example,
  } = context;
  const { year, from, to, code } = p;
  const append = (...items) => content.append(...items);
  const text = (s) => node('p', 'commerce-muted', s);
  const heading = (s) => node('h3', 'commerce-heading', s);
  const eyebrow = (s) => node('span', 'commerce-eyebrow', s);
  const block = (cls, ...children) => {
    const box = node('div', cls);
    box.append(...children);
    return box;
  };
  function source(label, url) {
    try {
      const parsed = new URL(url);
      if (
        !['http:', 'https:'].includes(parsed.protocol) ||
        parsed.username ||
        parsed.password
      )
        return text(label);
      const a = node('a', 'commerce-source', label);
      a.href = parsed.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    } catch {
      return text(label);
    }
  }
  function fold(title, ...items) {
    const details = node('details', 'commerce-fold');
    details.append(node('summary', '', title), ...items);
    return details;
  }
  function fact(label, value) {
    return block('commerce-stat', node('strong', '', value), text(label));
  }
  function stats(a, b) {
    return block('commerce-stats', a, b);
  }
  function optionList(label, options, value, change) {
    const select = node('select', 'commerce-select');
    select.setAttribute('aria-label', label);
    for (const [id, title] of options) {
      const option = node('option', '', title);
      option.value = id;
      option.selected = String(value) === String(id);
      select.append(option);
    }
    select.addEventListener('change', () => change(select.value));
    return select;
  }
  const action = (s, cb) => go(cb, s);
  const pair = (a, b) => navigate({ view: 'pair', from: a, to: b, year });
  const market = (item) =>
    navigate({ view: 'market', iso3: selected, year, code: item });
  const flow = (a, b, item) =>
    navigate({ view: 'flow', from: a, to: b, code: item, year });
  const country = (iso3) => open(iso3, { view: 'country', iso3, year });
  function line(label, value, caption, act) {
    const button = act
      ? go(act, '', 'commerce-row')
      : node('div', 'commerce-row');
    button.append(node('span', '', label), node('b', '', value));
    if (caption) button.append(text(caption));
    return button;
  }
  function ranked(title, rows, makeRow, show = 5) {
    if (!rows.length) return;
    append(heading(title), ...rows.slice(0, show).map(makeRow));
    if (rows.length > show)
      append(
        fold(
          'Show ' + (rows.length - show) + ' more',
          ...rows.slice(show).map(makeRow),
        ),
      );
  }
  function partner(row, buying) {
    const id = row.iso3;
    const a = buying ? id : selected,
      b = buying ? selected : id;
    const canOpen = countries[id] && id !== selected;
    return line(
      name(id),
      percent(row.share),
      usd(row.usd) + (canOpen ? '' : ' · Outside board coverage'),
      canOpen ? () => (code ? flow(a, b, code) : pair(a, b)) : null,
    );
  }
  function choosePartner() {
    const partners = Object.entries(countries)
      .filter(([id]) => id !== selected && info.trade?.countries?.includes(id))
      .map(([id, row]) => [id, row.name || id])
      .sort((a, b) => a[1].localeCompare(b[1]));
    return optionList(
      'Choose a trading partner',
      [['', 'Compare a trading partner…'], ...partners],
      '',
      (id) => {
        if (id) pair(id, selected);
      },
    );
  }
  function productSearch() {
    const form = node('form', 'commerce-search');
    const input = node('input', 'commerce-select');
    input.type = 'search';
    input.placeholder = 'Product or HS code';
    input.maxLength = 80;
    input.setAttribute('aria-label', 'Product name or HS code');
    input.required = true;
    const submit = node('button', 'commerce-action', 'Find');
    const results = node('div');
    results.setAttribute('aria-live', 'polite');
    let n = 0;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const q = input.value.trim();
      if (!q) return;
      const ticket = ++n;
      results.replaceChildren(text('Looking up products…'));
      try {
        const { products } = await read({ view: 'search', q });
        if (ticket !== n) return;
        results.replaceChildren(
          ...products.map((item) =>
            line(item.label, item.code, '', () => market(item.code)),
          ),
        );
        if (!products.length)
          results.append(text('No match. Try a customs code such as 1001.'));
        if (products.length === 20)
          results.append(
            text(
              'First 20 matches. Enter a longer term to narrow the results.',
            ),
          );
      } catch (error) {
        if (ticket === n && error.name !== 'AbortError')
          results.replaceChildren(text('Search unavailable.'));
      }
    });
    form.append(input, submit);
    return block('commerce-stack', form, results);
  }
  function reading(report) {
    const title = report.hypothetical
      ? heading(report.headline)
      : source(report.headline, report.url);
    const box = block(
      'commerce-event',
      eyebrow(kinds[report.kind]),
      title,
      node('p', '', report.explanation),
    );
    box.dataset.commerceRelevance = report.kind;
    if (report.date)
      box.append(
        text([report.source, report.date].filter(Boolean).join(' · ')),
      );
    if (report.caveats?.length)
      box.append(fold('What could change this?', ...report.caveats.map(text)));
    return box;
  }
  function domestic(d, buyer) {
    if (!d) {
      append(
        text('No matching domestic evidence. The local impact is unknown.'),
      );
      return;
    }
    const food = d.family === 'food';
    const details = [
      text(d.citation || d.source),
      text(
        'Production ' +
          amount(d.production) +
          (food
            ? ' · imports ' +
              amount(d.imports) +
              ' · exports ' +
              amount(d.exports)
            : ' · consumption ' +
              amount(d.consumption) +
              ' · total energy use ' +
              amount(d.totalEnergy)) +
          ' (' +
          d.unit +
          ')',
      ),
      text(
        food
          ? 'Self-sufficiency = production / (production + imports − exports).'
          : 'Self-sufficiency = production / consumption.',
      ),
      ...d.limits.map(text),
      text(
        'Input flags · ' +
          Object.entries(d.flags ?? {})
            .map(([k, v]) => k + ' ' + v)
            .join(' · '),
      ),
      source(d.source + ' · ' + d.sourceVersion, d.sourceUrl),
      source(d.licence, d.termsUrl),
    ];
    if (food)
      details.splice(
        1,
        0,
        text(
          amount(d.kcal) +
            ' of ' +
            amount(d.totalKcal) +
            ' available kcal per person per day.',
        ),
      );
    append(
      heading(d.item + ' in ' + name(buyer)),
      stats(
        fact(
          food ? 'of available calories' : 'of energy use',
          percent(food ? d.calorieShare : d.energyShare),
        ),
        fact('Self-sufficiency', percent(d.selfSufficiency)),
      ),
      text(
        [
          d.year,
          d.estimated ? 'Estimated family context' : 'Family context',
          'Different scope from customs data',
        ].join(' · '),
      ),
      fold('Domestic evidence and limits', ...details),
    );
  }
  function concentration(row) {
    append(
      fold(
        'How concentrated is trade?',
        text(
          'Supplier HHI ' +
            amount(row.importHHI) +
            ' · Customer HHI ' +
            amount(row.exportHHI),
        ),
        text(
          'Sum of squared partner shares by value. Closer to 1 means fewer partners dominate. This does not measure spare capacity.',
        ),
      ),
    );
  }
  function history(rows) {
    const series = rows.map((r) =>
      line(
        String(r.year),
        usd(r.usd),
        percent(r.importShare) +
          ' of buyer imports · ' +
          percent(r.exportShare) +
          ' of seller exports',
      ),
    );
    append(
      fold(
        'Annual comparison by value',
        ...series,
        text('One HS revision. Missing observations stay blank.'),
      ),
    );
  }
  function showCountry() {
    if (demo && ['RUS', 'EGY'].includes(selected))
      append(
        action('Explore the hypothetical wheat restriction', () =>
          example('restriction'),
        ),
      );
    if (data.unavailable) {
      append(
        text(
          'Worldwide trade records are not installed. See the commercial engine setup guide.',
        ),
      );
      return;
    }
    if (data.missing) {
      append(text('No reported merchandise trade for this country and year.'));
      return;
    }
    append(
      eyebrow('Merchandise · ' + year),
      stats(
        fact('Imports', usd(data.importsUsd)),
        fact('Exports', usd(data.exportsUsd)),
      ),
      choosePartner(),
      productSearch(),
    );
    if (data.events.length) {
      append(heading('Recent reports linked to trade'));
      for (const item of data.events)
        append(
          reading(item.reading),
          action('Inspect ' + item.label, () =>
            flow(item.from, item.to, item.code),
          ),
        );
    }
    ranked('Top suppliers', data.suppliers, (row) => partner(row, true));
    ranked('Top customers', data.customers, (row) => partner(row, false));
    const productRow = (row) =>
      line(row.label, percent(row.share), row.code + ' · ' + usd(row.usd), () =>
        market(row.code),
      );
    ranked('Leading imports', data.imports, productRow);
    ranked('Leading exports', data.exports, productRow);
    append(
      text(
        'Each ranking shows up to 20 entries. Percentages use the complete national total.',
      ),
    );
    append(
      text(
        'Trade news checks up to 500 recent local reports for supported supplier and customer links. An empty list cannot rule out disruptions.',
      ),
    );
  }
  function showMarket() {
    append(
      eyebrow('HS ' + code + ' · ' + year),
      heading(data.label),
      stats(
        fact('Imports', usd(data.importsUsd)),
        fact('Exports', usd(data.exportsUsd)),
      ),
    );
    domestic(data.domestic, selected);
    ranked('Suppliers by import value', data.suppliers, (row) =>
      partner(row, true),
    );
    ranked('Customers by export value', data.customers, (row) =>
      partner(row, false),
    );
    concentration(data);
  }
  function filters() {
    const current = data.settings;
    const parts = [
      text(
        'Experimental rules by value. Changes apply to this tab until reload. Heavy ties retain their original rules.',
      ),
    ];
    for (const [key, label] of [
      ['minShare', 'Partner share (%)'],
      ['minNationalShare', 'National scale and seller product weight (%)'],
      ['minMarketUsd', 'Product market (USD)'],
      ['minProductShare', 'Buyer product weight (%)'],
      ['minGrowth', 'Growth (percentage points)'],
      ['minDomesticUse', 'Domestic use (%)'],
      ['minPartnerShare', 'Major partner (%)'],
    ]) {
      const field = node('label', 'commerce-field', label);
      const control = node('input', 'commerce-select');
      const dollars = key === 'minMarketUsd';
      control.type = 'number';
      control.min = '0';
      control.step = 'any';
      if (!dollars) control.max = '100';
      control.value = String(current[key] * (dollars ? 1 : 100));
      control.name = key;
      control.required = true;
      field.append(control);
      parts.push(field);
    }
    const form = node('form', 'commerce-stack');
    form.append(...parts);
    for (const [id, title] of Object.entries(reasonNames)) {
      const field = node('label', 'commerce-check', title);
      const check = node('input');
      check.type = 'checkbox';
      check.name = 'reasons';
      check.value = id;
      check.checked = current.reasons.includes(id);
      field.prepend(check);
      form.append(field);
    }
    form.append(
      node('button', 'commerce-action', 'Apply settings'),
      action('Restore defaults', () => changeSettings({})),
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const values = new FormData(form);
      const picked = { reasons: values.getAll('reasons').join(',') };
      for (const [key, value] of values)
        if (key !== 'reasons')
          picked[key] = Number(value) / (key === 'minMarketUsd' ? 1 : 100);
      changeSettings(picked);
    });
    return fold('Adjust strategic criteria', form);
  }
  function showPair() {
    const row = data.pair;
    append(
      heading(name(from) + ' → ' + name(to)),
      stats(
        fact('This direction', usd(row?.usd)),
        fact('Reverse', usd(data.reverse)),
      ),
      action('Reverse direction', () => pair(to, from)),
    );
    if (!row) {
      append(text('No recorded flow in this direction for ' + year + '.'));
      return;
    }
    append(
      text(
        percent(row.importShare) +
          ' of ' +
          name(to) +
          '’s merchandise imports · ' +
          percent(row.exportShare) +
          ' of ' +
          name(from) +
          '’s merchandise exports.',
      ),
    );
    for (const r of row.partner.reasons)
      append(text(r.label + ' · ' + name(r.country) + ' · ' + r.detail));
    history(row.history);
    const strategic = p.filter === 'strategic';
    append(
      optionList(
        'Which product groups',
        [
          ['all', 'All HS groups (' + row.count + ')'],
          ['strategic', 'Strategic candidates (' + row.strategic + ')'],
        ],
        strategic ? 'strategic' : 'all',
        (filter) => navigate({ ...p, offset: 0, filter }, false),
      ),
      filters(),
    );
    if (!row.matched)
      append(text('No product meets these experimental criteria.'));
    for (const item of row.products) {
      const tags = [...new Set(item.reasons.map((r) => r.label))];
      append(
        line(
          item.label,
          usd(item.usd),
          [
            item.code,
            percent(item.importShare) + ' of imports',
            percent(item.exportShare) + ' of exports',
            ...tags,
          ].join(' · '),
          () => flow(from, to, item.code),
        ),
      );
    }
    const page = (offset) => navigate({ ...p, offset }, false);
    if (row.offset > 0)
      append(
        action('Previous products', () => page(Math.max(0, row.offset - 25))),
      );
    if (row.offset + row.products.length < row.matched)
      append(action('More products', () => page(row.offset + 25)));
  }
  function showFlow() {
    const { flow: row, assessment, scenario, events } = data;
    if (p.demo) {
      append(
        optionList(
          'Example event',
          info.examples.map((item) => [
            item.id,
            {
              restriction: 'Export restriction',
              vehicle: 'Unrelated vehicle rule',
              exemption: 'Egypt is exempt',
              agreement: 'Wheat agreement',
              missing: 'Missing domestic evidence',
            }[item.id],
          ]),
          p.demo,
          example,
        ),
      );
    }
    for (const report of events) append(reading(report));
    if (p.demo && ['direct', 'potential'].includes(events[0]?.kind)) {
      const next = selected === from ? to : from;
      append(action('Follow the link to ' + name(next), () => open(next, p)));
    }
    append(
      eyebrow('Trade record · ' + year + ' · HS ' + code),
      heading(row.label + ' · ' + name(from) + ' → ' + name(to)),
      stats(
        fact(
          'of ' + name(to) + '’s imports of this good',
          percent(row.importShare),
        ),
        fact(
          'of ' + name(from) + '’s exports of this good',
          percent(row.exportShare),
        ),
      ),
      text(
        usd(row.usd) +
          ' by value. Shares cover this product’s trade, not domestic consumption.',
      ),
    );
    if (frame) append(action('Show both countries on the globe', frame));
    domestic(row.domestic, to);
    if (!p.demo && !events.length)
      append(
        text(
          'No supported connection found in the recent local reports checked.',
        ),
      );
    const reasons = assessment.reasons.map((r) =>
      line(r.label, r.country, r.detail),
    );
    append(
      fold(
        'Strategic signals · ' + reasons.length,
        ...reasons,
        text('Experimental value criteria. ' + assessment.confidence + '.'),
        ...assessment.unknowns.map(text),
        filters(),
      ),
    );
    history(row.history);
    const others = (list, id) =>
      list
        .filter((x) => x.iso3 !== id)
        .slice(0, 5)
        .map((r) =>
          line(
            name(r.iso3),
            percent(r.share),
            usd(r.usd),
            info.available && countries[r.iso3]
              ? () => {
                  const next = {
                    view: 'flow',
                    year,
                    code,
                    from: id === from ? r.iso3 : from,
                    to: id === to ? r.iso3 : to,
                  };
                  if (selected === id) open(r.iso3, next);
                  else navigate(next);
                }
              : null,
          ),
        );
    append(
      fold(
        'Other suppliers and customers',
        text(
          'Historical partners by value. Their ability to replace trade is unknown.',
        ),
        heading('Other suppliers to ' + name(to)),
        ...others(row.suppliers, from),
        heading('Other customers of ' + name(from)),
        ...others(row.customers, to),
      ),
    );
    concentration(row);
    const scenarioBox = fold(
      'What if trade were interrupted?',
      text('Hypothetical share interrupted'),
      optionList(
        'Interruption',
        [0.1, 0.25, 0.5, 0.75, 1].map((n) => [n, percent(n)]),
        scenario.fraction,
        (fraction) => navigate({ ...p, fraction, showScenario: 1 }, false),
      ),
      heading(usd(scenario.exposedUsd) + ' of gross annual trade exposed'),
      text(
        percent(scenario.importShare) +
          ' of buyer imports and ' +
          percent(scenario.exportShare) +
          ' of seller exports for this good.',
      ),
      text(
        scenario.otherSuppliersIncrease == null
          ? 'No other recorded suppliers provide a base for comparison.'
          : 'To fill the gap, other suppliers would need to raise sales to this buyer by ' +
              percent(scenario.otherSuppliersIncrease) +
              '.',
      ),
      text(
        scenario.otherCustomersIncrease == null
          ? 'No other recorded customers provide a base for comparison.'
          : 'To absorb those exports, other customers would need to raise purchases from this seller by ' +
              percent(scenario.otherCustomersIncrease) +
              '.',
      ),
      text(scenario.caveat),
    );
    scenarioBox.open = Boolean(p.showScenario);
    append(scenarioBox);
    if (p.showScenario) {
      scenarioBox.querySelector('select').focus({ preventScroll: true });
      scenarioBox.scrollIntoView({ block: 'nearest' });
    }
    const estimatedTotals = row.importEstimated || row.exportEstimated;
    append(
      fold(
        'Trade evidence and calculations',
        text(
          'Buyer share = ' +
            usd(row.usd) +
            ' / ' +
            usd(row.importsUsd) +
            ' of product imports.',
        ),
        text(
          'Seller share = ' +
            usd(row.usd) +
            ' / ' +
            usd(row.exportsUsd) +
            ' of product exports.',
        ),
        text(
          'Weight · ' +
            amount(row.tonnes) +
            ' tonnes. ' +
            (row.estimated
              ? 'Bilateral weight includes estimates.'
              : 'Missing weights are left unknown.'),
        ),
        text(
          'Source quantities for ' +
            row.suppliedLines +
            ' of ' +
            row.lines +
            ' bilateral lines · ' +
            amount(row.knownTonnes) +
            ' tonnes.',
        ),
        text(
          'By weight · ' +
            percent(row.importTonneShare) +
            ' of imports · ' +
            percent(row.exportTonneShare) +
            ' of exports.' +
            (estimatedTotals
              ? ' One or both national totals include estimated weights.'
              : ''),
        ),
        text(
          'Trade includes re-exports. Physical weights are meaningful only for comparable goods.',
        ),
        text(
          'HHI, historical shares and strategic signals use current US dollars.',
        ),
        source(
          'CEPII BACI · ' +
            data.baseline.release +
            ' · updated ' +
            data.baseline.updated,
          data.baseline.url,
        ),
        text('Derived figures · Etalab Open Licence 2.0'),
      ),
    );
    if (info.available)
      append(action('Compare all goods for this pair', () => pair(from, to)));
  }
  if (p.view === 'country') showCountry();
  else if (data.unavailable || data.missing) {
    append(
      text(
        data.missing
          ? 'No record in this year. Missing data does not mean zero trade.'
          : 'Trade data is unavailable.',
      ),
    );
  } else if (p.view === 'market') showMarket();
  else if (p.view === 'pair') showPair();
  else showFlow();
  if (frame && p.view === 'pair')
    append(action('Show both countries on the globe', frame));
  if (frame)
    append(
      text('The line connects trading partners. It does not trace shipments.'),
    );
  if (
    [
      selected,
      from,
      to,
      ...(data.flow?.suppliers ?? data.suppliers ?? []).map((r) => r.iso3),
      ...(data.flow?.customers ?? data.customers ?? []).map((r) => r.iso3),
    ].includes('TWN')
  )
    append(
      text(
        'Trade for Taiwan uses BACI area 490 (Other Asia, unspecified) as a proxy. Its scope can differ from domestic statistics.',
      ),
    );
  if (p.demo)
    append(
      text(
        'Retrospective example. Some evidence was released after the fictional event.',
      ),
    );
  if (info.trade && p.view !== 'flow')
    append(
      source(
        'CEPII BACI · ' +
          info.trade.release +
          ' · updated ' +
          info.trade.updated,
        info.trade.url,
      ),
    );
}
