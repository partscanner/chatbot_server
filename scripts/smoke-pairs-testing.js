#!/usr/bin/env node
/**
 * Smoke Test: Testing Column Validation
 *
 * Verifies that all rows with Make/Model/PartDescription have:
 * - Non-empty Testing column
 * - No double spaces
 * - Proper formatting
 *
 * Usage:
 *   npm run smoke:pairs:testing
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { enrichPairsWithTesting } from '../src/reports/i18n/enrich.js';
import { listVehiclePartPairs } from '../src/reports/repository.js';

dotenv.config();

const LOG_PREFIX = '[SMOKE]';
const SAMPLE_SIZE = 50;

/**
 * Check for double spaces in string.
 */
function hasDoubleSpaces(s) {
  return /\s{2,}/.test(s);
}

/**
 * Validate a testing column value.
 */
function validateTesting(pair, testing) {
  const issues = [];

  // Check if testing is empty when it shouldn't be
  const hasContent = pair.vehicleMake || pair.vehicleModel || pair.partDescription;
  if (hasContent && (!testing || testing.trim() === '')) {
    issues.push('empty testing with non-empty source fields');
  }

  // Check for double spaces
  if (testing && hasDoubleSpaces(testing)) {
    issues.push('contains double spaces');
  }

  // Check for leading/trailing spaces
  if (testing && testing !== testing.trim()) {
    issues.push('has leading/trailing spaces');
  }

  return issues;
}

async function main() {
  console.log('═'.repeat(60));
  console.log('  TESTING COLUMN SMOKE TEST');
  console.log('═'.repeat(60));

  // Connect to MongoDB
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error(`${LOG_PREFIX} ❌ MONGODB_URI not set`);
    process.exit(1);
  }

  console.log(`\n${LOG_PREFIX} Connecting to MongoDB...`);
  await mongoose.connect(uri);
  console.log(`${LOG_PREFIX} Connected`);

  try {
    // Fetch sample pairs
    console.log(`\n${LOG_PREFIX} Fetching ${SAMPLE_SIZE} vehicle-part pairs...`);
    const pairs = await listVehiclePartPairs({ limit: SAMPLE_SIZE });
    console.log(`${LOG_PREFIX} Found ${pairs.length} pairs`);

    if (pairs.length === 0) {
      console.log(`\n${LOG_PREFIX} ⚠️ No pairs found in database`);
      console.log('═'.repeat(60));
      process.exit(0);
    }

    // Enrich with Testing column
    console.log(`\n${LOG_PREFIX} Enriching with Testing column...`);
    const enriched = await enrichPairsWithTesting(pairs);

    // Validate each row
    let passed = 0;
    let failed = 0;
    const failures = [];

    for (const pair of enriched) {
      const issues = validateTesting(pair, pair.testing);
      if (issues.length === 0) {
        passed++;
      } else {
        failed++;
        if (failures.length < 10) {
          failures.push({
            make: pair.vehicleMake,
            model: pair.vehicleModel,
            part: pair.partDescription,
            testing: pair.testing,
            issues,
          });
        }
      }
    }

    // Print results
    console.log('');
    console.log('┌' + '─'.repeat(58) + '┐');
    console.log('│ ' + 'VALIDATION RESULTS'.padEnd(56) + ' │');
    console.log('├' + '─'.repeat(58) + '┤');
    console.log('│ ' + `Passed: ${passed}`.padEnd(56) + ' │');
    console.log('│ ' + `Failed: ${failed}`.padEnd(56) + ' │');
    console.log('│ ' + `Total: ${passed + failed}`.padEnd(56) + ' │');
    console.log('└' + '─'.repeat(58) + '┘');

    if (failures.length > 0) {
      console.log(`\n${LOG_PREFIX} Sample failures:`);
      for (const f of failures) {
        console.log(`\n  Make: ${f.make || '(empty)'}`);
        console.log(`  Model: ${f.model || '(empty)'}`);
        console.log(`  Part: ${f.part || '(empty)'}`);
        console.log(`  Testing: "${f.testing || ''}"`);
        console.log(`  Issues: ${f.issues.join(', ')}`);
      }
    }

    // Print sample successes
    console.log(`\n${LOG_PREFIX} Sample Testing values:`);
    for (const pair of enriched.slice(0, 5)) {
      console.log(`  "${pair.testing}"`);
    }

    console.log('\n' + '═'.repeat(60));
    if (failed === 0) {
      console.log('  ✅ ALL TESTS PASSED');
    } else {
      console.log(`  ⚠️  ${failed} ISSUES FOUND`);
    }
    console.log('═'.repeat(60));

    process.exit(failed > 0 ? 1 : 0);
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

