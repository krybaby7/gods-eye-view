import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMissionLaunchTime } from './missionTime.js';

test('a launch time reads as a UTC date and clock', () => {
  assert.equal(
    formatMissionLaunchTime('2026-11-27T14:28:58.135Z'),
    '27 Nov 2026, 14:28 UTC',
  );
  // Late in the UTC day stays on that day whatever the machine's zone.
  assert.equal(
    formatMissionLaunchTime(new Date('2026-01-03T23:59:00Z')),
    '3 Jan 2026, 23:59 UTC',
  );
});

test('a missing or unreadable launch time gives no text', () => {
  assert.equal(formatMissionLaunchTime(null), null);
  assert.equal(formatMissionLaunchTime(''), null);
  assert.equal(formatMissionLaunchTime('not a date'), null);
});

test('a date-only launch prints the date alone, with short month names', () => {
  assert.equal(formatMissionLaunchTime('2026-09-05'), '5 Sep 2026');
  assert.equal(
    formatMissionLaunchTime('2026-09-05T06:00:00Z'),
    '5 Sep 2026, 06:00 UTC',
  );
});

test('an invalid or missing launch time still gives no text', () => {
  assert.equal(formatMissionLaunchTime(undefined), null);
  assert.equal(formatMissionLaunchTime('2026-13-45'), null);
  assert.equal(formatMissionLaunchTime(new Date(Number.NaN)), null);
});
