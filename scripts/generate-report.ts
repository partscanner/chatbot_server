#!/usr/bin/env tsx
import 'dotenv/config';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { connectMongo } from '../src/db/conn.js';
import { gatherAllMetrics } from '../src/reports/repository.js';

interface ReportArgs {
  from?: string;
  to?: string;
  dry: boolean;
  dateField: 'createdAt' | 'updatedAt';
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
    .help()
    .alias('help', 'h')
    .parseAsync()) as ReportArgs;

  const { from, to, dry, dateField } = argv;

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

  // Output stable JSON envelope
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

main().catch((err: Error) => {
  console.error(`[REPORT] Error: ${err.message}`);
  process.exitCode = 1;
});
