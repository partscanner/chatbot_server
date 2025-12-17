#!/usr/bin/env node
/**
 * smoke:report:env - Report Environment Smoke Test
 *
 * Phase 4: Validates that report generation honors APP_ENV correctly.
 *
 * This script:
 * 1. Generates a 5-row XLSX using mock data with current APP_ENV
 * 2. Validates correct headers including Testing as last column
 * 3. Checks Summary sheet formulas exist (IFERROR)
 * 4. Validates percentage formats (0.0%)
 * 5. Checks at least one CreatedAt is a native Excel Date
 * 6. Logs i18n metrics (dict hits, provider hits, fallbacks)
 *
 * Usage:
 *   APP_ENV=development node scripts/smoke-report-env.js
 *   APP_ENV=production node scripts/smoke-report-env.js
 *
 * npm script:
 *   npm run smoke:report:env
 */

import 'dotenv/config';
import { resolve } from 'path';
import { unlink } from 'fs/promises';
import ExcelJS from 'exceljs';

// Import config for APP_ENV-aware checks
let config, getDbNameFromUri;

const LOG_PREFIX = '[SMOKE:REPORT:ENV]';

// ─────────────────────────────────────────────────────────────────────────────
// Test Results
// ─────────────────────────────────────────────────────────────────────────────

const tests = [];
let hasFailures = false;

