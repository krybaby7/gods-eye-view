/**
 * The country sheet's News tab: what the country grid holds on the selected
 * country. It asks the app's own server and nothing else, so it costs no key
 * and no Claude run. It lists the headlines about the country, the countries
 * it is in the news with, and its ties with the news on each. A switch shows
 * every tie on file or the heavy ones only. Where the model reader has read a
 * headline, its row says who placed it on the countries it is listed under.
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
const PLACED_BY = {
  both: 'Sure: both readers',
  model: 'Placed by the model',
  code: 'Placed by the code only',
};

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

/**
 * The marks of one row, as [by, text]. A row two countries share gets one mark
 * when both readers agree on both, and otherwise names each doubtful one.
 */
function marksFor(item, places) {
  const found = places.flatMap(([iso3, name]) => {
    const by = item.cells?.find((cell) => cell.iso3 === iso3 && cell.by)?.by;
    return by ? [{ by, name }] : [];
  });
  if (found.length && found.every(({ by }) => by === 'both'))
    return [['both', PLACED_BY.both]];
  return found
    .filter(({ by }) => by !== 'both')
    .map(({ by, name }) => {
      const text = PLACED_BY[by];
      return [
        by,
        places.length > 1
          ? `${name}: ${text[0].toLowerCase()}${text.slice(1)}`
          : text,
      ];
    });
}

function placedSummary(placedBy) {
  if (!placedBy) return '';
  const { both, model, code, unread } = placedBy;
  if (!(both + model + code > 0)) return '';
  return [
    both && `${both} sure`,
    model && `${model} placed by the model`,
    code && `${code} placed by the code only`,
    unread > 0 && `${unread} not read by the model`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function readerLine(reader) {
  if (!reader) return '';
  const time = Date.parse(reader.readUpTo || '');
  const when = Number.isFinite(time)
    ? new Date(time).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
  if (!reader.on)
    return when
      ? `The model reader is switched off. It read up to ${when}.`
      : '';
  const read = when
    ? `Read by the model up to ${when}.`
    : 'The model reader is on and has not read a headline yet.';
  const { waiting } = reader;
  return waiting > 0
    ? `${read} ${counted(waiting, 'headline')} ${waiting === 1 ? 'waits' : 'wait'} for its next round.`
    : read;
}

function content(document, answer, { iso3, name }) {
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const note = (text) => el('p', 'world-detail', text);
  if (answer.unavailable)
    return [note('The country grid is not running in this copy of the app.')];

  const here = [[iso3, name]];
  const headline = (item, places) => {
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
    for (const [by, text] of marksFor(item, places)) {
      const mark = el('span', `world-news-mark world-news-mark-${by}`, text);
      mark.dataset.worldNewsMark = by;
      row.append(mark);
    }
    return row;
  };
  const headlines = (items, places) => {
    const list = el('ul');
    list.append(...items.map((item) => headline(item, places)));
    return list;
  };
  const section = (label, ...nodes) => {
    const node = el('section');
    node.append(el('h3', 'world-kicker', label), ...nodes);
    return node;
  };
  const folded = (summary, items, places, key) => {
    const node = el('details', 'world-news-fold');
    if (key) node.dataset.worldNewsFold = key;
    node.append(el('summary', '', summary), headlines(items, places));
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
  const read = readerLine(answer.reader);
  if (read) {
    const line = note(read);
    line.dataset.worldNewsReader = '';
    out.push(line);
  }
  const summed = placedSummary(counts.placedBy);
  const placedNote = summed ? note(summed) : null;
  if (placedNote) placedNote.dataset.worldNewsPlaced = '';

  // 1. The headlines about the country.
  out.push(
    section(
      'Headlines',
      ...(main.length
        ? [
            ...(placedNote ? [placedNote] : []),
            headlines(main.slice(0, SHOWN_HEADLINES), here),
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
        [...here, [partner.iso3, partner.name]],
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
          // A group tie names no one partner, so it speaks of this country only.
          tie.with ? [...here, [tie.with, tie.withName]] : here,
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
      body.replaceChildren(...content(document, value, sheetModel));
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
