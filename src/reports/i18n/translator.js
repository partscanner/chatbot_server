/**
 * Translation coordinator (skeleton with passthrough)
 *
 * Provides high-level translation APIs that:
 * 1. Check dictionary first
 * 2. Fall back to normalization (passthrough)
 *
 * Future: Will integrate with translation providers when configured.
 */

import { lookupMake, lookupPart } from './dict.js';
import { isHebrew, toTitleLatin, normalizeSpaces } from './normalize.js';

/**
 * Translate/normalize vehicle make.
 * Dictionary hit → use dictionary value
 * Otherwise → title case Latin
 * @param {string} raw - Raw make string
 * @returns {Promise<string>}
 */
export async function translateMake(raw) {
  const v = normalizeSpaces(raw);
  const d = lookupMake(v);
  return d.hit ? d.value : toTitleLatin(v);
}

/**
 * Translate/normalize part description.
 * Dictionary hit → use dictionary value
 * Otherwise → title case Latin
 * @param {string} raw - Raw part description
 * @returns {Promise<string>}
 */
export async function translatePart(raw) {
  const v = normalizeSpaces(raw);
  const d = lookupPart(v);
  return d.hit ? d.value : toTitleLatin(v);
}

/**
 * Normalize vehicle model.
 * Hebrew → passthrough (no change)
 * Latin → title case
 * @param {string} raw - Raw model string
 * @returns {Promise<string>}
 */
export async function normalizeModel(raw) {
  const v = normalizeSpaces(raw);
  return isHebrew(v) ? v : toTitleLatin(v);
}

