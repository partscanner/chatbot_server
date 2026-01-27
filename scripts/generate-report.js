#!/usr/bin/env node
/**
 * Report Generation CLI (JavaScript)
 *
 * Generates operational reports in JSON or Excel format.
 *
 * Usage:
 *   APP_ENV=development node scripts/generate-report.js --format=xlsx --from=2025-01-01 --to=2025-12-31
 *   APP_ENV=production node scripts/generate-report.js --format=json
 *   APP_ENV=development node scripts/generate-report.js --mock --format=xlsx
 *   APP_ENV=production node scripts/generate-report.js --activity  (48h activity report)
 *   APP_ENV=production node scripts/generate-report.js --activity --from=2026-01-24 --to=2026-01-26
 *
 * Note: APP_ENV is required. The script uses per-environment database credentials.
 */

import 'dotenv/config';
import { resolve, join } from 'path';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import mongoose from 'mongoose';

// Import config for APP_ENV-aware database selection
// Note: This import will fail fast if APP_ENV is missing
import config, { getDbNameFromUri } from '../src/config/runtimeEnv.js';

import { gatherAllMetrics as gatherRealMetrics } from '../src/reports/repository.js';
import { writeExcelReport } from '../src/reports/excelReport.js';
import { writeCsvExports } from '../src/reports/csvExport.js';
import {
  reportFileName,
  reportOutDir,
  ensureReportsDir,
} from '../src/reports/paths.js';
import { enrichPairsWithTesting } from '../src/reports/i18n/enrich.js';
import { gatherActivityReportData } from '../src/reports/activityRepository.js';
import { writeActivityReport } from '../src/reports/activityExcel.js';

const LOG_PREFIX = '[REPORT]';

/**
 * Connect to MongoDB using APP_ENV-specific URI
 */
async function connectMongo() {
  const uri = config.mongodbUri;
  if (!uri) {
    throw new Error(`MONGODB_URI_${config.appEnv.toUpperCase()} environment variable is required`);
  }

  const dbName = getDbNameFromUri(uri);
  console.error(`${LOG_PREFIX} Connecting to DB: ${dbName} (APP_ENV=${config.appEnv})`);

  await mongoose.connect(uri);
  console.error(`${LOG_PREFIX} DB Connected: ${dbName}`);
}

/**
 * Generate mock metrics for testing
 */
function generateMockMetrics(params = {}) {
  const { limit = 2000 } = params;

  // Generate mock vehicle-part pairs
  const makes = ['Toyota', 'Honda', 'Hyundai', 'Kia', 'Mazda', 'Nissan'];
  const models = ['Corolla', 'Civic', 'Elantra', 'Sportage', 'CX-5', 'Altima'];
  const parts = ['פנס קדמי', 'פגוש אחורי', 'מראה צד', 'דלת קדמית', 'מנוע'];

  const pairsCount = Math.min(limit, Math.floor(300 + Math.random() * 500));
  const vehiclePartPairs = [];

  for (let i = 0; i < pairsCount; i++) {
    const make = makes[Math.floor(Math.random() * makes.length)];
    const model = models[Math.floor(Math.random() * models.length)];
    const part = parts[Math.floor(Math.random() * parts.length)];
    const year = 2010 + Math.floor(Math.random() * 15);
    const plate = String(1000000 + Math.floor(Math.random() * 9000000));

    vehiclePartPairs.push({
      createdAt: new Date(Date.now() - Math.random() * 60 * 24 * 60 * 60 * 1000),
      plate,
      vehicleMake: make,
      vehicleModel: model,
      year,
      partDescription: part,
    });
  }

  // Sort by createdAt descending
  vehiclePartPairs.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const distinctUsers = Math.floor(120 + Math.random() * 130);
  const handoffRatio = 0.4 + Math.random() * 0.25;
  const repeatRatio = 0.2 + Math.random() * 0.15;
  const wonRatio = 0.1 + Math.random() * 0.1;

  return {
    distinctUsersWhoWrote: distinctUsers,
    reachedHumanHandoff: Math.floor(distinctUsers * handoffRatio),
    usersWithMoreThanOneInbound: Math.floor(distinctUsers * repeatRatio),
    usersWon: Math.floor(distinctUsers * handoffRatio * wonRatio),
    vehiclePartPairs,
  };
}

