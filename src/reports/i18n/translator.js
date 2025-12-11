/**
 * Translation coordinator
 *
 * Provides high-level translation APIs with the following priority:
 * 1. Dictionary lookup (fastest, offline)
 * 2. Cache lookup (fast, offline)
 * 3. Provider call (slow, requires network + API key)
 * 4. Fallback to normalization (title-case or passthrough)
 *
 * Provider is only used when:
 * - translateMissing option is enabled
 * - TRANSLATE_PROVIDER is set to 'google'
 * - The text contains Hebrew characters
 */

import { lookupMake, lookupPart } from './dict.js';
import { isHebrew, toTitleLatin, normalizeSpaces } from './normalize.js';
import {
  lookupMakeCache,
  lookupPartCache,
  storeMakeCache,
  storePartCache,
} from './cache.js';
import { translateHeToEn, isGoogleConfigured } from './providers/google.js';

const LOG_PREFIX = '[TRANSLATOR]';

// Module-level state for translateMissing option
let _translateMissingEnabled = false;

/**
 * Enable or disable provider-based translation for missing terms.
 * @param {boolean} enabled
 */
export function setTranslateMissing(enabled) {
  _translateMissingEnabled = enabled;
  if (enabled) {
    console.log(`${LOG_PREFIX} Provider translation enabled for missing terms`);
  }
}

/**
 * Check if provider translation is enabled and configured.
 * @returns {boolean}
 */
function canUseProvider() {
  return _translateMissingEnabled && isGoogleConfigured();
}

/**
 * Translate text using provider with caching.
 * @param {string} text - Text to translate
 * @param {'make'|'part'} type - Type for cache storage
 * @returns {Promise<string|null>} Translated text or null if failed
 */
async function translateWithProvider(text, type) {
  if (!canUseProvider()) {
    return null;
  }

  // Only translate if contains Hebrew
  if (!isHebrew(text)) {
    return null;
  }

  try {
    const translated = await translateHeToEn(text);

    // Store in cache for future use
    if (translated) {
      if (type === 'make') {
        await storeMakeCache(text, translated);
      } else if (type === 'part') {
        await storePartCache(text, translated);
      }
    }

    return translated;
  } catch (err) {
    // Log but don't fail - fallback will handle it
    if (err.code !== 'NOT_CONFIGURED') {
      console.warn(`${LOG_PREFIX} Provider error: ${err.message}`);
    }
    return null;
  }
}

/**
 * Translate/normalize vehicle make.
 *
 * Pipeline: dict → cache → provider → fallback (title-case)
 *
 * @param {string} raw - Raw make string
 * @returns {Promise<string>}
 */
export async function translateMake(raw) {
  const v = normalizeSpaces(raw);
  if (!v) return '';

  // 1. Dictionary lookup
  const dictResult = lookupMake(v);
  if (dictResult.hit) {
    return dictResult.value;
  }

  // 2. Cache lookup
  const cacheResult = await lookupMakeCache(v);
  if (cacheResult.hit) {
    return cacheResult.value;
  }

  // 3. Provider (if enabled and text is Hebrew)
  const providerResult = await translateWithProvider(v, 'make');
  if (providerResult) {
    return toTitleLatin(providerResult);
  }

  // 4. Fallback: title-case for Latin, passthrough for Hebrew
  return isHebrew(v) ? v : toTitleLatin(v);
}

/**
 * Translate/normalize part description.
 *
 * Pipeline: dict → cache → provider → fallback (title-case)
 *
 * @param {string} raw - Raw part description
 * @returns {Promise<string>}
 */
export async function translatePart(raw) {
  const v = normalizeSpaces(raw);
  if (!v) return '';

  // 1. Dictionary lookup
  const dictResult = lookupPart(v);
  if (dictResult.hit) {
    return dictResult.value;
  }

  // 2. Cache lookup
  const cacheResult = await lookupPartCache(v);
  if (cacheResult.hit) {
    return cacheResult.value;
  }

  // 3. Provider (if enabled and text is Hebrew)
  const providerResult = await translateWithProvider(v, 'part');
  if (providerResult) {
    return toTitleLatin(providerResult);
  }

  // 4. Fallback: title-case for Latin, passthrough for Hebrew
  return isHebrew(v) ? v : toTitleLatin(v);
}

/**
 * Normalize vehicle model.
 * Hebrew → passthrough (no change)
 * Latin → title case
 *
 * Note: Models are NOT translated via provider (usually acronyms/names).
 *
 * @param {string} raw - Raw model string
 * @returns {Promise<string>}
 */
export async function normalizeModel(raw) {
  const v = normalizeSpaces(raw);
  return isHebrew(v) ? v : toTitleLatin(v);
}

/**
 * Get current translation configuration status.
 * @returns {Object}
 */
export function getTranslationStatus() {
  return {
    translateMissingEnabled: _translateMissingEnabled,
    providerConfigured: isGoogleConfigured(),
    provider: process.env.TRANSLATE_PROVIDER || 'none',
    cacheEnabled: process.env.TRANSLATE_CACHE !== 'false',
  };
}
