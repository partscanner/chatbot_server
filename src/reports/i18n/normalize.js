/**
 * Text normalization utilities for i18n
 *
 * Pure functions with no side effects.
 */

// Whitelisted acronyms that should stay uppercase
const ACRONYM_WHITELIST = new Set([
  'LED', 'HSD', 'ABS', 'TDI', 'GTI', 'TSI', 'SDN', 'SUV',
  'AWD', 'FWD', 'RWD', '4WD', 'ESP', 'ECU', 'EPC', 'DPF',
  'LPG', 'CNG', 'EV', 'PHEV', 'HEV', 'BMW', 'VW', 'AC',
]);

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
 * Convert string to Title Case (Latin only), preserving whitelisted acronyms.
 * Normalizes spaces first, then capitalizes first letter of each word.
 * @param {string} s - Input string
 * @returns {string}
 */
export function toTitleLatin(s = '') {
  const normalized = normalizeSpaces(s);
  
  // Split into words, process each
  return normalized.split(' ').map(word => {
    // Check if word (uppercase) is in whitelist
    const upper = word.toUpperCase();
    if (ACRONYM_WHITELIST.has(upper)) {
      return upper;
    }
    
    // Standard title case: lowercase then capitalize first letter
    return word.toLowerCase().replace(/^([a-z])/, m => m.toUpperCase());
  }).join(' ');
}

/**
 * Check if a word is a whitelisted acronym.
 * @param {string} word - Word to check
 * @returns {boolean}
 */
export function isAcronym(word) {
  return ACRONYM_WHITELIST.has(String(word).toUpperCase());
}

/**
 * Polish a Testing column value:
 * - Normalize spaces
 * - Preserve acronyms
 * - Trim safely
 * @param {string} s - Raw testing value
 * @returns {string}
 */
export function polishTestingValue(s = '') {
  // First normalize spaces
  let result = normalizeSpaces(s);
  
  // Split and preserve acronyms
  result = result.split(' ').map(word => {
    const upper = word.toUpperCase();
    if (ACRONYM_WHITELIST.has(upper)) {
      return upper;
    }
    return word;
  }).join(' ');
  
  return result;
}
