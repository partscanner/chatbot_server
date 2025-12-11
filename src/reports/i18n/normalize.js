/**
 * Text normalization utilities for i18n
 *
 * Pure functions with no side effects.
 */

/**
 * Normalize whitespace: collapse multiple spaces to single, trim edges.
 * @param {string} s - Input string
 * @returns {string}
 */
export function normalizeSpaces(s = '') {
  return String(s).replace(/\s+/g, ' ').trim();
}

/**
 * Check if string contains Hebrew characters.
 * @param {string} s - Input string
 * @returns {boolean}
 */
export function isHebrew(s = '') {
  return /[\u0590-\u05FF]/.test(s);
}

/**
 * Convert string to Title Case (Latin only).
 * Normalizes spaces first, then capitalizes first letter of each word.
 * @param {string} s - Input string
 * @returns {string}
 */
export function toTitleLatin(s = '') {
  const t = normalizeSpaces(s).toLowerCase();
  return t.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

