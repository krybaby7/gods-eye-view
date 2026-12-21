/**
 * The country sheet's News tab: what the country grid holds on the selected
 * country. It asks the app's own server and nothing else, so it costs no key
 * and no Claude run. It lists the headlines about the country, the countries
 * it is in the news with, and its ties with the news on each. A switch shows
 * every tie on file or the heavy ones only.
 */

const ENDPOINT = '/api/news/grid/cell';
const MAX_AGE_MS = 60_000;
const SHOWN_HEADLINES = 8;
const SHOWN_PARTNERS = 12;
const SHOWN_TIES = 30;
const MODES = [
  ['everything', 'Everything'],
  ['heavy', 'Heavy ties only'],
];

// The sheet builds the tab again on every change of the board, so the choice
// of mode and the last answers live here, not on the nodes.
let mode = 'everything';
const answers = new Map();

/** Forget the chosen mode and every held answer. For tests. */
export function resetNewsTab() {
  mode = 'everything';
  answers.clear();
}

function ask(iso3, { fetchImpl, now = Date.now }) {
  const key = `${iso3}|${mode}`;
  const held = answers.get(key);
  if (held && now() - held.at < MAX_AGE_MS) return held;
  const entry = { at: now(), value: null, promise: null };
  const request = fetchImpl ?? ((...args) => globalThis.fetch(...args));
  entry.promise = (async () => {
    const response = await request(
      `${ENDPOINT}?iso3=${encodeURIComponent(iso3)}&mode=${mode}`,
      { cache: 'no-store', headers: { Accept: 'application/json' } },
    );
    if (response.status === 503 || response.status === 404)
      return (entry.value = { unavailable: true });
    if (!response.ok) throw new Error(`Grid HTTP ${response.status}`);
    return (entry.value = await response.json());
  })();
  entry.promise.catch(() => {
    if (answers.get(key) === entry) answers.delete(key);
  });
  answers.set(key, entry);
  return entry;
}

const counted = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function dayOf(iso) {
  const time = Date.parse(iso || '');
  if (!Number.isFinite(time)) return '';
  return new Date(time).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });
}