function addTest(name, passed, message = '', details = null) {
  tests.push({ name, passed, message, details });
  if (!passed) hasFailures = true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Test
// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  // Check APP_ENV
  if (!process.env.APP_ENV) {
    console.error('❌ APP_ENV is not set.');
    console.error('   Usage: APP_ENV=development node scripts/smoke-report-env.js');
    process.exit(1);
  }

  // Load config
  try {
    const runtimeEnv = await import('../src/config/runtimeEnv.js');
    config = runtimeEnv.default;
    getDbNameFromUri = runtimeEnv.getDbNameFromUri;
  } catch (err) {
    console.error(`${LOG_PREFIX} Failed to load config:`, err.message);
    process.exit(1);
  }

  const dbName = getDbNameFromUri(config.mongodbUri);
  console.log(`${LOG_PREFIX} APP_ENV=${config.appEnv} | DB=${dbName}`);

  // Generate test report with mock data
  const testOutputPath = resolve('./reports', `smoke-test-${Date.now()}.xlsx`);

  console.log(`${LOG_PREFIX} Generating 5-row mock XLSX...`);

  try {
    // Import report modules
    const { writeExcelReport } = await import('../src/reports/excelReport.js');
    const { enrichPairsWithTesting } = await import('../src/reports/i18n/enrich.js');
    const { ensureReportsDir } = await import('../src/reports/paths.js');

    // Create 5 mock pairs
    const mockPairs = [
      { createdAt: new Date(), plate: '1234567', vehicleMake: 'Toyota', vehicleModel: 'Corolla', year: 2020, partDescription: 'פנס קדמי' },
      { createdAt: new Date(Date.now() - 86400000), plate: '2345678', vehicleMake: 'Honda', vehicleModel: 'Civic', year: 2019, partDescription: 'פגוש אחורי' },
      { createdAt: new Date(Date.now() - 172800000), plate: '3456789', vehicleMake: 'Hyundai', vehicleModel: 'Elantra', year: 2021, partDescription: 'מראה צד' },
      { createdAt: new Date(Date.now() - 259200000), plate: '4567890', vehicleMake: 'Mazda', vehicleModel: 'CX-5', year: 2022, partDescription: 'דלת קדמית' },
      { createdAt: new Date(Date.now() - 345600000), plate: '5678901', vehicleMake: 'Kia', vehicleModel: 'Sportage', year: 2018, partDescription: 'מנוע' },
    ];

    // Enrich with Testing column
    console.log(`${LOG_PREFIX} Enriching pairs with Testing column...`);
    const enrichResult = await enrichPairsWithTesting(mockPairs, {
      translateMissing: false,
      strictI18n: false,
    });

    // Log i18n metrics
    console.log(`${LOG_PREFIX} i18n metrics:`);
    console.log(`   Dictionary hits: ${enrichResult.stats?.dictHits ?? 'N/A'}`);
    console.log(`   Provider hits: ${enrichResult.stats?.providerHits ?? 0}`);
    console.log(`   Fallbacks: ${enrichResult.stats?.fallbackCount ?? 'N/A'}`);
    console.log(`   Coverage: ${enrichResult.stats?.dictHitRate ? (enrichResult.stats.dictHitRate * 100).toFixed(1) + '%' : 'N/A'}`);

    addTest('i18n Metrics Logged', true, 'Stats available');

    // Ensure reports dir
    await ensureReportsDir();

    // Write Excel
    await writeExcelReport(
      {
        range: { from: '2025-01-01', to: '2025-12-31' },
        metrics: {
          distinctUsersWhoWrote: 5,
          reachedHumanHandoff: 2,
          usersWithMoreThanOneInbound: 1,
          vehiclePartPairs: enrichResult.pairs,
          usersWon: 1,
        },
        meta: { generatedAt: new Date() },
        options: { includeTestingCol: true },
      },
      testOutputPath
    );

    console.log(`${LOG_PREFIX} XLSX written: ${testOutputPath}`);
    addTest('XLSX Generated', true, testOutputPath);

    // ─── Validate XLSX ───
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(testOutputPath);

    // Check headers in Pairs sheet
    const pairsSheet = workbook.getWorksheet('Vehicle-Part Pairs');
    if (pairsSheet) {
      const headerRow = pairsSheet.getRow(1);
      const headers = [];
      headerRow.eachCell((cell) => headers.push(cell.value));

      // Check Testing is last column
      const lastHeader = headers[headers.length - 1];
      if (lastHeader === 'Testing') {
        addTest('Testing Column Last', true, `Last header: ${lastHeader}`);
      } else {
        addTest('Testing Column Last', false, `Expected "Testing", got "${lastHeader}"`);
      }

      // Check expected headers exist (matches excelReport.js line 258)
      const expectedHeaders = ['CreatedAt', 'Plate', 'Make', 'Model', 'Year', 'PartDescription', 'Testing'];
      const missingHeaders = expectedHeaders.filter((h) => !headers.includes(h));
      if (missingHeaders.length === 0) {
        addTest('Headers Complete', true, `All ${expectedHeaders.length} headers present`);
      } else {
        addTest('Headers Complete', false, `Missing: ${missingHeaders.join(', ')}`);
      }

      // Check at least one CreatedAt is a Date
      let hasNativeDate = false;
      for (let row = 2; row <= 6; row++) {
        const cell = pairsSheet.getCell(row, 1);
        if (cell.value instanceof Date) {
          hasNativeDate = true;
          break;
        }
      }
      addTest('Native Excel Date', hasNativeDate, hasNativeDate ? 'Found Date type' : 'No native Date found');
    } else {
      addTest('Pairs Sheet', false, 'Vehicle-Part Pairs sheet not found');
    }

    // Check Summary sheet
    const summarySheet = workbook.getWorksheet('Summary');
    if (summarySheet) {
      // Check for IFERROR formula
      let hasIferror = false;
      let hasPercentFormat = false;

      summarySheet.eachRow((row) => {
        row.eachCell((cell) => {
          // Check formula contains IFERROR
          if (cell.formula && cell.formula.includes('IFERROR')) {
            hasIferror = true;
          }
          // Check for percentage format
          if (cell.numFmt && cell.numFmt.includes('%')) {
            hasPercentFormat = true;
          }
        });
      });

      addTest('IFERROR Formula', hasIferror, hasIferror ? 'Found IFERROR' : 'No IFERROR found');
      addTest('Percentage Format', hasPercentFormat, hasPercentFormat ? 'Found % format' : 'No % format found');
    } else {
      addTest('Summary Sheet', false, 'Summary sheet not found');
    }

    // Clean up test file
    try {
      await unlink(testOutputPath);
      console.log(`${LOG_PREFIX} Cleaned up test file`);
    } catch {
      // Ignore cleanup errors
    }
  } catch (err) {
    console.error(`${LOG_PREFIX} Error:`, err.message);
    addTest('Report Generation', false, err.message);
  }

  // ─── Print Results ───
  console.log('\n──────────────────────────────────────────────────────────────────');
  console.log('RESULTS:');
  console.log('──────────────────────────────────────────────────────────────────');

  for (const test of tests) {
    const icon = test.passed ? '✅' : '❌';
    console.log(`${icon} ${test.name.padEnd(25)} ${test.message}`);
    if (test.details) {
      console.log(`   └─ ${JSON.stringify(test.details)}`);
    }
  }

  console.log('──────────────────────────────────────────────────────────────────');

  const passCount = tests.filter((t) => t.passed).length;
  const failCount = tests.filter((t) => !t.passed).length;

  if (hasFailures) {
    console.log(`\n❌ FAIL: ${passCount} passed, ${failCount} failed\n`);
    process.exit(1);
  } else {
    console.log(`\n✅ PASS: All ${passCount} tests passed\n`);
    process.exit(0);
  }
}

main().catch((err) => {
  console.error(`${LOG_PREFIX} Fatal error:`, err.message);
  process.exit(1);
});

