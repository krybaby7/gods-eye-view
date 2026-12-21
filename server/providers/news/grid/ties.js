import path from 'node:path';
import { promises as fsp } from 'node:fs';

import { defaultSourceRoot } from '../../common/source-root.js';
import { pairKey } from './cells.js';

/**
 * One table of ties. Every standing link the project has a source for is
 * read into one shape under one key: the tables in public/world/curated, the
 * energy model, the food and fertiliser table once it has been built, and the
 * World Board's own relations when a saved board is on this machine.
 *
 * A tie is never made from the news. Two countries that only appear in a
 * headline together are a pair in the record, not a tie.
 */

/** Every kind of tie, its family and the words shown for it. */
export const TIE_KINDS = Object.freeze({
  alliance: { family: 'chosen', label: 'Alliance' },
  defence_pact: { family: 'chosen', label: 'Defence pact' },
  defence_cooperation: { family: 'chosen', label: 'Defence cooperation' },
  diplomatic_partnership: { family: 'chosen', label: 'Partnership' },
  bloc_membership: { family: 'chosen', label: 'Members of the same bloc' },
  diplomatic_relation: { family: 'chosen', label: 'Diplomatic relations' },
  un_alignment: { family: 'chosen', label: 'Voting together at the UN' },
  rivalry: { family: 'chosen', label: 'Rivalry' },
  territorial_dispute: { family: 'chosen', label: 'Territorial dispute' },
  diplomatic_rupture: { family: 'chosen', label: 'Broken relations' },
  armed_conflict: { family: 'chosen', label: 'Armed conflict' },
  support_to_party: { family: 'chosen', label: 'Support to a side at war' },
  sanctions: { family: 'chosen', label: 'Sanctions' },
  foreign_base: { family: 'chosen', label: "Troops on the other's soil" },
  energy_supply: { family: 'dependence', label: 'Energy supply' },
  food_supply: { family: 'dependence', label: 'Food supply' },
  fertiliser_supply: { family: 'dependence', label: 'Fertiliser supply' },
});

const CURATED_FILES = Object.freeze({
  alliances: 'alliances.json',
  rivalries: 'rivalries.json',
  disputes: 'territorial-disputes.json',
  ruptures: 'ruptures.json',
  blocs: 'bloc-memberships.json',
  bases: 'foreign-bases.json',
  sanctions: 'sanctions-programmes.json',
  support: 'ucdp-support-missions.json',
});
const ENERGY_FILE = 'energy-dependencies.json';
/** Written by scripts/build-world-supply-model.mjs; absent until it is run. */
export const SUPPLY_FILE = 'supply-dependencies.json';

/** The board sources that hold relation rows. */
const BOARD_RELATION_SOURCES = Object.freeze([
  'relations-curated',
  'relations-blocs',
  'relations-diplomatic',
  'relations-voting',
  'relations-ucdp',
  'relations-sanctions-un',
  'relations-sanctions-uk',
  'relations-sanctions-ofac',
]);

const SANCTION_SENDERS = Object.freeze({ ofac: 'USA', uk: 'GBR' });
const list = (value) => (Array.isArray(value) ? value : []);
const text = (value) => (typeof value === 'string' ? value : '');
const slug = (value) =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * Read every tie source this machine has. A file that is missing or broken
 * is reported in `notes` and skipped: one bad table never empties the grid.
 *
 * @param {{root?: string, worldCacheDir?: ?string}} [options]
 *   `worldCacheDir` is the folder that holds the board's `world/state.json`.
 */
