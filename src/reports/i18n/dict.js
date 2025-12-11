/**
 * Dictionary lookup for make/part translations
 *
 * Uses static JSON dictionaries for fast, offline lookups.
 */

import makeDict from './dictionaries/make.json' with { type: 'json' };
import partsDict from './dictionaries/parts.json' with { type: 'json' };
import { normalizeSpaces } from './normalize.js';

/**
 * Normalize string to dictionary key format.
 * @param {string} s - Input string
 * @returns {string}
 */
function key(s) {
  return normalizeSpaces(String(s)).toLowerCase();
}

/**
 * Lookup vehicle make in dictionary.
 * @param {string} raw - Raw make string
 * @returns {{ hit: boolean, value?: string, key?: string }}
 */
export function lookupMake(raw) {
  const k = key(raw);
  return makeDict[k]
    ? { hit: true, value: makeDict[k], key: k }
    : { hit: false };
}

/**
 * Lookup part description in dictionary.
 * @param {string} raw - Raw part description
 * @returns {{ hit: boolean, value?: string, key?: string }}
 */
export function lookupPart(raw) {
  const k = key(raw);
  return partsDict[k]
    ? { hit: true, value: partsDict[k], key: k }
    : { hit: false };
}