function content(document, answer, name) {
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const note = (text) => el('p', 'world-detail', text);
  if (answer.unavailable)
    return [note('The country grid is not running in this copy of the app.')];

  const headline = (item) => {
    const row = el('li', 'world-news-item');
    const safe = /^https?:\/\//i.test(item.url || '');
    const title = el(safe ? 'a' : 'span', 'world-news-title', item.title);
    if (safe) {
      title.href = item.url;
      title.target = '_blank';
      title.rel = 'noopener noreferrer';
    }
    row.append(
      title,
      el(
        'span',
        'world-detail',
        [item.source, dayOf(item.publishedAt)].filter(Boolean).join(' · '),
      ),
    );
    return row;
  };
  const headlines = (items) => {
    const list = el('ul');
    list.append(...items.map(headline));
    return list;
  };
  const section = (label, ...nodes) => {
    const node = el('section');
    node.append(el('h3', 'world-kicker', label), ...nodes);
    return node;
  };
  const folded = (summary, items, key) => {
    const node = el('details', 'world-news-fold');
    if (key) node.dataset.worldNewsFold = key;
    node.append(el('summary', '', summary), headlines(items));
    return node;
  };

  const heavyOnly = answer.mode === 'heavy';
  const days = answer.window?.days ?? 7;
  const counts = answer.news?.counts ?? { main: 0, mentioned: 0 };
  const main = answer.news?.main ?? [];
  const out = [
    note(
      `Last ${counted(days, 'day')} · ${counted(counts.main, 'headline')} about ${name}` +
        (counts.mentioned ? ` · ${counts.mentioned} more mention it` : ''),
    ),
  ];

  // 1. The headlines about the country.
  out.push(
    section(
      'Headlines',
      ...(main.length
        ? [
            headlines(main.slice(0, SHOWN_HEADLINES)),
            ...(counts.main > SHOWN_HEADLINES
              ? [
                  note(
                    `Showing the latest ${SHOWN_HEADLINES} of ${counts.main}.`,
                  ),
                ]
              : []),
          ]
        : [
            note(
              `No collected headline is about ${name} in this time. Headlines are collected while the War Monitor is open.`,
            ),
          ]),
    ),
  );

  // 2. The countries it shares headlines with.
  const everyPartner = answer.together ?? [];
  const partners = heavyOnly
    ? everyPartner.filter((partner) => partner.heavyTie)
    : everyPartner;
  const hidden = everyPartner.length - partners.length;
  const partnerRows = partners
    .slice(0, SHOWN_PARTNERS)
    .map((partner) =>
      folded(
        [
          partner.name,
          counted(partner.count, 'headline'),
          partner.heavyTie
            ? 'heavy tie on file'
            : partner.hasTie
              ? 'tie on file'
              : 'no tie on file',
        ].join(' · '),
        partner.latest ?? [],
        partner.iso3,
      ),
    );
  out.push(
    section(
      'In the news with',
      ...(partnerRows.length
        ? partnerRows
        : [
            note(
              heavyOnly && hidden
                ? `No headline names ${name} together with a country it has a heavy tie with.`
                : `No headline names ${name} together with another country.`,
            ),
          ]),
      ...(partners.length > SHOWN_PARTNERS
        ? [
            note(
              `Showing ${SHOWN_PARTNERS} of ${partners.length}, the most reported first.`,
            ),
          ]
        : []),
      ...(heavyOnly && hidden
        ? [
            note(
              `${hidden === 1 ? '1 more country' : `${hidden} more countries`} in the news with ${name} without a heavy tie. Everything shows them.`,
            ),
          ]
        : []),
    ),
  );

  // 3. Its ties: those with news in full, the quiet ones folded away.
  const ties = answer.ties ?? [];
  const onFile = answer.tieCounts?.everything ?? ties.length;
  const tieRow = (tie) => {
    const row = el('li', 'world-news-tie');
    row.dataset.worldNewsTie = tie.id;
    const other = tie.group ?? tie.withName;
    row.append(
      el('span', 'world-news-tie-name', [tie.label, other].join(' · ')),
    );
    if (tie.detail) row.append(note(tie.detail));
    if (tie.reviewed === false) row.append(note('Draft, not yet reviewed'));
    if (tie.news?.count)
      row.append(
        folded(
          `${counted(tie.news.count, 'headline')} on this tie`,
          tie.news.latest ?? [],
        ),
      );
    return row;
  };
  const tieList = (rows) => {
    const list = el('ul');
    list.append(...rows.slice(0, SHOWN_TIES).map(tieRow));
    return [
      list,
      ...(rows.length > SHOWN_TIES
        ? [
            note(
              `Showing ${SHOWN_TIES} of ${rows.length}, the heavy ones first.`,
            ),
          ]
        : []),
    ];
  };
  const inTheNews = ties.filter((tie) => tie.news?.count);
  const quiet = ties.filter((tie) => !tie.news?.count);
  const quietFold = el('details', 'world-news-fold');
  quietFold.dataset.worldNewsFold = 'quiet-ties';
  quietFold.append(
    el(
      'summary',
      '',
      `${counted(quiet.length, 'tie')} with no headline in this time`,
    ),
    ...tieList(quiet),
  );
  out.push(
    section(
      'Ties',
      note(
        heavyOnly
          ? `${counted(ties.length, 'heavy tie')} of ${onFile} on file.`
          : `${counted(onFile, 'tie')} on file.`,
      ),
      ...(inTheNews.length ? tieList(inTheNews) : []),
      ...(quiet.length ? [quietFold] : []),
    ),
  );
  return out;
}

/**
 * @param {{document: Document, sheetModel: {iso3: string, name: string}, fetchImpl?: Function, now?: () => number}} context
 *   The sheet's render context. `fetchImpl` and `now` are for tests.
 */
export function renderNewsTab(context) {
  const { document, sheetModel } = context;
  const panel = document.createElement('div');
  panel.className = 'world-news';
  const body = document.createElement('div');
  body.className = 'world-news-body';
  const choice = document.createElement('div');
  choice.className = 'kit-seg world-news-modes';
  choice.setAttribute('role', 'group');
  choice.setAttribute('aria-label', 'Which ties to show');
  let shown = null;

  const buttons = MODES.map(([id, label]) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'kit-seg-item';
    node.textContent = label;
    node.dataset.worldNewsMode = id;
    node.addEventListener('click', () => {
      if (mode === id) return;
      mode = id;
      show();
    });
    return node;
  });

  function show() {
    for (const node of buttons)
      node.setAttribute(
        'aria-pressed',
        String(node.dataset.worldNewsMode === mode),
      );
    const entry = ask(sheetModel.iso3, context);
    shown = entry;
    const fill = (value) =>
      body.replaceChildren(...content(document, value, sheetModel.name));
    if (entry.value) {
      fill(entry.value);
      return;
    }
    const wait = document.createElement('p');
    wait.className = 'world-detail';
    wait.textContent = 'Reading the grid.';
    body.replaceChildren(wait);
    entry.promise.then(
      (value) => {
        if (shown === entry) fill(value);
      },
      () => {
        if (shown === entry)
          wait.textContent = 'The country grid could not be read.';
      },
    );
  }

  choice.append(...buttons);
  panel.append(choice, body);
  show();
  return panel;
}
