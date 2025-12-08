#!/usr/bin/env node
/**
 * Smoke Test: Vehicle-Part Pairs Plate Check
 *
 * Runs the listVehiclePartPairs aggregation and prints the first 10 rows
 * with plate information for quick manual verification.
 *
 * Usage:
 *   npm run smoke:pairs:plate
 *   PR_LOOKUP_CONV=true npm run smoke:pairs:plate
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { listVehiclePartPairs } from '../src/reports/repository.js';

dotenv.config();

const LOG_PREFIX = '[SMOKE]';

async function main() {
  console.log('═'.repeat(60));
  console.log('  VEHICLE-PART PAIRS PLATE CHECK');
  console.log('═'.repeat(60));

  const lookupEnabled = process.env.PR_LOOKUP_CONV === 'true' || process.env.PR_LOOKUP_CONV === '1';
  console.log(`\n${LOG_PREFIX} Conversation lookup: ${lookupEnabled ? 'ENABLED' : 'DISABLED'}`);

  // Connect to MongoDB
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error(`${LOG_PREFIX} ❌ MONGODB_URI not set`);
    process.exit(1);
  }

  console.log(`${LOG_PREFIX} Connecting to MongoDB...`);
  await mongoose.connect(uri);
  console.log(`${LOG_PREFIX} Connected`);

  try {
    // Fetch first 10 pairs
    console.log(`\n${LOG_PREFIX} Fetching vehicle-part pairs (limit: 10)...`);
    const pairs = await listVehiclePartPairs({ limit: 10 });

    if (pairs.length === 0) {
      console.log(`\n${LOG_PREFIX} ⚠️ No vehicle-part pairs found in database`);
    } else {
      console.log(`\n${LOG_PREFIX} Found ${pairs.length} pair(s):`);
      console.log('');

      // Print table header
      console.log('┌' + '─'.repeat(58) + '┐');
      console.log('│ ' + 'Plate'.padEnd(12) + ' │ ' + 'Make'.padEnd(12) + ' │ ' + 'Model'.padEnd(12) + ' │ ' + 'Year'.padEnd(6) + ' │');
      console.log('├' + '─'.repeat(58) + '┤');

      // Count plates
      let withPlate = 0;
      let withoutPlate = 0;

      pairs.forEach((pair, idx) => {
        const plate = pair.plate || '(empty)';
        const make = pair.vehicleMake || '-';
        const model = pair.vehicleModel || '-';
        const year = pair.year ? String(pair.year) : '-';

        if (pair.plate) {
          withPlate++;
        } else {
          withoutPlate++;
        }

        console.log(
          '│ ' +
            plate.slice(0, 12).padEnd(12) +
            ' │ ' +
            make.slice(0, 12).padEnd(12) +
            ' │ ' +
            model.slice(0, 12).padEnd(12) +
            ' │ ' +
            year.padEnd(6) +
            ' │'
        );
      });

      console.log('└' + '─'.repeat(58) + '┘');

      // Summary
      console.log('');
      console.log(`${LOG_PREFIX} Summary:`);
      console.log(`  - Total: ${pairs.length}`);
      console.log(`  - With plate: ${withPlate}`);
      console.log(`  - Without plate: ${withoutPlate}`);

      if (withPlate > 0) {
        console.log(`\n${LOG_PREFIX} ✓ At least one row has a plate`);
      } else {
        console.log(`\n${LOG_PREFIX} ⚠️ No plates found - check data or enable PR_LOOKUP_CONV=true`);
      }
    }

    console.log('\n' + '═'.repeat(60));
    console.log('  SMOKE CHECK COMPLETE');
    console.log('═'.repeat(60));

    process.exit(0);
  } catch (err) {
    console.error(`${LOG_PREFIX} ❌ Error:`, err.message);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(`${LOG_PREFIX} Unexpected error:`, err);
  process.exit(1);
});

