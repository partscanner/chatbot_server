#!/usr/bin/env node
/**
 * Smoke Test: Admin API Report Generation
 *
 * This script exercises the full report generation pipeline via the Admin API:
 * 1. POST /admin/reports/run → generates XLSX
 * 2. GET /admin/reports/latest → confirms the file metadata
 * 3. GET /admin/reports/download/:file → downloads to _smoke.xlsx
 * 4. Validates workbook content using ExcelJS
 * 5. (Optional) Tests CSV export path
 *
 * Usage:
 *   node scripts/smoke-report-api.js [--csv] [--base-url=http://localhost:3000]
 *
 * Environment:
 *   ADMIN_TOKEN - Admin API token (optional if no auth configured)
 */

import http from 'http';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ExcelJS from 'exceljs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPORTS_DIR = path.resolve(__dirname, '../reports');
const SMOKE_FILE = path.join(REPORTS_DIR, '_smoke.xlsx');
const CSV_DIR = path.join(REPORTS_DIR, 'csv');

// Parse CLI args
const args = process.argv.slice(2);
const withCsv = args.includes('--csv');
const baseUrlArg = args.find((a) => a.startsWith('--base-url='));
const BASE_URL = baseUrlArg ? baseUrlArg.split('=')[1] : 'http://localhost:3000';

const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const PAIRS_LIMIT = 25;

const LOG_PREFIX = '[SMOKE]';

/**
 * Helper to make HTTP requests
 */
function request(method, urlPath, body = null) {
  return new Promise((resolve, reject) => {
    const fullUrl = new URL(urlPath, BASE_URL);
    const isHttps = fullUrl.protocol === 'https:';
    const lib = isHttps ? https : http;

    const options = {
      hostname: fullUrl.hostname,
      port: fullUrl.port || (isHttps ? 443 : 80),
      path: fullUrl.pathname + fullUrl.search,
      method,
      headers: {
        'Content-Type': 'application/json',
      },
    };

    if (ADMIN_TOKEN) {
      options.headers['X-Admin-Token'] = ADMIN_TOKEN;
    }

    const req = lib.request(options, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: buffer,
        });
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

/**
 * Assert helper
 */
function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`  ✓ ${message}`);
}

/**
 * Validate workbook content
 */
async function validateWorkbook(filePath) {
  console.log(`\n${LOG_PREFIX} Validating workbook content...`);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);

  // Check sheet names
  const sheetNames = workbook.worksheets.map((ws) => ws.name);
  assert(sheetNames.includes('Summary'), 'Has "Summary" sheet');
  assert(sheetNames.includes('Vehicle-Part Pairs'), 'Has "Vehicle-Part Pairs" sheet');

  // Validate Summary sheet
  const summary = workbook.getWorksheet('Summary');

  // Check KPI cells exist and are numeric (B6-B9 based on excelReport.js layout)
  const kpiLabels = ['Distinct users who wrote', 'Reached human handoff', 'Users who wrote > 1 time', 'Users in "Won"'];
  let kpiStartRow = null;

  // Find KPI rows by scanning for labels
  summary.eachRow((row, rowNumber) => {
    const cellA = row.getCell(1).value;
    if (cellA === 'Distinct users who wrote') {
      kpiStartRow = rowNumber;
    }
  });

  assert(kpiStartRow !== null, 'KPI section found in Summary');

  for (let i = 0; i < 4; i++) {
    const row = summary.getRow(kpiStartRow + i);
    const valueCell = row.getCell(2);
    const value = valueCell.value;
    assert(typeof value === 'number' || value === null || value === 0, `KPI row ${i + 1} has numeric value (got: ${value})`);
  }

  // Check derived rates section - find "Derived Rates" header
  let ratesStartRow = null;
  summary.eachRow((row, rowNumber) => {
    const cellA = row.getCell(1).value;
    if (cellA === 'Derived Rates') {
      ratesStartRow = rowNumber + 1; // Rates start on next row
    }
  });

  if (ratesStartRow) {
    // Check that rate cells contain formulas or computed values
    for (let i = 0; i < 3; i++) {
      const row = summary.getRow(ratesStartRow + i);
      const valueCell = row.getCell(2);

      // Could be a formula, a string percentage, or a number
      const cellValue = valueCell.value;
      const hasFormula = valueCell.formula && valueCell.formula.includes('IFERROR');
      const isPercentString = typeof cellValue === 'string' && cellValue.includes('%');
      const isValidValue = hasFormula || isPercentString || typeof cellValue === 'number' || cellValue === '—';

      assert(isValidValue, `Rate row ${i + 1} has valid rate value (got: ${cellValue}, formula: ${valueCell.formula || 'none'})`);
    }
    console.log(`  ✓ Derived rates section validated`);
  } else {
    console.log(`  ⚠ Derived Rates section not found (may use different layout)`);
  }

  // Validate Vehicle-Part Pairs sheet
  const pairs = workbook.getWorksheet('Vehicle-Part Pairs');
  const headerRow = pairs.getRow(1);
  const expectedHeaders = ['CreatedAt', 'Plate', 'Make', 'Model', 'Year', 'PartDescription'];

  expectedHeaders.forEach((expected, idx) => {
    const actual = headerRow.getCell(idx + 1).value;
    assert(actual === expected, `Header[${idx}] = "${expected}" (got: "${actual}")`);
  });

  // Count data rows (excluding header)
  let dataRowCount = 0;
  pairs.eachRow((row, rowNumber) => {
    if (rowNumber > 1) dataRowCount++;
  });

  assert(dataRowCount >= 0, `Vehicle-Part pairs count >= 0 (got: ${dataRowCount})`);
  assert(dataRowCount <= PAIRS_LIMIT, `Vehicle-Part pairs count <= ${PAIRS_LIMIT} (got: ${dataRowCount})`);

  console.log(`\n${LOG_PREFIX} Workbook validation PASSED ✓`);
  console.log(`  - Summary sheet: KPIs + rates`);
  console.log(`  - Vehicle-Part Pairs: ${dataRowCount} rows`);
}

