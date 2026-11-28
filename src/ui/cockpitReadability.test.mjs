import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expandApplicationHtml } from '../../build/application-html.js';
import {
  ancestorsOf,
  customProperties,
  modelNode,
  resolveVars,
  rules,
  winners,
} from '../testSupport/cssCascade.mjs';
import { readStylesheet } from '../testSupport/readStylesheet.mjs';
import { setBriefAutoRotate } from './cockpitBriefing.js';
import { updateContext } from './cockpitContext.js';
import { syncWeatherToggle } from './cockpitInstruments.js';
import { COCKPIT_BRIEF_PAGES } from './cockpitPresentation.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const html = expandApplicationHtml(
  fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'),
);
const css = readStylesheet(path.join(ROOT, 'style.css'));
const cockpitCss = fs.readFileSync(
  path.join(ROOT, 'src', 'ui', 'styles', 'cockpit.css'),
  'utf8',
);
const allRules = rules(css);
const tokens = customProperties(allRules);
const FONT = { font: ['font-family', 'font-size'], 'font-family': ['font-family'], 'font-size': ['font-size'] };

function resolved(element, longhands, property) {
  const winner = winners(element, allRules, longhands)[property];
  if (!winner) return null;
  const value = resolveVars(winner.decl.value, tokens);
  if (winner.decl.prop === 'font') {
    const match = /(\d+(?:\.\d+)?)px(?:\/\S+)?\s+(.+)$/.exec(value);
    return property === 'font-size' ? `${match[1]}px` : match[2];
  }
  return value;
}

function chevron() {
  const list = ancestorsOf(html, 'cockpit-signal-list').at(-1);
  const row = modelNode('li', [['class', 'track actionable']], list);
  const body = modelNode('div', [], row);
  const button = modelNode('button', [['class', 'cockpit-signal-target']], body);
  return {
    row,
    body,
    detail: modelNode('span', [], body),
    label: modelNode('span', [['class', 'cockpit-signal-target-label']], button),
    icon: modelNode(
      'span',
      [['class', 'material-symbols-outlined cockpit-signal-target-chevron']],
      button,
    ),
  };
}

test('Cockpit icons keep the symbol face, so no ligature name shows as text', () => {
  const symbols = resolveVars('var(--font-symbols)', tokens);
  const direction = ancestorsOf(html, 'cockpit-context-direction').at(-1);
  assert.equal(resolved(direction, FONT, 'font-family'), symbols);
  assert.equal(resolved(chevron().icon, FONT, 'font-family'), symbols);
});

test('a signal row gives the time, the title and the tag their own room', () => {
  const { row, detail, label } = chevron();
  const columns = resolved(row, { 'grid-template-columns': ['columns'] }, 'columns');
  assert.match(
    columns,
    /^max-content\b/,
    'a fixed time column narrower than "14:31:20Z" lets the time run into the title',
  );
  for (const span of [detail, label]) {
    const props = winners(span, allRules, {
      overflow: ['overflow'],
      'text-overflow': ['text-overflow'],
      'white-space': ['white-space'],
    });
    assert.equal(props.overflow?.decl.value, 'hidden');
    assert.equal(props['text-overflow']?.decl.value, 'ellipsis');
    assert.equal(props['white-space']?.decl.value, 'nowrap');
  }
});

test('the status chip shows its label as written, in and out of the Cockpit', () => {
  const body = modelNode('body', [['class', 'gev-frame cockpit-mode']], null);
  const chip = modelNode('div', [['id', 'global-loading-status']], body);
  const size = Number.parseFloat(resolved(chip, FONT, 'font-size'));
  assert.ok(size >= 12, `status chip text is ${size}px`);
  assert.equal(
    resolved(chip, { 'text-transform': ['tt'] }, 'tt'),
    'none',
    'capitals are kept out of the Cockpit chip',
  );
  const label = modelNode('span', [['id', 'global-loading-label']], chip);
  assert.equal(resolved(label, { 'text-transform': ['tt'] }, 'tt'), 'none');
  assert.doesNotMatch(
    cockpitCss,
    /#global-loading-label::first-letter/,
    'a forced first capital turned "ALPR" into "Alpr"',
  );
  const plainBody = modelNode('body', [['class', 'gev-frame']], null);
  const plainChip = modelNode('div', [['id', 'global-loading-status']], plainBody);
  const plainLabel = modelNode('span', [['id', 'global-loading-label']], plainChip);
  assert.equal(
    resolved(plainLabel, { 'text-transform': ['tt'] }, 'tt'),
    'none',
    'outside the Cockpit the label is not upper-cased either',
  );
});

test('the Cockpit key hint sits above the status line in caption size', () => {
  const hint = ancestorsOf(html, 'cockpit-hud').at(-1);
  const node = modelNode('div', [['class', 'cockpit-help']], hint);
  const bottom = winners(node, allRules, { bottom: ['bottom'] }).bottom;
  assert.match(bottom.decl.value, /var\(--frame-status\)/);
  assert.ok(Number.parseFloat(resolved(node, FONT, 'font-size')) >= 12);
});

