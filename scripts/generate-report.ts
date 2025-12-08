#!/usr/bin/env tsx
import 'dotenv/config';
import { resolve, join } from 'path';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { connectMongo } from '../src/db/conn.js';
import { gatherAllMetrics as gatherRealMetrics } from '../src/reports/repository.js';
import { gatherAllMetrics as gatherMockMetrics } from '../src/reports/mockRepository.js';
import { writeExcelReport } from '../src/reports/excelReport.js';
import { writeCsvExports } from '../src/reports/csvExport.js';
import {
  reportFileName,
  reportOutDir,
  ensureReportsDir,
} from '../src/reports/paths.js';

interface ReportArgs {
  from?: string;
  to?: string;
  dry: boolean;
  dateField: 'createdAt' | 'updatedAt';
  format: 'json' | 'xlsx';
  out?: string;
  pairsLimit: number;
  mock: boolean;
  csv: boolean;
  csvDir: string;
}

async function main(): Promise<void> {
  const argv = (await yargs(hideBin(process.argv))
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
      choices: ['createdAt', 'updatedAt'] as const,
      default: 'updatedAt',
      description: 'Date field to use for "won" status filtering',
    })
    .option('format', {
      type: 'string',
      choices: ['json', 'xlsx'] as const,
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
    .help()
    .alias('help', 'h')
    .parseAsync()) as ReportArgs;

  const { from, to, dry, dateField, format, out, pairsLimit, mock, csv, csvDir } = argv;

  // Log received range (to stderr to not pollute JSON output)
  if (from || to) {
    console.error(`[REPORT] Date range: ${from ?? '(start)'} → ${to ?? '(end)'}`);
  } else {
    console.error('[REPORT] No date range specified');
  }

  // Mock mode or real DB
  let metrics;
  if (mock) {
    console.error('[REPORT] Using mock data');
    metrics = await gatherMockMetrics({ from, to, limit: pairsLimit });
  } else {
    // Connect to MongoDB
    await connectMongo();

    // Dry run check
    if (dry) {
      console.error('[REPORT] DRY RUN OK');
      process.exit(0);
    }

    // Gather all metrics from real DB
    metrics = await gatherRealMetrics({ from, to, dateField });

    // Apply pairs limit
    if (metrics.vehiclePartPairs.length > pairsLimit) {
      metrics.vehiclePartPairs = metrics.vehiclePartPairs.slice(0, pairsLimit);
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
      csvAbsDir
    );
    console.error(`[REPORT] CSV written: ${kpisPath}`);
    console.error(`[REPORT] CSV written: ${pairsPath}`);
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
      },
      absolutePath
    );

    console.error(`[REPORT] Excel written: ${absolutePath}`);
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
}

main().catch((err: Error) => {
  console.error(`[REPORT] Error: ${err.message}`);
  process.exitCode = 1;
});
