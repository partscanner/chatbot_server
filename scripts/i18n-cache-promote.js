#!/usr/bin/env node
/**
 * Cache → Dictionary Promotion Script
 *
 * Reads cached translations and proposes reliable entries for dictionary inclusion.
 *
 * Filters:
 * - Length >= 2 characters
 * - No digits (except in model-like patterns)
 * - No weird symbols
 * - Valid UTF-8
 *
 * Output:
 *   reports/.i18n-cache/proposals/make.proposed.json
 *   reports/.i18n-cache/proposals/parts.proposed.json
 *
 * Usage:
 *   node scripts/i18n-cache-promote.js [--apply]
 *
 * Options:
 *   --apply    Merge proposals into dictionaries (use with caution)
 */

import { readFile, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = resolve(__dirname, '../reports/.i18n-cache');
const PROPOSALS_DIR = resolve(CACHE_DIR, 'proposals');
const DICT_DIR = resolve(__dirname, '../src/reports/i18n/dictionaries');

const LOG_PREFIX = '[CACHE-PROMOTE]';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function normalizeKey(s) {
  return String(s).replace(/\s+/g, ' ').trim();
}

function isValidUtf8(s) {
  try {
    encodeURIComponent(s);
    return true;
  } catch {
    return false;
  }
}

function isHebrew(s) {
  return /[\u0590-\u05FF]/.test(s);
}

function hasDigits(s) {
  return /\d/.test(s);
}

function hasWeirdSymbols(s) {
  // Allow: letters, spaces, hyphens, dots, apostrophes
  return /[^\p{L}\s\-.']/u.test(s);
}

function isReliableTranslation(key, value) {
  // Filter out unreliable translations
  
  // 1. Both must be valid UTF-8
  if (!isValidUtf8(key) || !isValidUtf8(value)) {
    return { reliable: false, reason: 'invalid UTF-8' };
  }

  // 2. Value must be at least 2 characters
  if (value.length < 2) {
    return { reliable: false, reason: 'value too short' };
  }

  // 3. Value should not have weird symbols
  if (hasWeirdSymbols(value)) {
    return { reliable: false, reason: 'weird symbols in value' };
  }

  // 4. Source should be Hebrew (for translation to make sense)
  if (!isHebrew(key)) {
    return { reliable: false, reason: 'source not Hebrew' };
  }

  // 5. Value should not have digits (likely model numbers, not translations)
  if (hasDigits(value)) {
    return { reliable: false, reason: 'value contains digits' };
  }

  // 6. Key and value should be different
  if (normalizeKey(key).toLowerCase() === normalizeKey(value).toLowerCase()) {
    return { reliable: false, reason: 'key equals value' };
  }

  return { reliable: true };
}

async function loadJson(path) {
  try {
    if (!existsSync(path)) {
      return {};
    }
    const content = await readFile(path, 'utf-8');
    return JSON.parse(content);
  } catch {
    return {};
  }
}

async function saveJson(path, obj) {
  await mkdir(dirname(path), { recursive: true });
  const sorted = {};
  const keys = Object.keys(obj).sort((a, b) => a.localeCompare(b, 'he'));
  for (const k of keys) {
    sorted[k] = obj[k];
  }
  await writeFile(path, JSON.stringify(sorted, null, 2) + '\n', 'utf-8');
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Logic
// ─────────────────────────────────────────────────────────────────────────────

async function processCache(cacheName, dictName) {
  const cachePath = resolve(CACHE_DIR, `${cacheName}.cache.json`);
  const dictPath = resolve(DICT_DIR, `${dictName}.json`);
  const proposalPath = resolve(PROPOSALS_DIR, `${dictName}.proposed.json`);

  console.log(`\n${LOG_PREFIX} Processing ${cacheName}...`);

  // Load cache and dictionary
  const cache = await loadJson(cachePath);
  const dict = await loadJson(dictPath);

  const cacheEntries = Object.entries(cache);
  console.log(`  Cache entries: ${cacheEntries.length}`);
  console.log(`  Dictionary entries: ${Object.keys(dict).length}`);

  if (cacheEntries.length === 0) {
    console.log(`  No cache entries to process`);
    return { proposed: 0, filtered: 0 };
  }

  // Filter reliable translations not already in dictionary
  const proposals = {};
  const filtered = { reasons: {} };

  for (const [key, value] of cacheEntries) {
    const normKey = normalizeKey(key);
    const normValue = normalizeKey(value);

    // Skip if already in dictionary
    if (normKey in dict) {
      continue;
    }

    // Check reliability
    const check = isReliableTranslation(normKey, normValue);
    if (!check.reliable) {
      filtered.reasons[check.reason] = (filtered.reasons[check.reason] || 0) + 1;
      continue;
    }

    proposals[normKey] = normValue;
  }

  // Save proposals
  if (Object.keys(proposals).length > 0) {
    await saveJson(proposalPath, proposals);
    console.log(`  ✅ Proposed: ${Object.keys(proposals).length} entries`);
    console.log(`  Saved to: ${proposalPath}`);
  } else {
    console.log(`  No new proposals`);
  }

  // Log filtered reasons
  const totalFiltered = Object.values(filtered.reasons).reduce((a, b) => a + b, 0);
  if (totalFiltered > 0) {
    console.log(`  Filtered: ${totalFiltered}`);
    for (const [reason, count] of Object.entries(filtered.reasons)) {
      console.log(`    - ${reason}: ${count}`);
    }
  }

  return { proposed: Object.keys(proposals).length, filtered: totalFiltered };
}

async function applyProposals() {
  console.log(`\n${LOG_PREFIX} Applying proposals to dictionaries...`);

  for (const [proposalName, dictName] of [['make', 'make'], ['parts', 'parts']]) {
    const proposalPath = resolve(PROPOSALS_DIR, `${proposalName}.proposed.json`);
    const dictPath = resolve(DICT_DIR, `${dictName}.json`);

    if (!existsSync(proposalPath)) {
      console.log(`  No proposals for ${proposalName}`);
      continue;
    }

    const proposals = await loadJson(proposalPath);
    const dict = await loadJson(dictPath);

    let added = 0;
    for (const [key, value] of Object.entries(proposals)) {
      if (!(key in dict)) {
        dict[key] = value;
        added++;
      }
    }

    if (added > 0) {
      await saveJson(dictPath, dict);
      console.log(`  ✅ ${dictName}.json: added ${added} entries`);
    } else {
      console.log(`  ${dictName}.json: no new entries to add`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const shouldApply = args.includes('--apply');

  console.log('═'.repeat(60));
  console.log('  CACHE → DICTIONARY PROMOTION');
  console.log('═'.repeat(60));

  // Process makes cache
  await processCache('makes', 'make');

  // Process parts cache
  await processCache('parts', 'parts');

  // Apply if requested
  if (shouldApply) {
    await applyProposals();
  } else {
    console.log(`\n${LOG_PREFIX} Run with --apply to merge proposals into dictionaries`);
  }

  console.log('\n' + '═'.repeat(60));
  console.log('  DONE');
  console.log('═'.repeat(60));
}

main().catch((err) => {
  console.error(`${LOG_PREFIX} Error: ${err.message}`);
  process.exit(1);
});

