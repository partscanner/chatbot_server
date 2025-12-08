#!/usr/bin/env tsx
import 'dotenv/config';
import { mkdir } from 'fs/promises';
import { dirname, resolve } from 'path';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import dayjs from 'dayjs';
import { connectMongo } from '../src/db/conn.js';
import { gatherAllMetrics } from '../src/reports/repository.js';
import { writeExcelReport } from '../src/reports/excelReport.js';

interface ReportArgs {
  from?: string;
  to?: string;
  dry: boolean;
  dateField: 'createdAt' | 'updatedAt';
  format: 'json' | 'xlsx';
  out?: string;
}

/**
 * Generate default Excel output path.
 */
function getDefaultExcelPath(): string {
  const timestamp = dayjs().format('YYYYMMDD-HHmm');
  return `./reports/whatsapp-report-${timestamp}.xlsx`;
}

/**
 * Ensure directory exists for a file path.
 */
async function ensureDir(filePath: string): Promise<void> {
  const dir = dirname(filePath);
  await mkdir(dir, { recursive: true });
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
    .help()
    .alias('help', 'h')
    .parseAsync()) as ReportArgs;

  const { from, to, dry, dateField, format, out } = argv;

  // Log received range (to stderr to not pollute JSON output)
  if (from || to) {
    console.error(`[REPORT] Date range: ${from ?? '(start)'} → ${to ?? '(end)'}`);
  } else {
    console.error('[REPORT] No date range specified');
  }

  // Connect to MongoDB
  await connectMongo();

  // Dry run check
  if (dry) {
    console.error('[REPORT] DRY RUN OK');
    process.exit(0);
  }

  // Gather all metrics
  const metrics = await gatherAllMetrics({ from, to, dateField });

  // Output based on format
  if (format === 'xlsx') {
    const outPath = out ?? getDefaultExcelPath();
    const absolutePath = resolve(outPath);

    // Ensure reports directory exists
    await ensureDir(absolutePath);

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
