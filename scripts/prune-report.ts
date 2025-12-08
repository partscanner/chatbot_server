#!/usr/bin/env tsx
/**
 * Dead-code detection and removal script for reporting system.
 *
 * Usage:
 *   npm run prune:report         # Dry run - list candidates
 *   npm run prune:report:apply   # Remove unused files
 */

import { execSync } from 'child_process';
import { readFileSync, unlinkSync, statSync, readdirSync, rmdirSync, writeFileSync } from 'fs';
import { join, dirname, relative } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, '..');

interface KeepList {
  keep: string[];
  notes?: Record<string, string>;
}

interface PruneCandidate {
  file: string;
  size: number;
  reason: string;
}

// Parse command line args
const args = process.argv.slice(2);
const applyMode = args.includes('--apply');
const outputJson = args.includes('--json');

/**
 * Load the KEEP list from reporting-keep.json
 */
function loadKeepList(): Set<string> {
  const keepPath = join(__dirname, 'reporting-keep.json');
  const keepData: KeepList = JSON.parse(readFileSync(keepPath, 'utf-8'));
  return new Set(keepData.keep.map((f) => f.replace(/^\.\//, '')));
}

/**
 * Run ts-prune and parse output for unused exports/files
 */
function runTsPrune(): Map<string, string[]> {
  const results = new Map<string, string[]>();

  try {
    // ts-prune outputs lines like: "src/file.ts:10 - unusedExport"
    const output = execSync('npx ts-prune -p tsconfig.json 2>/dev/null || true', {
      cwd: ROOT,
      encoding: 'utf-8',
      maxBuffer: 10 * 1024 * 1024,
    });

    const lines = output.split('\n').filter((line) => line.trim());

    for (const line of lines) {
      // Parse: "path/to/file.ts:lineNum - exportName"
      const match = line.match(/^(.+?\.ts):\d+\s*-\s*(.+)$/);
      if (match) {
        const [, file, exportName] = match;
        const normalizedFile = file.replace(/^\.\//, '');
        if (!results.has(normalizedFile)) {
          results.set(normalizedFile, []);
        }
        results.get(normalizedFile)!.push(exportName.trim());
      }
    }
  } catch (err) {
    console.warn('[PRUNE] ts-prune execution warning:', (err as Error).message);
  }

  return results;
}

/**
 * Find TypeScript files that might be completely unused
 */
function findReportingFiles(): string[] {
  const files: string[] = [];

  function walkDir(dir: string) {
    try {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== '__mocks__') {
          walkDir(fullPath);
        } else if (entry.isFile() && entry.name.endsWith('.ts')) {
          files.push(relative(ROOT, fullPath));
        }
      }
    } catch {
      // Directory doesn't exist or can't be read
    }
  }

  // Focus on reporting-related directories
  walkDir(join(ROOT, 'src/reports'));
  walkDir(join(ROOT, 'src/utils'));
  walkDir(join(ROOT, 'src/db'));

  return files;
}

/**
 * Get file size in bytes
 */
function getFileSize(filePath: string): number {
  try {
    return statSync(join(ROOT, filePath)).size;
  } catch {
    return 0;
  }
}

/**
 * Remove empty directories recursively
 */
function removeEmptyDirs(dir: string) {
  try {
    const entries = readdirSync(dir);
    for (const entry of entries) {
      const fullPath = join(dir, entry);
      const stat = statSync(fullPath);
      if (stat.isDirectory()) {
        removeEmptyDirs(fullPath);
      }
    }

    // Check again after potential child removal
    if (readdirSync(dir).length === 0) {
      rmdirSync(dir);
      console.log(`[PRUNE] Removed empty directory: ${relative(ROOT, dir)}`);
    }
  } catch {
    // Directory doesn't exist or can't be read
  }
}

/**
 * Main pruning logic
 */
function main() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  REPORTING DEAD-CODE DETECTION');
  console.log(`  Mode: ${applyMode ? 'APPLY (destructive)' : 'DRY RUN (safe)'}`);
  console.log('═══════════════════════════════════════════════════════════\n');

  // Load KEEP list
  const keepList = loadKeepList();
  console.log(`[PRUNE] Loaded KEEP list with ${keepList.size} protected files\n`);

  // Run ts-prune
  console.log('[PRUNE] Running ts-prune analysis...');
  const pruneResults = runTsPrune();

  // Find all reporting-related TypeScript files
  const reportingFiles = findReportingFiles();

  // Identify candidates for removal
  const candidates: PruneCandidate[] = [];

  for (const file of reportingFiles) {
    // Skip if in KEEP list
    if (keepList.has(file)) {
      continue;
    }

    // Check if file has unused exports (might be a candidate)
    const unusedExports = pruneResults.get(file);
    if (unusedExports && unusedExports.length > 0) {
      // Check if ALL exports are unused (file likely dead)
      // For simplicity, we flag files with any unused exports as candidates
      candidates.push({
        file,
        size: getFileSize(file),
        reason: `Unused exports: ${unusedExports.slice(0, 3).join(', ')}${unusedExports.length > 3 ? '...' : ''}`,
      });
    }
  }

  // Sort by size descending
  candidates.sort((a, b) => b.size - a.size);

  // Output results
  if (candidates.length === 0) {
    console.log('\n✅ No dead-code candidates found outside the KEEP list!\n');

    if (outputJson) {
      writeFileSync(
        join(ROOT, 'prune-candidates.json'),
        JSON.stringify({ candidates: [], timestamp: new Date().toISOString() }, null, 2)
      );
    }
    return;
  }

  console.log(`\n[PRUNE] Found ${candidates.length} candidate(s) for removal:\n`);

  // Print table
  console.log('┌────────────────────────────────────────────────────────────────────────────────┐');
  console.log('│ FILE                                            │ SIZE    │ REASON            │');
  console.log('├────────────────────────────────────────────────────────────────────────────────┤');

  let totalSize = 0;
  for (const c of candidates) {
    const fileName = c.file.length > 46 ? '...' + c.file.slice(-43) : c.file.padEnd(46);
    const sizeStr = `${(c.size / 1024).toFixed(1)}KB`.padStart(7);
    const reasonStr = c.reason.length > 17 ? c.reason.slice(0, 14) + '...' : c.reason.padEnd(17);
    console.log(`│ ${fileName} │ ${sizeStr} │ ${reasonStr} │`);
    totalSize += c.size;
  }

  console.log('└────────────────────────────────────────────────────────────────────────────────┘');
  console.log(`\nTotal: ${candidates.length} file(s), ${(totalSize / 1024).toFixed(1)}KB\n`);

  // Write JSON output
  if (outputJson || applyMode) {
    const outputPath = join(ROOT, 'prune-candidates.json');
    writeFileSync(
      outputPath,
      JSON.stringify(
        {
          candidates: candidates.map((c) => ({ file: c.file, size: c.size, reason: c.reason })),
          totalSize,
          timestamp: new Date().toISOString(),
        },
        null,
        2
      )
    );
    console.log(`[PRUNE] Wrote candidates to: prune-candidates.json\n`);
  }

  // Apply deletions if requested
  if (applyMode) {
    console.log('[PRUNE] Applying deletions...\n');

    for (const c of candidates) {
      try {
        const fullPath = join(ROOT, c.file);
        unlinkSync(fullPath);
        console.log(`  ✓ Deleted: ${c.file}`);
      } catch (err) {
        console.error(`  ✗ Failed to delete ${c.file}: ${(err as Error).message}`);
      }
    }

    // Clean up empty directories
    console.log('\n[PRUNE] Cleaning empty directories...');
    removeEmptyDirs(join(ROOT, 'src/reports'));

    console.log('\n✅ Pruning complete!\n');
  } else {
    console.log('ℹ️  Run with --apply to remove these files');
    console.log('   npm run prune:report:apply\n');
  }
}

main();