async function main() {
  // Log environment info
  console.error(`${LOG_PREFIX} APP_ENV=${config.appEnv} | NodeEnv=${config.nodeEnv}`);

  const argv = await yargs(hideBin(process.argv))
    .option('from', {
      type: 'string',
      description: 'Start date (YYYY-MM-DD)',
    })
    .option('to', {
      type: 'string',
      description: 'End date (YYYY-MM-DD)',
    })
    .option('dry', {
      type: 'boolean',
      default: false,
      description: 'Dry run - connect but skip report generation',
    })
    .option('dateField', {
      type: 'string',
      choices: ['createdAt', 'updatedAt'],
      default: 'updatedAt',
      description: 'Date field to use for "won" status filtering',
    })
    .option('format', {
      type: 'string',
      choices: ['json', 'xlsx'],
      default: 'json',
      description: 'Output format: json or xlsx',
    })
    .option('out', {
      type: 'string',
      description: 'Output file path (for xlsx format)',
    })
    .option('pairsLimit', {
      type: 'number',
      default: 2000,
      description: 'Maximum number of vehicle-part pairs to include',
    })
    .option('mock', {
      type: 'boolean',
      default: false,
      description: 'Use mock data instead of real database',
    })
    .option('csv', {
      type: 'boolean',
      default: false,
      description: 'Also export CSV files (kpis.csv, vehicle_part_pairs.csv)',
    })
    .option('csvDir', {
      type: 'string',
      default: './reports/csv',
      description: 'Directory for CSV exports',
    })
    .option('testing-col', {
      type: 'boolean',
      default: true,
      description: 'Include Testing column (normalized Make/Model/Year/Part)',
    })
    .option('translate-missing', {
      type: 'boolean',
      default: false,
      description: 'Use translation provider for terms not in dictionary (requires TRANSLATE_PROVIDER=google)',
    })
    .option('strict-i18n', {
      type: 'boolean',
      default: false,
      description: 'Fail with exit code 1 if i18n coverage gates are not met',
    })
    .option('activity', {
      type: 'boolean',
      default: false,
      description: 'Generate 48h activity report (Studio flow only) instead of standard report',
    })
    .help()
    .alias('help', 'h')
    .parseAsync();

  const { from, to, dry, dateField, format, out, pairsLimit, mock, csv, csvDir, activity } = argv;
  const testingCol = argv['testing-col'];
  const translateMissing = argv['translate-missing'];
  const strictI18n = argv['strict-i18n'];

  // Log received range (to stderr to not pollute JSON output)
  if (from || to) {
    console.error(`${LOG_PREFIX} Date range: ${from ?? '(start)'} → ${to ?? '(end)'}`);
  } else {
    console.error(`${LOG_PREFIX} No date range specified`);
  }

  // Handle activity report (separate flow)
  if (activity) {
    // Connect to MongoDB
    await connectMongo();

    // Dry run check
    if (dry) {
      console.error(`${LOG_PREFIX} DRY RUN OK (activity report mode)`);
      await mongoose.disconnect();
      process.exit(0);
    }

    console.error(`${LOG_PREFIX} Generating 48h activity report (Studio flow only)...`);
    
    // Gather activity data
    const activityData = await gatherActivityReportData({ from, to });
    
    console.error(`${LOG_PREFIX} Found ${activityData.records.length} records`);
    console.error(`${LOG_PREFIX} Unique phones: ${activityData.stats.totalPhones}`);
    
    // Ensure reports directory exists
    await ensureReportsDir();
    
    // Generate filename
    const timestamp = new Date().toISOString().split('T')[0];
    const defaultFilename = `activity-report-48h-${timestamp}.xlsx`;
    const outPath = out ?? join(reportOutDir(), defaultFilename);
    const absolutePath = resolve(outPath);
    
    // Write Excel report
    await writeActivityReport(activityData, absolutePath);
    
    console.error(`${LOG_PREFIX} Activity report written: ${absolutePath}`);
    
    // Disconnect
    await mongoose.disconnect();
    
    process.exit(0);
  }

  // Mock mode or real DB (standard report)
  let metrics;
  if (mock) {
    console.error(`${LOG_PREFIX} Using mock data`);
    metrics = generateMockMetrics({ limit: pairsLimit });
  } else {
    // Connect to MongoDB
    await connectMongo();

    // Dry run check
    if (dry) {
      console.error(`${LOG_PREFIX} DRY RUN OK`);
      await mongoose.disconnect();
      process.exit(0);
    }

    // Gather all metrics from real DB
    metrics = await gatherRealMetrics({ from, to, dateField });

    // Apply pairs limit
    if (metrics.vehiclePartPairs.length > pairsLimit) {
      metrics.vehiclePartPairs = metrics.vehiclePartPairs.slice(0, pairsLimit);
    }
  }

  // Enrich pairs with Testing column if enabled
  if (testingCol) {
    console.error(`${LOG_PREFIX} Enriching pairs with Testing column...`);
    if (translateMissing) {
      console.error(`${LOG_PREFIX} Provider translation enabled (TRANSLATE_PROVIDER=${config.i18n.translateProvider})`);
    }
    const enrichResult = await enrichPairsWithTesting(metrics.vehiclePartPairs, {
      translateMissing,
      strictI18n,
    });
    metrics.vehiclePartPairs = enrichResult.pairs;

    // Check coverage gates in strict mode
    if (strictI18n && !enrichResult.coveragePassed) {
      console.error(`${LOG_PREFIX} Aborting due to --strict-i18n`);
      process.exit(1);
    }
  }

  // Ensure reports directory exists
  await ensureReportsDir();

  // CSV export if requested
  if (csv) {
    const csvAbsDir = resolve(csvDir);
    const { kpisPath, pairsPath } = await writeCsvExports(
      {
        distinctUsersWhoWrote: metrics.distinctUsersWhoWrote,
        reachedHumanHandoff: metrics.reachedHumanHandoff,
        usersWithMoreThanOneInbound: metrics.usersWithMoreThanOneInbound,
        usersWon: metrics.usersWon,
        vehiclePartPairs: metrics.vehiclePartPairs,
      },
      csvAbsDir,
      { includeTestingCol: testingCol }
    );
    console.error(`${LOG_PREFIX} CSV written: ${kpisPath}`);
    console.error(`${LOG_PREFIX} CSV written: ${pairsPath}`);
  }

  // Output based on format
  if (format === 'xlsx') {
    // Use provided path or generate default
    const outPath = out ?? join(reportOutDir(), reportFileName());
    const absolutePath = resolve(outPath);

    // Write Excel report
    await writeExcelReport(
      {
        range: { from, to },
        metrics: {
          distinctUsersWhoWrote: metrics.distinctUsersWhoWrote,
          reachedHumanHandoff: metrics.reachedHumanHandoff,
          usersWithMoreThanOneInbound: metrics.usersWithMoreThanOneInbound,
          vehiclePartPairs: metrics.vehiclePartPairs,
          usersWon: metrics.usersWon,
        },
        meta: { generatedAt: new Date() },
        options: { includeTestingCol: testingCol },
      },
      absolutePath
    );

    console.error(`${LOG_PREFIX} Excel written: ${absolutePath}`);
  } else {
    // JSON output (default)
    const output = {
      ok: true,
      metrics: {
        distinctUsersWhoWrote: metrics.distinctUsersWhoWrote,
        reachedHumanHandoff: metrics.reachedHumanHandoff,
        usersWithMoreThanOneInbound: metrics.usersWithMoreThanOneInbound,
        vehiclePartPairs: metrics.vehiclePartPairs,
        usersWon: metrics.usersWon,
      },
    };

    console.log(JSON.stringify(output, null, 2));
  }

  // Disconnect if connected
  if (!mock && mongoose.connection.readyState === 1) {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(`${LOG_PREFIX} Error: ${err.message}`);
  process.exitCode = 1;
});