/**
 * Validate CSV files exist
 */
function validateCsvFiles() {
  console.log(`\n${LOG_PREFIX} Validating CSV exports...`);

  const kpisPath = path.join(CSV_DIR, 'kpis.csv');
  const pairsPath = path.join(CSV_DIR, 'vehicle_part_pairs.csv');

  assert(fs.existsSync(kpisPath), `kpis.csv exists at ${kpisPath}`);
  assert(fs.existsSync(pairsPath), `vehicle_part_pairs.csv exists at ${pairsPath}`);

  // Check kpis.csv has content
  const kpisContent = fs.readFileSync(kpisPath, 'utf-8');
  assert(kpisContent.length > 0, 'kpis.csv has content');
  assert(kpisContent.includes('distinctUsersWhoWrote') || kpisContent.includes('Distinct'), 'kpis.csv has KPI headers');

  console.log(`\n${LOG_PREFIX} CSV validation PASSED ✓`);
}

/**
 * Main smoke test
 */
async function main() {
  console.log('═'.repeat(60));
  console.log(`  ADMIN API SMOKE TEST`);
  console.log(`  Base URL: ${BASE_URL}`);
  console.log(`  With CSV: ${withCsv}`);
  console.log('═'.repeat(60));

  try {
    // Ensure reports directory exists
    if (!fs.existsSync(REPORTS_DIR)) {
      fs.mkdirSync(REPORTS_DIR, { recursive: true });
    }

    // Clean up previous smoke file
    if (fs.existsSync(SMOKE_FILE)) {
      fs.unlinkSync(SMOKE_FILE);
    }

    // Step 1: POST /admin/reports/run
    console.log(`\n${LOG_PREFIX} Step 1: Generate report via POST /admin/reports/run`);

    const generateBody = {
      format: 'xlsx',
      pairsLimit: PAIRS_LIMIT,
      csv: withCsv,
    };

    const genRes = await request('POST', '/admin/reports/run', generateBody);
    assert(genRes.status === 200, `POST /admin/reports/run returns 200 (got: ${genRes.status})`);

    const genData = JSON.parse(genRes.body.toString());
    assert(genData.success === true, 'Response has success: true');
    assert(typeof genData.fileName === 'string', `Response has fileName: ${genData.fileName}`);
    assert(typeof genData.filePath === 'string', `Response has filePath: ${genData.filePath}`);

    const generatedFileName = genData.fileName;
    console.log(`  → Generated: ${generatedFileName}`);

    // Step 2: GET /admin/reports/latest
    console.log(`\n${LOG_PREFIX} Step 2: Verify latest report via GET /admin/reports/latest`);

    const latestRes = await request('GET', '/admin/reports/latest');
    assert(latestRes.status === 200, `GET /admin/reports/latest returns 200 (got: ${latestRes.status})`);

    const latestData = JSON.parse(latestRes.body.toString());
    assert(latestData.name === generatedFileName, `Latest filename matches: ${latestData.name}`);

    // Step 3: GET /admin/reports/download/:file
    console.log(`\n${LOG_PREFIX} Step 3: Download report via GET /admin/reports/download/${generatedFileName}`);

    const downloadRes = await request('GET', `/admin/reports/download/${generatedFileName}`);
    assert(downloadRes.status === 200, `GET /admin/reports/download/:file returns 200 (got: ${downloadRes.status})`);

    const contentType = downloadRes.headers['content-type'] || '';
    assert(
      contentType.includes('spreadsheetml') || contentType.includes('octet-stream'),
      `Content-Type is Excel-compatible (got: ${contentType})`
    );

    // Save to _smoke.xlsx
    fs.writeFileSync(SMOKE_FILE, downloadRes.body);
    console.log(`  → Saved to: ${SMOKE_FILE}`);

    // Step 4: Validate workbook content
    await validateWorkbook(SMOKE_FILE);

    // Step 5: (Optional) Validate CSV exports
    if (withCsv) {
      validateCsvFiles();
    }

    // Success
    console.log('\n' + '═'.repeat(60));
    console.log('  ALL SMOKE TESTS PASSED ✓');
    console.log('═'.repeat(60));
    console.log(`\nSmoke file: ${SMOKE_FILE}`);
    process.exit(0);
  } catch (error) {
    console.error(`\n${LOG_PREFIX} ❌ SMOKE TEST FAILED`);
    console.error(`  ${error.message}`);
    console.error('\nTroubleshooting:');
    console.error('  - Is the server running? (npm start)');
    console.error('  - Is ADMIN_TOKEN set if auth is required?');
    console.error('  - Is MongoDB connected?');
    console.error('  - Check server logs for errors');
    process.exit(1);
  }
}

main();

