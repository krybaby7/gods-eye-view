// The Today list's fixed-date shape, "5 Sep 2026". Months are spelt out here
// because newer ICU data prints September as "Sept" in en-GB.
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const pad = (value) => String(value).padStart(2, '0');

/**
 * "27 Nov 2026, 14:28 UTC" for a mission's launch time, or "5 Sep 2026" when
 * only the day is known.
 * @param {string|Date|null} launchTime ISO-8601 time or Date.
 * @returns {string|null} null when the time is missing or unreadable.
 */
export function formatMissionLaunchTime(launchTime) {
  if (!launchTime) return null;
  const at = new Date(launchTime);
  if (!Number.isFinite(at.getTime())) return null;
  const day = `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
  if (typeof launchTime === 'string' && DATE_ONLY.test(launchTime.trim()))
    return day;
  return `${day}, ${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())} UTC`;
}
