#!/usr/bin/env tsx
import 'dotenv/config';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { connectMongo } from '../src/db/conn.js';

interface ReportArgs {
  from?: string;
  to?: string;
  dry: boolean;
}

async function main(): Promise<void> {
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
    .help()
    .alias('help', 'h')
    .parseAsync() as ReportArgs;

  const { from, to, dry } = argv;

  // Log received range
  if (from || to) {
    console.log(`[REPORT] Date range: ${from ?? '(start)'} → ${to ?? '(end)'}`);
  } else {
    console.log('[REPORT] No date range specified');
  }

  // Connect to MongoDB
  await connectMongo();

  // Dry run check
  if (dry) {
    console.log('[REPORT] DRY RUN OK');
    process.exit(0);
  }

  // Placeholder for actual pipeline logic
  console.log('[REPORT] Ready for pipelines');
}

main().catch((err: Error) => {
  console.error(`[REPORT] Error: ${err.message}`);
  process.exitCode = 1;
});

