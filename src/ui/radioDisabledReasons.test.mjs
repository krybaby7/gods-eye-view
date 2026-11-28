import test from 'node:test';
import assert from 'node:assert/strict';
import { radioDisabledReasons } from './radioPresentation.js';

const on = {
  enabled: true,
  lifecycleState: 'enabled',
  uncertain: false,
  loading: false,
  hasStations: true,
  audioState: 'stopped',
};

test('Stop says nothing is playing while Radio is on and idle', () => {
  assert.deepEqual(radioDisabledReasons(on), {
    station: null,
    stop: 'Nothing is playing.',
  });
  assert.equal(
    radioDisabledReasons({ ...on, audioState: 'playing' }).stop,
    null,
  );
});

test('every greyed Radio button names why', () => {
  const off = radioDisabledReasons({ ...on, enabled: false });
  assert.equal(off.station, 'Turn on Radio first.');
  assert.equal(off.stop, 'Turn on Radio first.');
  assert.equal(
    radioDisabledReasons({ ...on, lifecycleState: 'enabling' }).station,
    'Wait while Radio turns on.',
  );
  assert.equal(
    radioDisabledReasons({ ...on, uncertain: true }).stop,
    'Choose Reconcile first.',
  );
  assert.equal(
    radioDisabledReasons({ ...on, hasStations: false, loading: true }).station,
    'Stations are still loading.',
  );
  assert.equal(
    radioDisabledReasons({ ...on, hasStations: false, tagFiltered: true })
      .station,
    'No stations match this tag.',
  );
});

test('an empty station list names the tag only when a tag is chosen', () => {
  assert.equal(
    radioDisabledReasons({ ...on, hasStations: false, tagFiltered: true }).station,
    'No stations match this tag.',
  );
  assert.equal(
    radioDisabledReasons({ ...on, hasStations: false, tagFiltered: false }).station,
    'No stations to play.',
  );
});
