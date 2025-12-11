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
 * - Provider call cap has not been reached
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

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get provider max calls limit from environment.
 * @returns {number}
 */
function getProviderMaxCalls() {
  const val = process.env.I18N_PROVIDER_MAX_CALLS;
  return val ? parseInt(val, 10) : 200;
}

/**
 * Get minimum dictionary hit rate threshold.
 * @returns {number}
 */
export function getMinDictHitRate() {
  const val = process.env.I18N_MIN_DICT_HIT_RATE;
  return val ? parseFloat(val) : 0.50;
}

/**
 * Get maximum fallback rate threshold.
 * @returns {number}
 */
export function getMaxFallbackRate() {
  const val = process.env.I18N_MAX_FALLBACK_RATE;
  return val ? parseFloat(val) : 0.40;
}

// ─────────────────────────────────────────────────────────────────────────────
// Module State
// ─────────────────────────────────────────────────────────────────────────────

let _translateMissingEnabled = false;
let _providerCallCount = 0;
let _providerCallsCapped = false;

// Translation metrics
const _metrics = {
  dictHits: 0,
  cacheHits: 0,
  providerHits: 0,
  fallbacks: 0,
};

// ─────────────────────────────────────────────────────────────────────────────
// Metrics API
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Reset translation metrics.
 */
export function resetMetrics() {
  _metrics.dictHits = 0;
  _metrics.cacheHits = 0;
  _metrics.providerHits = 0;
  _metrics.fallbacks = 0;
  _providerCallCount = 0;
  _providerCallsCapped = false;
}

/**
 * Get current translation metrics.
 * @returns {Object}
 */
export function getMetrics() {
  const total = _metrics.dictHits + _metrics.cacheHits + _metrics.providerHits + _metrics.fallbacks;
  const dictHitRate = total > 0 ? _metrics.dictHits / total : 0;
  const fallbackRate = total > 0 ? _metrics.fallbacks / total : 0;

  return {
    ..._metrics,
    total,
    dictHitRate,
    fallbackRate,
    providerCallsCapped: _providerCallsCapped,
    providerMaxCalls: getProviderMaxCalls(),
  };
}

/**
 * Print metrics summary to console.
 */
export function printMetricsSummary() {
  const m = getMetrics();
  
  console.log(
    `${LOG_PREFIX} i18n Summary: dictHits=${m.dictHits}, cacheHits=${m.cacheHits}, ` +
    `providerHits=${m.providerHits}, fallbacks=${m.fallbacks} (total=${m.total})`
  );
  
  if (_providerCallsCapped) {
    console.warn(`${LOG_PREFIX} ⚠️ Provider calls capped at ${getProviderMaxCalls()}`);
  }
}

/**
 * Check coverage gates and return validation result.
 * @returns {{ passed: boolean, warnings: string[], dictHitRate: number, fallbackRate: number }}
 */
export function checkCoverageGates() {
  const m = getMetrics();
  const minDictHitRate = getMinDictHitRate();
  const maxFallbackRate = getMaxFallbackRate();
  
  const warnings = [];
  let passed = true;
  
  if (m.total > 0) {
    if (m.dictHitRate < minDictHitRate) {
      warnings.push(
        `Dictionary hit rate ${(m.dictHitRate * 100).toFixed(1)}% < ${(minDictHitRate * 100).toFixed(1)}% threshold`
      );
      passed = false;
    }
    
    if (m.fallbackRate > maxFallbackRate) {
      warnings.push(
        `Fallback rate ${(m.fallbackRate * 100).toFixed(1)}% > ${(maxFallbackRate * 100).toFixed(1)}% threshold`
      );
      passed = false;
    }
  }
  
  return {
    passed,
    warnings,
    dictHitRate: m.dictHitRate,
    fallbackRate: m.fallbackRate,
  };
}

/**
 * Print coverage gate results and return pass status.
 * @param {boolean} strict - If true, failures are errors; otherwise warnings
 * @returns {boolean} True if passed or non-strict
 */
export function printCoverageGateResults(strict = false) {
  const result = checkCoverageGates();
  
  if (result.passed) {
    console.log(`${LOG_PREFIX} ✅ Coverage gates passed (dict=${(result.dictHitRate * 100).toFixed(1)}%, fallback=${(result.fallbackRate * 100).toFixed(1)}%)`);
    return true;
  }
  
  const prefix = strict ? '❌' : '⚠️';
  const level = strict ? 'error' : 'warn';
  
  for (const warning of result.warnings) {
    console[level](`${LOG_PREFIX} ${prefix} ${warning}`);
  }
  
  if (strict) {
    console.error(`${LOG_PREFIX} Coverage gates FAILED (--strict-i18n enabled)`);
    return false;
  }
  
  console.warn(`${LOG_PREFIX} Coverage gates not met (non-blocking)`);
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Translation Logic
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Enable or disable provider-based translation for missing terms.
 * @param {boolean} enabled
 */
export function setTranslateMissing(enabled) {
  _translateMissingEnabled = enabled;
  if (enabled) {
    console.log(`${LOG_PREFIX} Provider translation enabled for missing terms`);
  }
  // Reset metrics when changing mode
  resetMetrics();
}

/**
 * Check if provider translation is enabled and configured.
 * @returns {boolean}
 */
function canUseProvider() {
  if (!_translateMissingEnabled || !isGoogleConfigured()) {
    return false;
  }
  
  // Check provider call cap
  if (_providerCallCount >= getProviderMaxCalls()) {
    if (!_providerCallsCapped) {
      _providerCallsCapped = true;
      console.warn(`${LOG_PREFIX} Provider call cap reached (${getProviderMaxCalls()})`);
    }
    return false;
  }
  
  return true;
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
    _providerCallCount++;
    const translated = await translateHeToEn(text);

    // Store in cache for future use
    if (translated) {
      if (type === 'make') {
        await storeMakeCache(text, translated);
      } else if (type === 'part') {
        await storePartCache(text, translated);
      }
      _metrics.providerHits++;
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
    _metrics.dictHits++;
    return dictResult.value;
  }

  // 2. Cache lookup
  const cacheResult = await lookupMakeCache(v);
  if (cacheResult.hit) {
    _metrics.cacheHits++;
    return cacheResult.value;
  }

  // 3. Provider (if enabled and text is Hebrew)
  const providerResult = await translateWithProvider(v, 'make');
  if (providerResult) {
    return toTitleLatin(providerResult);
  }

  // 4. Fallback: title-case for Latin, passthrough for Hebrew
  _metrics.fallbacks++;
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
    _metrics.dictHits++;
    return dictResult.value;
  }

  // 2. Cache lookup
  const cacheResult = await lookupPartCache(v);
  if (cacheResult.hit) {
    _metrics.cacheHits++;
    return cacheResult.value;
  }

  // 3. Provider (if enabled and text is Hebrew)
  const providerResult = await translateWithProvider(v, 'part');
  if (providerResult) {
    return toTitleLatin(providerResult);
  }

  // 4. Fallback: title-case for Latin, passthrough for Hebrew
  _metrics.fallbacks++;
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
    providerMaxCalls: getProviderMaxCalls(),
    minDictHitRate: getMinDictHitRate(),
    maxFallbackRate: getMaxFallbackRate(),
  };
}