export async function loadTieInputs({
  root = defaultSourceRoot,
  worldCacheDir = null,
} = {}) {
  const curatedDir = path.join(root, 'public', 'world', 'curated');
  const notes = [];
  const readJson = async (file, label, optional = false) => {
    try {
      return JSON.parse(await fsp.readFile(file, 'utf8'));
    } catch (error) {
      if (!(optional && error?.code === 'ENOENT'))
        notes.push(`${label} could not be read (${error?.code || 'invalid'}).`);
      return null;
    }
  };
  const curated = {};
  await Promise.all(
    Object.entries(CURATED_FILES).map(async ([key, file]) => {
      curated[key] = await readJson(path.join(curatedDir, file), file);
    }),
  );
  const energy = await readJson(
    path.join(curatedDir, ENERGY_FILE),
    ENERGY_FILE,
  );
  const supply = await readJson(
    path.join(curatedDir, SUPPLY_FILE),
    SUPPLY_FILE,
    true,
  );
  if (!supply)
    notes.push(
      'No food or fertiliser table yet: it is built on the PC from the trade file (scripts/build-world-supply-model.mjs).',
    );
  const board = worldCacheDir
    ? await readBoard(path.join(worldCacheDir, 'world', 'state.json'), notes)
    : { present: false, relations: [], people: [] };
  if (!board.present)
    notes.push(
      'No saved World Board on this machine: bloc members beyond the two curated blocs, diplomatic relations, UN voting, conflicts and live sanctions lists are not in the table.',
    );
  return { curated, energy, supply, board, notes };
}

