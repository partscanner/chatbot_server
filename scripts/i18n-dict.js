#!/usr/bin/env node
/**
 * Dictionary Management CLI
 *
 * Manage make.json and parts.json dictionaries for i18n.
 *
 * Commands:
 *   list    - Show statistics (entries, duplicates)
 *   add     - Add a single entry
 *   import  - Merge entries from external JSON
 *   export  - Export dictionary to JSON
 *   audit   - Detect issues (typos, mixed scripts, extra spaces)
 *
 * Usage:
 *   node scripts/i18n-dict.js list --target=parts
 *   node scripts/i18n-dict.js add --target=make --src="מיצובישי" --dst="Mitsubishi"
 *   node scripts/i18n-dict.js import --target=parts --file=new-parts.json
 *   node scripts/i18n-dict.js export --target=make --file=backup-make.json
 *   node scripts/i18n-dict.js audit --target=parts --sample=200
 */

import { readFile, writeFile } from 'fs/promises';
import { existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DICT_DIR = resolve(__dirname, '../src/reports/i18n/dictionaries');

const LOG_PREFIX = '[I18N-DICT]';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function getDictPath(target) {
  if (target === 'make' || target === 'makes') {
    return resolve(DICT_DIR, 'make.json');
  }
  if (target === 'parts' || target === 'part') {
    return resolve(DICT_DIR, 'parts.json');
  }
  throw new Error(`Invalid target: ${target}. Use 'make' or 'parts'.`);
}

function normalizeKey(s) {
  return String(s).replace(/\s+/g, ' ').trim();
}

function normalizeValue(s) {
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

function isLatin(s) {
  return /[a-zA-Z]/.test(s);
}

function hasMixedScript(s) {
  return isHebrew(s) && isLatin(s);
}

function hasExtraSpaces(s) {
  return /\s{2,}/.test(s) || s !== s.trim();
}

function hasWeirdChars(s) {
  // Allow: letters (any script), spaces, digits, hyphens, dots, apostrophes
  return /[^\p{L}\p{N}\s\-.']/u.test(s);
}

async function loadDict(path) {
  try {
    const content = await readFile(path, 'utf-8');
    return JSON.parse(content);
  } catch {
    return {};
  }
}

async function saveDict(path, dict) {
  // Sort keys alphabetically (stable)
  const sorted = {};
  const keys = Object.keys(dict).sort((a, b) => a.localeCompare(b, 'he'));
  for (const k of keys) {
    sorted[k] = dict[k];
  }
  await writeFile(path, JSON.stringify(sorted, null, 2) + '\n', 'utf-8');
}

// ─────────────────────────────────────────────────────────────────────────────
// Commands
// ─────────────────────────────────────────────────────────────────────────────

async function cmdList(target) {
  const path = getDictPath(target);
  const dict = await loadDict(path);
  const entries = Object.keys(dict);

  // Check for duplicates (same value for different keys)
  const valueMap = new Map();
  for (const [k, v] of Object.entries(dict)) {
    if (!valueMap.has(v)) {
      valueMap.set(v, []);
    }
    valueMap.get(v).push(k);
  }
  const duplicates = [...valueMap.entries()].filter(([, keys]) => keys.length > 1);

  console.log('');
  console.log('═'.repeat(60));
  console.log(`  DICTIONARY: ${target}`);
  console.log('═'.repeat(60));
  console.log(`  Path: ${path}`);
  console.log(`  Entries: ${entries.length}`);
  console.log(`  Duplicate values: ${duplicates.length}`);
  console.log('');

  if (duplicates.length > 0) {
    console.log('  Duplicates (same English for different Hebrew):');
    for (const [val, keys] of duplicates.slice(0, 10)) {
      console.log(`    "${val}" ← ${keys.map(k => `"${k}"`).join(', ')}`);
    }
    if (duplicates.length > 10) {
      console.log(`    ... and ${duplicates.length - 10} more`);
    }
  }

  console.log('═'.repeat(60));
}

async function cmdAdd(target, src, dst) {
  if (!src || !dst) {
    throw new Error('Both --src and --dst are required');
  }

  const key = normalizeKey(src);
  const value = normalizeValue(dst);

  if (!key) {
    throw new Error('Source (--src) cannot be empty');
  }
  if (!value) {
    throw new Error('Destination (--dst) cannot be empty');
  }
  if (!isValidUtf8(key) || !isValidUtf8(value)) {
    throw new Error('Invalid UTF-8 in source or destination');
  }

  const path = getDictPath(target);
  const dict = await loadDict(path);

  const existed = key in dict;
  dict[key] = value;
  await saveDict(path, dict);

  console.log(`${LOG_PREFIX} ${existed ? 'Updated' : 'Added'}: "${key}" → "${value}"`);
  console.log(`${LOG_PREFIX} Dictionary now has ${Object.keys(dict).length} entries`);
}

async function cmdImport(target, filePath) {
  if (!filePath) {
    throw new Error('--file is required');
  }

  const absPath = resolve(filePath);
  if (!existsSync(absPath)) {
    throw new Error(`File not found: ${absPath}`);
  }

  const content = await readFile(absPath, 'utf-8');
  let newEntries;
  try {
    newEntries = JSON.parse(content);
  } catch {
    throw new Error('Invalid JSON in import file');
  }

  if (typeof newEntries !== 'object' || Array.isArray(newEntries)) {
    throw new Error('Import file must be a JSON object');
  }

  const path = getDictPath(target);
  const dict = await loadDict(path);

  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const [rawKey, rawValue] of Object.entries(newEntries)) {
    const key = normalizeKey(rawKey);
    const value = normalizeValue(rawValue);

    if (!key || !value) {
      skipped++;
      continue;
    }
    if (!isValidUtf8(key) || !isValidUtf8(value)) {
      skipped++;
      continue;
    }

    if (key in dict) {
      if (dict[key] !== value) {
        updated++;
        dict[key] = value;
      }
    } else {
      added++;
      dict[key] = value;
    }
  }

  await saveDict(path, dict);

  console.log(`${LOG_PREFIX} Import complete`);
  console.log(`  Added: ${added}`);
  console.log(`  Updated: ${updated}`);
  console.log(`  Skipped (invalid): ${skipped}`);
  console.log(`  Total entries: ${Object.keys(dict).length}`);
}

async function cmdExport(target, filePath) {
  if (!filePath) {
    throw new Error('--file is required');
  }

  const dictPath = getDictPath(target);
  const dict = await loadDict(dictPath);

  const absPath = resolve(filePath);
  await saveDict(absPath, dict);

  console.log(`${LOG_PREFIX} Exported ${Object.keys(dict).length} entries to: ${absPath}`);
}

function hasLeadingTrailingPunctuation(s) {
  return /^[\p{P}]|[\p{P}]$/u.test(s);
}

function findDuplicateKeys(dict) {
  // Find keys that normalize to the same value
  const normalized = new Map();
  const duplicates = [];

  for (const key of Object.keys(dict)) {
    const norm = normalizeKey(key).toLowerCase();
    if (normalized.has(norm)) {
      duplicates.push({
        key1: normalized.get(norm),
        key2: key,
        normalized: norm,
      });
    } else {
      normalized.set(norm, key);
    }
  }

  return duplicates;
}

async function cmdAudit(target, sampleSize = 200) {
  const path = getDictPath(target);
  const dict = await loadDict(path);
  const entries = Object.entries(dict);

  const issues = {
    mixedScript: [],
    extraSpaces: [],
    weirdChars: [],
    emptyValue: [],
    shortValue: [],
    duplicateKeys: [],
    leadingTrailingPunct: [],
    suspiciousMix: [],
  };

  // Check for duplicate keys after normalization
  issues.duplicateKeys = findDuplicateKeys(dict);

  for (const [key, value] of entries) {
    // Check key issues
    if (hasExtraSpaces(key)) {
      issues.extraSpaces.push({ type: 'key', key, value });
    }
    if (hasMixedScript(key)) {
      issues.mixedScript.push({ type: 'key', key, value });
    }
    if (hasLeadingTrailingPunctuation(key)) {
      issues.leadingTrailingPunct.push({ type: 'key', key, value });
    }

    // Check value issues
    if (!value || value.length === 0) {
      issues.emptyValue.push({ key, value });
    } else if (value.length < 2) {
      issues.shortValue.push({ key, value });
    }
    if (hasExtraSpaces(value)) {
      issues.extraSpaces.push({ type: 'value', key, value });
    }
    if (hasWeirdChars(value)) {
      issues.weirdChars.push({ type: 'value', key, value });
    }
    if (hasLeadingTrailingPunctuation(value)) {
      issues.leadingTrailingPunct.push({ type: 'value', key, value });
    }

    // Suspicious: Hebrew key with Hebrew in value (not translated)
    if (isHebrew(key) && isHebrew(value)) {
      issues.suspiciousMix.push({ key, value, reason: 'both Hebrew' });
    }

    // Suspicious: Latin key with Hebrew in value
    if (!isHebrew(key) && isLatin(key) && isHebrew(value)) {
      issues.suspiciousMix.push({ key, value, reason: 'Latin key, Hebrew value' });
    }
  }

  console.log('');
  console.log('═'.repeat(60));
  console.log(`  AUDIT: ${target}`);
  console.log('═'.repeat(60));
  console.log(`  Total entries: ${entries.length}`);
  console.log('');

  const printIssues = (label, items, limit) => {
    if (items.length === 0) return;
    console.log(`  ${label}: ${items.length}`);
    for (const item of items.slice(0, limit)) {
      if (item.type) {
        console.log(`    [${item.type}] "${item.key}" → "${item.value}"`);
      } else if (item.key1) {
        console.log(`    "${item.key1}" ≈ "${item.key2}" (norm: "${item.normalized}")`);
      } else if (item.reason) {
        console.log(`    "${item.key}" → "${item.value}" (${item.reason})`);
      } else {
        console.log(`    "${item.key}" → "${item.value}"`);
      }
    }
    if (items.length > limit) {
      console.log(`    ... and ${items.length - limit} more`);
    }
    console.log('');
  };

  printIssues('Duplicate keys (after normalization)', issues.duplicateKeys, 10);
  printIssues('Mixed script (Hebrew+Latin)', issues.mixedScript, 10);
  printIssues('Extra spaces', issues.extraSpaces, 10);
  printIssues('Weird characters', issues.weirdChars, 10);
  printIssues('Leading/trailing punctuation', issues.leadingTrailingPunct, 10);
  printIssues('Suspicious mix (likely untranslated)', issues.suspiciousMix, 10);
  printIssues('Empty values', issues.emptyValue, 10);
  printIssues('Short values (<2 chars)', issues.shortValue, 10);

  const totalIssues = Object.values(issues).reduce((sum, arr) => sum + arr.length, 0);
  if (totalIssues === 0) {
    console.log('  ✅ No issues found');
  } else {
    console.log(`  ⚠️  Total issues: ${totalIssues}`);
  }

  console.log('═'.repeat(60));
}

// ─────────────────────────────────────────────────────────────────────────────
// CLI Parser
// ─────────────────────────────────────────────────────────────────────────────

function parseArgs(args) {
  const result = { command: null, options: {} };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (!arg.startsWith('--') && !result.command) {
      result.command = arg;
    } else if (arg.startsWith('--')) {
      const [key, value] = arg.slice(2).split('=');
      result.options[key] = value ?? true;
    }
  }

  return result;
}

function printUsage() {
  console.log(`
Usage: node scripts/i18n-dict.js <command> [options]

Commands:
  list      Show dictionary statistics
  add       Add a single entry
  import    Merge entries from JSON file
  export    Export dictionary to JSON file
  audit     Detect issues in dictionary

Options:
  --target=make|parts    Target dictionary (required for all commands)
  --src="<hebrew>"       Source text (for add)
  --dst="<english>"      Destination text (for add)
  --file=PATH            File path (for import/export)
  --sample=N             Sample size for audit (default: 200)

Examples:
  node scripts/i18n-dict.js list --target=parts
  node scripts/i18n-dict.js add --target=make --src="מיצובישי" --dst="Mitsubishi"
  node scripts/i18n-dict.js import --target=parts --file=new-parts.json
  node scripts/i18n-dict.js export --target=make --file=backup.json
  node scripts/i18n-dict.js audit --target=parts
`);
}

async function main() {
  const { command, options } = parseArgs(process.argv.slice(2));

  if (!command || command === 'help' || options.help) {
    printUsage();
    process.exit(0);
  }

  try {
    switch (command) {
      case 'list':
        await cmdList(options.target);
        break;
      case 'add':
        await cmdAdd(options.target, options.src, options.dst);
        break;
      case 'import':
        await cmdImport(options.target, options.file);
        break;
      case 'export':
        await cmdExport(options.target, options.file);
        break;
      case 'audit':
        await cmdAudit(options.target, parseInt(options.sample) || 200);
        break;
      default:
        console.error(`Unknown command: ${command}`);
        printUsage();
        process.exit(1);
    }
  } catch (err) {
    console.error(`${LOG_PREFIX} Error: ${err.message}`);
    process.exit(1);
  }
}

main();

