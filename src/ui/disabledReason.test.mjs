import test from 'node:test';
import assert from 'node:assert/strict';
import { setDisabledReason } from './disabledReason.js';

function button(title) {
  const attrs = new Map(title ? [['title', title]] : []);
  return {
    disabled: false,
    get title() {
      return attrs.get('title') ?? '';
    },
    set title(value) {
      attrs.set('title', String(value));
    },
    hasAttribute: (name) => attrs.has(name),
    getAttribute: (name) => attrs.get(name) ?? null,
    removeAttribute: (name) => attrs.delete(name),
  };
}

test('a disabled button carries its reason as its tooltip', () => {
  const stop = button();
  setDisabledReason(stop, 'Nothing is playing.');
  assert.equal(stop.disabled, true);
  assert.equal(stop.title, 'Nothing is playing.');
});

test('an enabled button gets its own tooltip back, or none', () => {
  const locate = button('Use your location');
  setDisabledReason(locate, 'Finding your location.');
  assert.equal(locate.title, 'Finding your location.');
  setDisabledReason(locate, null);
  assert.equal(locate.disabled, false);
  assert.equal(locate.title, 'Use your location');

  const stop = button();
  setDisabledReason(stop, 'Nothing is playing.');
  setDisabledReason(stop, '');
  assert.equal(stop.disabled, false);
  assert.equal(stop.hasAttribute('title'), false);
});

test('a tooltip given for the enabled state wins over the markup one', () => {
  const play = button('Play');
  setDisabledReason(play, null, 'Pause');
  assert.equal(play.title, 'Pause');
  setDisabledReason(play, 'Turn on Radio first.', 'Pause');
  assert.equal(play.title, 'Turn on Radio first.');
});
