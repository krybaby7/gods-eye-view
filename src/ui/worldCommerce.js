import { renderTrade } from './worldCommerceView.js';

const ENDPOINT = '/api/news/grid/commerce';
const WHEAT = {
  view: 'flow',
  from: 'RUS',
  to: 'EGY',
  code: '1001',
  year: 2024,
};
export function tradeMode(search) {
  const mode = new URLSearchParams(search).get('commerce');
  return mode === 'demo' || mode === '1' ? mode : null;
}

export async function readTrade(params, signal, request = globalThis.fetch) {
  const reply = await request(ENDPOINT + '?' + new URLSearchParams(params), {
    signal,
    cache: 'no-store',
  });
  if (reply.status === 404) return { missing: true };
  if (reply.status === 503) return { unavailable: true };
  if (!reply.ok) throw new Error('Trade request failed');
  return reply.json();
}

// One explorer per World Board. Keep the selected product across background
// refreshes of the same country. Release overlays when another tab takes over.
export function createCommercePanel({
  document,
  layer,
  openCountry,
  showTradeLink,
  activate,
}) {
  const mode = tradeMode(document.defaultView?.location?.search);
  if (!mode) return null;
  const demo = mode === 'demo';
  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const root = node('div', 'commerce');
  const launch = node('section', 'commerce-launch');
  launch.setAttribute('aria-label', 'Trade explorer');
  document.getElementById('frame-today-body')?.prepend(launch);
  let active = false,
    selected,
    params,
    controller,
    info,
    pending,
    disposed = false;
  let history = [];
  let preferences = {};
  const countryName = (code) =>
    layer.getSnapshot().countries?.[code]?.name ?? code;
  const go = (action, text, cls = 'commerce-action') => {
    const n = node('button', cls, text);
    n.type = 'button';
    n.addEventListener('click', action);
    return n;
  };
  function home(iso3 = selected, year = 2024) {
    return { view: 'country', iso3, year };
  }
  function open(iso3, next) {
    pending = next;
    if (!openCountry(iso3)) {
      pending = null;
      launch.querySelector('[role="status"]').textContent =
        'Country unavailable. Wait for the board or select a different country.';
      return;
    }
    if (active && selected === iso3) {
      pending = null;
      history = [];
      navigate(next, false);
    } else activate();
  }

  function setLauncher() {
    if (disposed) return;
    const snap = layer.getSnapshot();
    const ready = snap.enabled && snap.countries?.EGY;
    for (const button of launch.querySelectorAll('button'))
      button.disabled = !ready;
  }
  const lookup = new AbortController();
  let revision = 0;
  async function checkReports(results, item) {
    const ticket = ++revision;
    const query = { view: 'reports' };
    if (item) query.id = item.id;
    results.replaceChildren(
      node('p', 'commerce-muted', 'Checking saved reports…'),
    );
    try {
      const data = await readTrade(query, lookup.signal);
      if (disposed || ticket !== revision) return;
      results.replaceChildren();
      const note = (message) =>
        results.append(node('p', 'commerce-muted', message));
      if (data.unavailable)
        return note('Install the local trade database to check news.');
      if (data.missing)
        return note('This report is outside the recent local record.');
      if (!item) {
        if (!data.reports.length)
          return note('No recent saved reports with a supported product name.');
        note(
          'Recent product mentions. Select a headline to check for exposure.',
        );
        for (const report of data.reports) {
          results.append(
            go(
              () => checkReports(results, report),
              report.title,
              'commerce-lead',
            ),
          );
          note(
            [report.source, report.publishedAt?.slice(0, 10)]
              .filter(Boolean)
              .join(' · '),
          );
        }
        return;
      }
      results.append(node('strong', '', item.title));
      note(
        'Checks up to eight leading suppliers and customers per country plus named partners, using 2024 trade.',
      );
      if (!data.links.length)
        return note(
          'No supported link found in this check. Other trading partners or events may be missing.',
        );
      for (const { from, to, code, year, reading, label } of data.links) {
        const target = reading.affected ?? to;
        results.append(
          go(
            () => open(target, { view: 'flow', from, to, year, code }),
            countryName(from) + ' → ' + countryName(to) + ' · ' + label,
          ),
        );
        note(reading.explanation);
      }
      setLauncher();
    } catch (error) {
      if (!disposed && ticket === revision && error.name !== 'AbortError')
        results.replaceChildren(
          node(
            'p',
            'commerce-muted',
            'Could not check local reports. Try again.',
          ),
        );
    }
  }
  function drawLauncher() {
    const status = node('p', 'commerce-muted');
    status.setAttribute('role', 'status');
    launch.replaceChildren(
      node(
        'span',
        'commerce-eyebrow',
        demo ? 'Hypothetical event' : 'Trade explorer',
      ),
    );
    if (demo) {
      launch.append(
        go(
          () => open('RUS', { ...WHEAT, demo: 'restriction' }),
          'Russia introduces restrictions on wheat exports',
          'commerce-lead',
        ),
        node('p', 'commerce-muted', 'Practice story · February 2026'),
        go(
          () => open('EGY', { ...WHEAT, demo: 'restriction' }),
          'Why might Egypt be affected?',
        ),
      );
    } else {
      const results = node('div', 'commerce-stack');
      results.setAttribute('aria-live', 'polite');
      launch.append(
        node(
          'p',
          'commerce-muted',
          'Choose a country on the globe and open More › Trade.',
        ),
        go(() => open('EGY', home('EGY')), 'Explore Egypt’s trade'),
        go(() => checkReports(results), 'Check recent trade news'),
        results,
      );
    }
    launch.append(status);
    setLauncher();
  }
  drawLauncher();
  const unwatch = layer.subscribe(setLauncher);
  function hide() {
    if (!active) return;
    active = false;
    controller?.abort();
    showTradeLink?.();
    root.replaceChildren();
    history = [];
  }
  function navigate(next, push = true) {
    if (!active || disposed) return;
    if (push && params) {
      history.push(params);
      if (history.length > 25) history.shift();
    }
    params = next;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const content = node('section', 'commerce-content');
    const waiting = node('p', 'commerce-muted', 'Reading local trade records…');
    waiting.setAttribute('role', 'status');
    content.append(waiting);
    const top = node('div', 'commerce-top');
    if (history.length)
      top.append(
        go(() => navigate(history.pop(), false), '‹ Back', 'commerce-quiet'),
      );
    if (next.view !== 'country' && (!next.demo || info?.available))
      top.append(
        go(
          () => navigate(home(selected, next.year)),
          countryName(selected) + ' trade',
          'commerce-quiet',
        ),
      );
    if (!next.demo) {
      const years = node('select', 'commerce-select');
      years.setAttribute('aria-label', 'Trade year');
      for (const y of [2024, 2023, 2022]) {
        const option = node('option', '', String(y));
        option.selected = y === next.year;
        years.append(option);
      }
      years.addEventListener('change', () =>
        navigate({ ...next, year: Number(years.value), offset: 0 }, false),
      );
      top.append(years);
    } else top.append(node('span', 'commerce-eyebrow', 'Hypothetical · 2026'));
    root.replaceChildren(top, content);
    document.getElementById('world-sheet-body').scrollTop = 0;
    showTradeLink?.();
    const request = async () => {
      info ??= await readTrade(
        { view: 'info', ...(demo && { demo: '1' }) },
        signal,
      );
      if (signal.aborted) return;
      const data = await readTrade({ ...next, ...preferences }, signal);
      if (signal.aborted) return;
      const link =
        (data.flow || data.pair) &&
        data.events?.[0]?.kind !== 'none' &&
        showTradeLink?.(next.from, next.to);
      content.replaceChildren();
      renderTrade({
        node,
        go,
        content,
        params: next,
        data,
        info,
        demo,
        selected,
        countryName,
        open,
        countries: layer.getSnapshot().countries,
        settings: preferences,
        changeSettings(settings) {
          preferences = settings;
          navigate({ ...next, offset: 0 }, false);
        },
        navigate,
        read: (query) => readTrade(query, signal),
        frame: link ? () => showTradeLink(next.from, next.to, true) : null,
        example: (id) => navigate({ ...WHEAT, demo: id }),
      });
    };
    request().catch((error) => {
      if (signal.aborted) return;
      console.warn('[trade]', error);
      content.replaceChildren(
        node('p', 'commerce-muted', 'Could not read local trade evidence.'),
        go(() => navigate(next, false), 'Try again'),
      );
    });
  }
  return {
    tab: {
      id: 'trade',
      label: 'Trade',
      order: 75,
      render: ({ sheetModel }) => {
        if (!active || selected !== sheetModel.iso3) {
          selected = sheetModel.iso3;
          active = true;
          history = [];
          const next = pending ?? home();
          pending = null;
          navigate(next, false);
        }
        return root;
      },
    },
    hide,
    destroy() {
      disposed = true;
      lookup.abort();
      hide();
      unwatch();
      launch.remove();
    },
  };
}
