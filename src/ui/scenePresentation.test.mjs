import test from 'node:test';
import assert from 'node:assert/strict';
import { presentSceneButtons } from './scenePresentation.js';

const button = () => ({ disabled: false, title: '' });

function elements() {
  return Object.fromEntries(
    [
      'start',
      'next',
      'select',
      'new',
      'delete',
      'capture',
      'update',
      'export',
      'import',
      'stop',
      'download',
    ].map((name) => [name, button()]),
  );
}

test('greyed Stop and Run log say why while no scene has played', () => {
  const ui = elements();
  presentSceneButtons(ui, false, false);
  assert.equal(ui.stop.disabled, true);
  assert.equal(ui.stop.title, 'No scene is playing.');
  assert.equal(ui.download.disabled, true);
  assert.equal(ui.download.title, 'Play a scene first to make a run log.');
  assert.equal(ui.start.disabled, false);
});

test('while a scene plays the editing buttons say to stop it first', () => {
  const ui = elements();
  presentSceneButtons(ui, true, true);
  assert.equal(ui.stop.disabled, false);
  assert.equal(ui.download.disabled, false);
  for (const name of ['start', 'next', 'new', 'delete', 'capture', 'export']) {
    assert.equal(ui[name].disabled, true, name);
    assert.equal(ui[name].title, 'Stop the scene first.', name);
  }
  assert.equal(ui.select.disabled, true);
});