test('Nearby tiles name planes, military, ships and sites in words', () => {
  const tiles = [
    ...html.matchAll(
      /data-context-cohort="([^"]+)"><span>([^<]+)<\/span>/g,
    ),
  ].map((match) => [match[1], match[2]]);
  assert.deepEqual(tiles, [
    ['flights', 'Planes'],
    ['military', 'Military'],
    ['ais-live-vessels', 'Ships'],
    ['military-installations', 'Sites'],
  ]);
});

test('Live signals words are plain', () => {
  const signals = COCKPIT_BRIEF_PAGES.find((page) => page.id === 'signals');
  assert.equal(signals.subtitle, 'Seen live or on the map');
  assert.equal(signals.source, 'Events with a source');
  assert.match(html, /id="cockpit-brief-subtitle">Seen live or on the map</);
  assert.match(html, /id="cockpit-brief-source">Events with a source</);
});

test('the briefing Auto control names its state and says what it does', () => {
  const button = html.match(/<button\s+id="cockpit-brief-auto"[\s\S]*?<\/button>/)[0];
  assert.match(button, />Auto off<\/button>/);
  assert.match(button, /aria-label="Auto off"/);
  assert.match(button, /title="[^"]*next[^"]*by itself/);

  const attributes = new Map();
  const toggle = {
    textContent: '',
    title: '',
    setAttribute: (name, value) => attributes.set(name, value),
  };
  const owner = {
    destroyed: false,
    briefAutoToggle: toggle,
    startBriefRotation() {},
    stopBriefRotation() {},
  };
  setBriefAutoRotate.call(owner, true);
  assert.equal(toggle.textContent, 'Auto on');
  assert.equal(attributes.get('aria-label'), 'Auto on');
  assert.equal(attributes.get('aria-pressed'), 'true');
  assert.match(toggle.title, /Stop/);
  setBriefAutoRotate.call(owner, false);
  assert.equal(toggle.textContent, 'Auto off');
  assert.match(toggle.title, /next[^.]*by itself/);
});

test('the weather control reads Weather off and Weather on', () => {
  const button = html.match(/<button\s+id="cockpit-weather-toggle"[\s\S]*?<\/button>/)[0];
  assert.match(button, /<span>Weather<\/span>\s*<strong id="cockpit-weather-state">Off<\/strong>/);
  const word = ancestorsOf(html, 'cockpit-weather-state').at(-1);
  assert.equal(
    resolved(word, { 'text-transform': ['tt'] }, 'tt'),
    'lowercase',
    'the state reads as one phrase, "Weather off"',
  );
  const state = { textContent: '' };
  const owner = {
    weatherToggle: { setAttribute() {}, title: '' },
    weatherState: state,
  };
  syncWeatherToggle.call(owner, true);
  assert.equal(state.textContent, 'On');
  syncWeatherToggle.call(owner, false);
  assert.equal(state.textContent, 'Off');
});

function contextOwner(snapshot) {
  const text = () => ({ textContent: '', setAttribute() {} });
  const tiles = new Map(
    snapshot.cohorts.map((cohort) => [
      cohort.id,
      {
        querySelector: () => text(),
        classList: { toggle() {} },
      },
    ]),
  );
  return {
    context: { hidden: true, dataset: {} },
    hud: { classList: { add() {}, remove() {} } },
    services: {
      militaryAwarenessLayer: { getContextSnapshot: () => snapshot },
      formatAwarenessLabel: () => '—',
    },
    contextSubject: text(),
    contextCohorts: tiles,
    contextNearestLabel: text(),
    contextDistance: text(),
    contextDirection: { style: {}, classList: { toggle() {} } },
    contextBearing: text(),
    contextUncertainty: text(),
    contextUpdated: text(),
    contextLayoutStamp: null,
    updateCockpitSignals() {},
    scheduleContextLayout() {},
    pushCockpitSignal() {},
  };
}

test('the Nearby card says plainly that missing items do not mean safety', () => {
  const snapshot = {
    subject: { layerId: 'flights', id: 'qa1', label: 'QA9001' },
    radiusM: 250000,
    evaluatedAt: Date.UTC(2026, 10, 28, 14, 31, 20),
    cohorts: [
      { id: 'flights', count: 0, nearest: [], label: 'Planes', source: 'OpenSky' },
      { id: 'military', count: null, nearest: [], label: 'Military', source: 'adsb.lol' },
      {
        id: 'military-installations',
        count: null,
        nearest: [],
        label: 'Sites',
        source: 'OpenStreetMap',
        coverage: 'CURRENT VIEWPORT ONLY',
      },
    ],
  };
  const info = { layerId: 'flights', icao24: 'qa1', latitude: 21, longitude: 81 };
  const owner = contextOwner(snapshot);
  updateContext.call(owner, info, 90);
  assert.equal(owner.contextUncertainty.textContent, '2 inputs unknown · This does not mean the area is safe');
  assert.equal(owner.contextBearing.textContent, 'Bearing —');
  assert.equal(
    owner.contextSubject.textContent,
    'QA9001 · planes and ships within 250 km · sites in the current view',
  );

  const lost = contextOwner({ ...snapshot, subjectPresent: false });
  updateContext.call(lost, info, 90);
  assert.equal(
    lost.contextUncertainty.textContent,
    'Lost track · Last known readout · This does not mean the area is safe',
  );
  assert.doesNotMatch(html, /all-clear/);
});