/** The saved board's relation rows and office holders, or nothing. */
async function readBoard(file, notes) {
  let state;
  try {
    state = JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch (error) {
    if (error?.code !== 'ENOENT')
      notes.push(
        `The saved World Board could not be read (${error?.code || 'invalid'}).`,
      );
    return { present: false, relations: [], people: [] };
  }
  const features = state?.board?.features;
  if (!features || typeof features !== 'object')
    return { present: false, relations: [], people: [] };
  const relations = [];
  for (const sourceId of BOARD_RELATION_SOURCES)
    for (const row of list(features[sourceId]?.relations))
      if (row && typeof row === 'object') relations.push({ ...row, sourceId });
  const people = list(features.wikidata?.actors)
    .filter((actor) => text(actor?.name) && text(actor?.country))
    .map(({ name, role, country }) => ({ name, role, country }));
  return { present: true, relations, people };
}

/**
 * @param {{
 *   cells: ReturnType<import('./cells.js').buildCells>,
 *   curated?: object,
 *   energy?: ?object,
 *   supply?: ?object,
 *   board?: {present?: boolean, relations?: object[]},
 *   today?: string,
 * }} input `today` is YYYY-MM-DD; a tie whose end date has passed is ended.
 */
export function buildTies({
  cells,
  curated = {},
  energy = null,
  supply = null,
  board = { present: false, relations: [] },
  today = new Date().toISOString().slice(0, 10),
}) {
  const isCell = (code) => typeof code === 'string' && cells.byCode.has(code);
  const nameOf = (code) => cells.byCode.get(code)?.name || code;
  /** @type {Map<string, object>} */
  const byId = new Map();
  const skipped = [];

  function add(fields) {
    const kind = TIE_KINDS[fields.kind];
    if (!kind) {
      skipped.push(`${fields.id}: unknown kind ${fields.kind}`);
      return;
    }
    const parties = [
      ...new Set(
        list(fields.parties).filter((p) => typeof p === 'string' && p),
      ),
    ];
    const members = parties.filter(isCell).sort();
    const others = parties.filter((p) => !isCell(p) && p !== fields.group);
    // A tie sits on two cells, or on one cell and a group or a party that
    // is not a cell (an armed group, the UN).
    const sits =
      members.length >= 2 ||
      (members.length === 1 && Boolean(fields.group || others.length));
    if (!sits) {
      skipped.push(`${fields.id}: no two parties are cells`);
      return;
    }
    if (byId.has(fields.id)) {
      // The same row read from two places keeps the first copy. Two
      // different rows under one id would be a fault in a table.
      if (byId.get(fields.id).origin === fields.origin)
        skipped.push(`${fields.id}: the id is used twice in ${fields.origin}`);
      return;
    }
    const end = text(fields.end) || null;
    byId.set(fields.id, {
      id: fields.id,
      family: kind.family,
      kind: fields.kind,
      label: kind.label,
      group: fields.group || null,
      members,
      others,
      from: fields.from ?? null,
      to: fields.to ?? null,
      directed: Boolean(fields.directed),
      start: text(fields.start) || null,
      end,
      ended: Boolean(end && end.slice(0, 10) <= today),
      detail: text(fields.detail),
      sources: [...new Set(list(fields.sources).filter((s) => text(s)))],
      basis: fields.basis || 'documented',
      reviewed: fields.reviewed ?? null,
      origin: fields.origin,
      measure: fields.measure || null,
      ...(fields.scope && { scope: fields.scope }),
      ...(fields.memberNotes && { memberNotes: fields.memberNotes }),
      ...(fields.sites && { sites: fields.sites }),
    });
  }

  /** A row in the board's relation shape, from a table or the saved board. */
  function addRelationRow(row, origin) {
    if (!row || !text(row.id) || !text(row.type)) return;
    if (row.type === 'bloc_membership') return; // gathered per bloc below
    const participants = list(row.participants);
    const isGroup =
      participants.length > 0 && row.from === row.to && !isCell(row.from);
    add({
      id: row.id,
      kind: row.type,
      group: isGroup ? row.from : null,
      parties: participants.length ? participants : [row.from, row.to],
      from: row.from,
      to: row.to,
      directed: row.directed,
      start: row.start,
      end: row.end,
      detail: row.detail,
      sources: row.sources,
      basis: row.evidence || 'documented',
      reviewed: row.reviewed ?? null,
      origin,
      scope: row.scope,
    });
  }

  // 1. The curated relation tables.
  for (const [key, file] of [
    ['alliances', CURATED_FILES.alliances],
    ['rivalries', CURATED_FILES.rivalries],
    ['disputes', CURATED_FILES.disputes],
    ['ruptures', CURATED_FILES.ruptures],
  ])
    for (const row of list(curated[key]))
      addRelationRow(row, `curated/${file}`);

  // 2. Blocs: one tie per bloc, among its members. Curated rosters first,
  // then any bloc the saved board lists.
  const blocs = new Map();
  const bloc = (id) => {
    if (!blocs.has(id))
      blocs.set(id, {
        members: new Set(),
        notes: {},
        sources: new Set(),
        origins: new Set(),
        reviewed: null,
      });
    return blocs.get(id);
  };
  for (const entry of list(curated.blocs?.blocs)) {
    if (!text(entry?.id)) continue;
    const target = bloc(entry.id);
    for (const code of text(entry.members).split(/\s+/).filter(Boolean))
      target.members.add(code);
    if (text(entry.source)) target.sources.add(entry.source);
    target.origins.add(`curated/${CURATED_FILES.blocs}`);
    target.reviewed = curated.blocs.reviewed ?? null;
    for (const [code, [status, since]] of Object.entries(entry.statuses || {}))
      target.notes[code] = `${status} since ${since}`;
  }
  for (const row of list(board.relations)) {
    if (row.type !== 'bloc_membership' || !text(row.to) || row.end) continue;
    const target = bloc(row.to);
    target.members.add(row.from);
    for (const source of list(row.sources).slice(0, 1))
      target.sources.add(source);
    target.origins.add(`board/${row.sourceId}`);
    if (row.membershipStatus && !target.notes[row.from])
      target.notes[row.from] =
        `${row.membershipStatus} since ${row.statusSince}`;
  }
  for (const [id, entry] of blocs)
    add({
      id: `tie_bloc_${slug(id)}`,
      kind: 'bloc_membership',
      group: id,
      parties: [...entry.members],
      from: id,
      to: id,
      detail: `Member states of ${id} in the published roster.`,
      sources: [...entry.sources],
      reviewed: entry.reviewed,
      origin: [...entry.origins].sort().join(' + '),
      memberNotes: entry.notes,
    });

  // 3. Troops on another country's soil: one tie per sender and host.
  const bases = new Map();
  for (const row of list(curated.bases?.rows)) {
    const from = row?.sendingCountry;
    const to = row?.locatedIn;
    if (!isCell(from) || !isCell(to) || from === to) continue;
    const key = `${from}>${to}`;
    if (!bases.has(key))
      bases.set(key, { from, to, sites: [], sources: new Set() });
    const entry = bases.get(key);
    entry.sites.push({
      name: text(row.name),
      status: text(row.status) || 'unknown',
    });
    if (text(row.sourceUrl)) entry.sources.add(row.sourceUrl);
  }
  for (const entry of bases.values()) {
    const names = entry.sites.map((site) => site.name).filter(Boolean);
    add({
      id: `tie_base_${entry.from}_${entry.to}`.toLowerCase(),
      kind: 'foreign_base',
      parties: [entry.from, entry.to],
      from: entry.from,
      to: entry.to,
      directed: true,
      detail:
        `${nameOf(entry.from)} has ${entry.sites.length} named military ` +
        `${entry.sites.length === 1 ? 'site' : 'sites'} in ${nameOf(entry.to)}` +
        (names.length
          ? `: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and others' : ''}.`
          : '.'),
      sources: [...entry.sources].slice(0, 5),
      reviewed: false,
      origin: `curated/${CURATED_FILES.bases}`,
      sites: entry.sites,
    });
  }

  // 4. Sanctions. The saved board checks each programme against the live
  // list, so its rows replace the table's for any sender it covers.
  const boardSenders = new Set(
    list(board.relations)
      .filter((row) => row.type === 'sanctions')
      .map((row) => row.from),
  );
  const programmes = curated.sanctions || {};
  const sanction = (kind, target, scope, programme, id) => {
    const from = SANCTION_SENDERS[kind];
    if (boardSenders.has(from)) return;
    const tieId = `tie_sanctions_${kind}_${slug(id)}_${target}`.toLowerCase();
    if (!isCell(target)) {
      skipped.push(`${tieId}: ${target} is not a cell`);
      return;
    }
    add({
      id: tieId,
      kind: 'sanctions',
      parties: [from, target],
      from,
      to: target,
      directed: true,
      detail:
        `${programme}. ` +
        (scope === 'state'
          ? 'Measures apply to a government or a part of the economy.'
          : 'The programme names persons, groups or regions, not the state as a whole.'),
      sources: [programmes[kind]?.source],
      reviewed: programmes.reviewed ?? null,
      origin: `curated/${CURATED_FILES.sanctions}`,
      scope,
    });
  };
  // One programme can carry several list tags; each tag is its own row.
  for (const row of list(programmes.ofac?.mapped)) {
    const [tags, targets, scope, programme] = row;
    for (const target of list(targets))
      sanction('ofac', target, scope, programme, list(tags).join('-'));
  }
  for (const row of list(programmes.uk?.mapped)) {
    const [name, target, id, scope] = row;
    sanction('uk', target, scope, `${name} sanctions regime`, id);
  }

  // 5. Support to a side at war, from the curated note of missions.
  for (const row of list(curated.support))
    for (const supporter of list(row?.otherSupporters))
      add({
        id: `tie_support_${supporter}_${row.supportedParty}_${row.conflictId}`.toLowerCase(),
        kind: 'support_to_party',
        parties: [supporter, row.supportedParty],
        from: supporter,
        to: row.supportedParty,
        directed: true,
        detail: `${nameOf(supporter)} supported a side in an armed conflict in ${nameOf(row.supportedParty)} in ${row.year}${row.mission ? `, alongside ${row.mission}` : ''}.`,
        sources: [row.source],
        reviewed: row.reviewed ?? null,
        origin: `curated/${CURATED_FILES.support}`,
      });

  // 6. Everything else the saved board holds. Rows already read from the
  // shipped tables keep the shipped version.
  for (const row of list(board.relations))
    addRelationRow(row, `board/${row.sourceId}`);

  // 7. Supply ties. A share is a supplier's part of what the buyer imports
  // of that good, never of what the buyer uses.
  addSupply(energy, 'energy_supply', `curated/${ENERGY_FILE}`);
  addSupply(supply, null, `curated/${SUPPLY_FILE}`);

  function addSupply(model, fixedKind, origin) {
    const rows = list(model?.rows);
    if (!rows.length) return;
    const volume = (row) => Number(row?.volume?.value) || 0;
    // A table may carry each buyer's total itself (it then also counts the
    // small suppliers it leaves out); otherwise the rows are added up.
    const totals = new Map(Object.entries(model.totals || {}));
    if (!totals.size)
      for (const row of rows) {
        const key = `${row.dependent}/${row.item}`;
        totals.set(key, (totals.get(key) || 0) + volume(row));
      }
    for (const row of rows) {
      const { provider, dependent, item } = row;
      if (!isCell(provider) || !isCell(dependent) || provider === dependent)
        continue;
      const kind =
        fixedKind ||
        (row.family === 'fertiliser' ? 'fertiliser_supply' : 'food_supply');
      const total = Number(totals.get(`${dependent}/${item}`)) || 0;
      const share = total > 0 ? Math.min(1, volume(row) / total) : 0;
      if (!(share > 0)) continue;
      const percent =
        share >= 0.995
          ? 'all'
          : share < 0.01
            ? 'under 1%'
            : `${Math.round(share * 100)}%`;
      add({
        id: `tie_${kind}_${provider}_${dependent}_${slug(item)}`.toLowerCase(),
        kind,
        parties: [provider, dependent],
        from: provider,
        to: dependent,
        directed: true,
        detail:
          `${nameOf(provider)} supplied ${percent}${percent === 'all' ? '' : ' of'} ${nameOf(dependent)}'s imported ${item === 'lng' ? 'LNG' : item} in ${row.period || model.period}. ${text(model.label)}`.trim(),
        sources: [text(model.version) || origin],
        basis: text(model.mode) || 'modelled',
        reviewed: false,
        origin,
        measure: {
          item,
          share: Number(share.toPrecision(4)),
          of: 'imports',
          volume: volume(row),
          unit: text(row.volume?.unit),
          itemTotal: Math.round(total * 1000) / 1000,
          period: text(row.period || model.period),
        },
      });
    }
  }

  const all = [...byId.values()];
  const current = all.filter((tie) => !tie.ended);
  const byPair = new Map();
  const byCell = new Map();
  const byGroup = new Map();
  const push = (map, key, tie) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(tie);
  };
  for (const tie of current) {
    for (const code of tie.members) push(byCell, code, tie);
    if (tie.group) push(byGroup, tie.group, tie);
    else if (tie.members.length === 2)
      push(byPair, pairKey(tie.members[0], tie.members[1]), tie);
    else
      for (let i = 0; i < tie.members.length; i++)
        for (let j = i + 1; j < tie.members.length; j++)
          push(byPair, pairKey(tie.members[i], tie.members[j]), tie);
  }

  /** Every standing tie that holds both countries, group ties included. */
  function between(a, b) {
    if (!isCell(a) || !isCell(b) || a === b) return [];
    const found = [...(byPair.get(pairKey(a, b)) || [])];
    for (const tie of byCell.get(a) || [])
      if (tie.group && tie.members.includes(b)) found.push(tie);
    return found;
  }

  const count = (ties, field) => {
    const counts = {};
    for (const tie of ties) counts[tie[field]] = (counts[tie[field]] || 0) + 1;
    return counts;
  };

  return {
    all,
    current,
    byId,
    between,
    ofCell: (code) => byCell.get(code) || [],
    ofGroup: (name) => byGroup.get(name) || [],
    groups: () => [...byGroup.keys()].sort(),
    summary: () => ({
      ties: current.length,
      ended: all.length - current.length,
      byKind: count(current, 'kind'),
      byFamily: count(current, 'family'),
      byOrigin: count(current, 'origin'),
      cellsWithATie: byCell.size,
      pairsWithATie: byPair.size,
      skipped: skipped.length,
    }),
    skipped,
  };
}
