import path from 'node:path';
import { promises as fsp } from 'node:fs';

import { defaultSourceRoot } from '../../common/source-root.js';
import { loadWorldRegistry } from '../../world/registry.js';
import { normalizePlaceName } from '../geocode.js';
import { buildCells } from './cells.js';
import { buildLexicon } from './lexicon.js';
import { createSorter } from './sorter.js';

/**
 * Build the grid's cells and its country sorter from the files the project
 * ships: the World Board's country records, the World list's place list, the
 * outlet directory and the hand-written word lists. No network.
 *
 * @param {{root?: string, people?: Array<{name: string, role?: string, country: string}>, homeDesks?: boolean}} [options]
 *   `people` is the board's list of office holders, when one is at hand.
 *   `homeDesks: false` switches off placing a headline by its outlet.
 */
export async function loadGridSorter({
  root = defaultSourceRoot,
  people = [],
  homeDesks = true,
} = {}) {
  const newsDir = path.join(root, 'public', 'news');
  const read = async (...parts) =>
    JSON.parse(await fsp.readFile(path.join(newsDir, ...parts), 'utf8'));
  const [registry, sources, world, words] = await Promise.all([
    loadWorldRegistry(),
    read('sources.json'),
    read('theaters', 'world.json'),
    read('grid', 'lexicon.json'),
  ]);
  const cells = buildCells(registry.countries);
  const outlets = Array.isArray(sources?.sources) ? sources.sources : [];
  const lexicon = buildLexicon({
    cells,
    gazetteer: Array.isArray(world?.gazetteer) ? world.gazetteer : [],
    words,
    outlets,
    people,
  });
  const outletKeys = new Set(
    outlets.map((outlet) => normalizePlaceName(outlet?.name)).filter(Boolean),
  );
  return {
    cells,
    lexicon,
    sorter: createSorter(lexicon, { outletKeys, homeDesks }),
    outletNames: new Map(
      outlets
        .filter((outlet) => outlet?.id && outlet?.name)
        .map((outlet) => [outlet.id, outlet.name]),
    ),
  };
}
