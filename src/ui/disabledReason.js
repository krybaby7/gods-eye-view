// The tooltip a button had in its markup, kept so enabling restores it.
const ownTitles = new WeakMap();

/**
 * Disable a button with its reason as the tooltip, or enable it with its own.
 * A greyed control with no reason leaves the user guessing.
 * @param {HTMLButtonElement|null} button
 * @param {string|null|undefined} reason Why it is disabled; empty enables it.
 * @param {string} [enabledTitle] Tooltip while enabled; defaults to the
 *   button's markup tooltip.
 */
export function setDisabledReason(button, reason, enabledTitle) {
  if (!button) return;
  if (!ownTitles.has(button)) ownTitles.set(button, button.title || '');
  button.disabled = Boolean(reason);
  const title = reason || (enabledTitle ?? ownTitles.get(button));
  if (title) button.title = title;
  else if (button.removeAttribute) button.removeAttribute('title');
  else button.title = '';
}
