/**
 * Translation cache module
 *
 * Provides on-disk caching for translation results.
 * Cache files are stored in reports/.i18n-cache/
 */

import { readFile, writeFile, mkdir } from 'fs/promises';
import { join, dirname } from 'path';
import { existsSync } from 'fs';

const LOG_PREFIX = '[I18N-CACHE]';

// Cache directory relative to project root
const CACHE_DIR = 'reports/.i18n-cache';
const MAKES_CACHE_FILE = 'makes.cache.json';
const PARTS_CACHE_FILE = 'parts.cache.json';

// In-memory cache (loaded on first access)
let makesCache = null;
let partsCache = null;
let cacheLoaded = false;

/**
 * Check if caching is enabled via environment.
 * @returns {boolean}
 */
export function isCacheEnabled() {
  const val = process.env.TRANSLATE_CACHE;
  // Default is true if not specified
  if (val === undefined || val === '') return true;
  return val === 'true' || val === '1';
}

/**
 * Get the cache directory path.
 * @returns {string}
 */
function getCacheDir() {
  return CACHE_DIR;
}

/**
 * Get the makes cache file path.
 * @returns {string}
 */
function getMakesCachePath() {
  return join(getCacheDir(), MAKES_CACHE_FILE);
}

/**
 * Get the parts cache file path.
 * @returns {string}
 */
function getPartsCachePath() {
  return join(getCacheDir(), PARTS_CACHE_FILE);
}

/**
 * Ensure cache directory exists.
 * @returns {Promise<void>}
 */
async function ensureCacheDir() {
  const dir = getCacheDir();
  try {
    await mkdir(dir, { recursive: true });
  } catch (err) {
    if (err.code !== 'EEXIST') {
      console.warn(`${LOG_PREFIX} Failed to create cache dir: ${err.message}`);
    }
  }
}

/**
 * Load a cache file from disk.
 * @param {string} filePath - Path to cache file
 * @returns {Promise<Object>} Cache object
 */
async function loadCacheFile(filePath) {
  try {
    if (!existsSync(filePath)) {
      return {};
    }
    const content = await readFile(filePath, 'utf-8');
    return JSON.parse(content);
  } catch (err) {
    console.warn(`${LOG_PREFIX} Failed to load cache ${filePath}: ${err.message}`);
    return {};
  }
}

/**
 * Save a cache object to disk.
 * @param {string} filePath - Path to cache file
 * @param {Object} cache - Cache object
 * @returns {Promise<void>}
 */
async function saveCacheFile(filePath, cache) {
  try {
    await ensureCacheDir();
    await writeFile(filePath, JSON.stringify(cache, null, 2), 'utf-8');
    console.log(`${LOG_PREFIX} Saved: ${filePath}`);
  } catch (err) {
    console.warn(`${LOG_PREFIX} Failed to save cache ${filePath}: ${err.message}`);
  }
}

/**
 * Load all caches from disk.
 * @returns {Promise<void>}
 */
async function loadCaches() {
  if (cacheLoaded) return;

  makesCache = await loadCacheFile(getMakesCachePath());
  partsCache = await loadCacheFile(getPartsCachePath());
  cacheLoaded = true;

  const makesCount = Object.keys(makesCache).length;
  const partsCount = Object.keys(partsCache).length;

  if (makesCount > 0 || partsCount > 0) {
    console.log(`${LOG_PREFIX} Loaded: ${makesCount} makes, ${partsCount} parts`);
  }
}

/**
 * Normalize key for cache lookup.
 * @param {string} s - Input string
 * @returns {string}
 */
function normalizeKey(s) {
  return String(s).replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Lookup a make in the cache.
 * @param {string} raw - Raw make string
 * @returns {Promise<{hit: boolean, value?: string}>}
 */
export async function lookupMakeCache(raw) {
  if (!isCacheEnabled()) return { hit: false };

  await loadCaches();
  const key = normalizeKey(raw);
  const value = makesCache[key];

  if (value) {
    return { hit: true, value };
  }
  return { hit: false };
}

/**
 * Lookup a part in the cache.
 * @param {string} raw - Raw part string
 * @returns {Promise<{hit: boolean, value?: string}>}
 */
export async function lookupPartCache(raw) {
  if (!isCacheEnabled()) return { hit: false };

  await loadCaches();
  const key = normalizeKey(raw);
  const value = partsCache[key];

  if (value) {
    return { hit: true, value };
  }
  return { hit: false };
}

/**
 * Store a make translation in the cache.
 * @param {string} raw - Raw make string
 * @param {string} translated - Translated value
 * @returns {Promise<void>}
 */
export async function storeMakeCache(raw, translated) {
  if (!isCacheEnabled()) return;

  await loadCaches();
  const key = normalizeKey(raw);

  // Only store if not already present
  if (!makesCache[key]) {
    makesCache[key] = translated;
    await saveCacheFile(getMakesCachePath(), makesCache);
  }
}

/**
 * Store a part translation in the cache.
 * @param {string} raw - Raw part string
 * @param {string} translated - Translated value
 * @returns {Promise<void>}
 */
export async function storePartCache(raw, translated) {
  if (!isCacheEnabled()) return;

  await loadCaches();
  const key = normalizeKey(raw);

  // Only store if not already present
  if (!partsCache[key]) {
    partsCache[key] = translated;
    await saveCacheFile(getPartsCachePath(), partsCache);
  }
}

/**
 * Clear all caches (for testing).
 */
export function clearCaches() {
  makesCache = null;
  partsCache = null;
  cacheLoaded = false;
}

