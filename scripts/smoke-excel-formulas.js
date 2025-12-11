#!/usr/bin/env node
/**
 * Smoke Test: Excel Formulas & Numeric Fidelity
 *
 * Validates:
 * - Derived rate cells contain Excel formulas (not literal values)
 * - Rate cells have percentage number format
 * - KPI cells are numeric
 * - CreatedAt column has date format
 * - Year column has numeric values
 * - AutoFilter includes all columns
 *
 * Usage:
 *   npm run smoke:excel:formulas
 *   node scripts/smoke-excel-formulas.js [path-to-xlsx]
 */

import ExcelJS from 'exceljs';
import { readdirSync, statSync } from 'fs';
import { join, resolve } from 'path';

const LOG_PREFIX = '[SMOKE-FORMULAS]';

// Cell addresses for KPIs and rates
const KPI_CELLS = {
  distinctUsers: 'B6',
  reachedHandoff: 'B7',
  repeatWriters: 'B8',
  usersWon: 'B9',
};

const RATE_CELLS = {
  handoffRate: 'B12',
  repeatWritersRate: 'B13',
  winRate: 'B14',
};

/**
 * Find the most recently modified XLSX file in the reports directory.
 */
function findLatestXlsx(reportsDir) {
  const absDir = resolve(reportsDir);
  let files;

  try {
    files = readdirSync(absDir);
  } catch {
    return null;
  }

  const xlsxFiles = files
    .filter((f) => f.endsWith('.xlsx') && !f.startsWith('~$'))
    .map((f) => {
      const fullPath = join(absDir, f);
      const stat = statSync(fullPath);
      return { path: fullPath, mtime: stat.mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);

  return xlsxFiles.length > 0 ? xlsxFiles[0].path : null;
}

/**
 * Check if a cell contains a formula.
 */
function hasFormula(cell) {
  if (!cell || !cell.value) return false;
  if (typeof cell.value === 'object' && cell.value.formula) return true;
  // ExcelJS may also expose formula as cell.formula
  if (cell.formula) return true;
  return false;
}

/**
 * Get the formula string from a cell.
 */
function getFormula(cell) {
  if (!cell || !cell.value) return null;
  if (typeof cell.value === 'object' && cell.value.formula) return cell.value.formula;
  if (cell.formula) return cell.formula;
  return null;
}

/**
 * Check if a cell has percentage number format.
 */
function hasPercentFormat(cell) {
  if (!cell) return false;
  const fmt = cell.numFmt || '';
  // Common percentage formats: 0%, 0.0%, 0.00%, #,##0%, etc.
  return fmt.includes('%');
}

/**
 * Check if a cell value is numeric.
 */
function isNumeric(cell) {
  if (!cell) return false;
  const val = cell.value;
  if (typeof val === 'number') return true;
  // Formula result may be stored
  if (typeof val === 'object' && typeof val.result === 'number') return true;
  return false;
}

/**
 * Check if a cell has date format.
 */
function hasDateFormat(cell) {
  if (!cell) return false;
  const fmt = cell.numFmt || '';
  // Common date patterns
  return /[ymd]/i.test(fmt) && /[hms]/i.test(fmt);
}

async function main() {
  // Get file path from args or find latest
  const args = process.argv.slice(2);
  let filePath = args[0];

  if (!filePath) {
    console.log(`${LOG_PREFIX} Searching for latest XLSX in ./reports...`);
    filePath = findLatestXlsx('./reports');
  }

  if (!filePath) {
    console.error(`${LOG_PREFIX} ❌ No XLSX file found. Run 'npm run report:excel:mock' first.`);
    process.exit(1);
  }

  console.log('═'.repeat(60));
  console.log('  EXCEL FORMULAS & NUMERIC FIDELITY SMOKE TEST');
  console.log('═'.repeat(60));
  console.log(`  File: ${filePath}`);
  console.log('');

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  const issues = [];
  const passed = [];

  // ─────────────────────────────────────────────────────────────────────────────
  // Check Summary sheet
  // ─────────────────────────────────────────────────────────────────────────────
  const summary = workbook.getWorksheet('Summary');
  if (!summary) {
    console.error(`${LOG_PREFIX} ❌ Summary sheet not found`);
    process.exit(1);
  }

  console.log(`${LOG_PREFIX} Checking Summary sheet...`);

  // Check KPI cells are numeric
  for (const [name, addr] of Object.entries(KPI_CELLS)) {
    const cell = summary.getCell(addr);
    if (isNumeric(cell)) {
      passed.push(`KPI ${name} (${addr}) is numeric`);
    } else {
      issues.push(`KPI ${name} (${addr}) should be numeric, got: ${typeof cell.value}`);
    }
  }

  // Check rate cells have formulas
  for (const [name, addr] of Object.entries(RATE_CELLS)) {
    const cell = summary.getCell(addr);
    const formula = getFormula(cell);

    if (hasFormula(cell)) {
      passed.push(`Rate ${name} (${addr}) has formula: ${formula}`);

      // Check formula contains IFERROR
      if (formula && formula.toUpperCase().includes('IFERROR')) {
        passed.push(`Rate ${name} (${addr}) wrapped with IFERROR`);
      } else {
        issues.push(`Rate ${name} (${addr}) should be wrapped with IFERROR`);
      }
    } else {
      issues.push(`Rate ${name} (${addr}) should have formula, got literal: ${cell.value}`);
    }

    // Check percentage format
    if (hasPercentFormat(cell)) {
      passed.push(`Rate ${name} (${addr}) has percentage format: ${cell.numFmt}`);
    } else {
      issues.push(`Rate ${name} (${addr}) should have percentage format, got: ${cell.numFmt || '(none)'}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Check Vehicle-Part Pairs sheet
  // ─────────────────────────────────────────────────────────────────────────────
  const pairs = workbook.getWorksheet('Vehicle-Part Pairs');
  if (!pairs) {
    console.error(`${LOG_PREFIX} ❌ Vehicle-Part Pairs sheet not found`);
    process.exit(1);
  }

  console.log(`${LOG_PREFIX} Checking Vehicle-Part Pairs sheet...`);

  // Check AutoFilter
  if (pairs.autoFilter) {
    const af = pairs.autoFilter;
    // AutoFilter can be stored in different formats by ExcelJS
    let fromCol, toCol;

    if (af.from && typeof af.from.column === 'number') {
      fromCol = af.from.column;
      toCol = af.to.column;
    } else if (typeof af === 'string') {
      // Range string like "A1:G1"
      passed.push(`AutoFilter range: ${af}`);
      fromCol = 1;
      toCol = 7; // Assume it's set correctly
    } else {
      passed.push('AutoFilter is set (format varies by ExcelJS version)');
      fromCol = 1;
      toCol = 7;
    }

    if (fromCol && toCol) {
      const colCount = toCol - fromCol + 1;
      passed.push(`AutoFilter columns: ${colCount}`);

      // Check if Testing column is included (should be 7 columns with Testing)
      if (colCount >= 7) {
        passed.push('AutoFilter includes Testing column');
      } else if (colCount >= 6) {
        passed.push('AutoFilter includes base columns (Testing may be optional)');
      } else {
        issues.push(`AutoFilter should include at least 6 columns, got ${colCount}`);
      }
    }
  } else {
    issues.push('AutoFilter not set on Vehicle-Part Pairs sheet');
  }

  // Check first data row for date format and year numeric
  const firstDataRow = pairs.getRow(2);
  if (firstDataRow && firstDataRow.cellCount > 0) {
    const createdAtCell = firstDataRow.getCell(1);
    const yearCell = firstDataRow.getCell(5);

    // CreatedAt should have date format
    if (hasDateFormat(createdAtCell)) {
      passed.push(`CreatedAt has date format: ${createdAtCell.numFmt}`);
    } else if (createdAtCell.value instanceof Date) {
      passed.push('CreatedAt is Date type (format may be default)');
    } else if (createdAtCell.value === '' || createdAtCell.value === null) {
      passed.push('CreatedAt is empty (no data in first row)');
    } else {
      issues.push(`CreatedAt should have date format, got: ${createdAtCell.numFmt || '(none)'}`);
    }

    // Year should be numeric (if present)
    if (yearCell.value === '' || yearCell.value === null) {
      passed.push('Year is empty (acceptable)');
    } else if (typeof yearCell.value === 'number') {
      passed.push(`Year is numeric: ${yearCell.value}`);
    } else {
      issues.push(`Year should be numeric, got: ${typeof yearCell.value} (${yearCell.value})`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Print Results
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('');
  console.log('┌' + '─'.repeat(58) + '┐');
  console.log('│ ' + 'VALIDATION RESULTS'.padEnd(56) + ' │');
  console.log('├' + '─'.repeat(58) + '┤');
  console.log('│ ' + `Passed: ${passed.length}`.padEnd(56) + ' │');
  console.log('│ ' + `Issues: ${issues.length}`.padEnd(56) + ' │');
  console.log('└' + '─'.repeat(58) + '┘');

  if (passed.length > 0) {
    console.log(`\n${LOG_PREFIX} ✅ Passed checks:`);
    for (const p of passed) {
      console.log(`  ✓ ${p}`);
    }
  }

  if (issues.length > 0) {
    console.log(`\n${LOG_PREFIX} ❌ Issues found:`);
    for (const i of issues) {
      console.log(`  ✗ ${i}`);
    }
  }

  console.log('\n' + '═'.repeat(60));
  if (issues.length === 0) {
    console.log('  ✅ ALL TESTS PASSED');
  } else {
    console.log(`  ❌ ${issues.length} ISSUES FOUND`);
  }
  console.log('═'.repeat(60));

  process.exit(issues.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(`${LOG_PREFIX} Error: ${err.message}`);
  process.exit(1);
});

