// The Today list's fixed-date style, so a mission reads like the rest of the app.
const dayFormat = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});
const clockFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
});

/**
 * "27 Nov 2026, 14:28 UTC" for a mission's launch time.
 * @param {string|Date|null} launchTime ISO-8601 time or Date.
 * @returns {string|null} null when the time is missing or unreadable.
 */
export function formatMissionLaunchTime(launchTime) {
  if (!launchTime) return null;
  const at = new Date(launchTime);
  if (!Number.isFinite(at.getTime())) return null;
  return `${dayFormat.format(at)}, ${clockFormat.format(at)} UTC`;
}
