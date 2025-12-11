#!/usr/bin/env node
/**
 * Smoke Test: Testing Column Coverage Gates
 *
 * Validates:
 * - Testing column is non-empty when Make/Model/Part exist
 * - No double spaces or leading/trailing spaces
 * - Coverage gates (dict hit rate, fallback rate)
 *
 * Usage:
 *   npm run smoke:pairs:testing-coverage
 *   node scripts/smoke-pairs-testing-coverage.js --strict-i18n
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { enrichPairsWithTesting, checkCoverageGates } from '../src/reports/i18n/enrich.js';
import { listVehiclePartPairs } from '../src/reports/repository.js';
import { getMinDictHitRate, getMaxFallbackRate } from '../src/reports/i18n/translator.js';

dotenv.config();

const LOG_PREFIX = '[SMOKE-COVERAGE]';
const SAMPLE_SIZE = 100;

// Parse CLI args
const args = process.argv.slice(2);
const strictI18n = args.includes('--strict-i18n');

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
  console.log('  TESTING COLUMN COVERAGE GATES SMOKE TEST');
  console.log('═'.repeat(60));
  console.log(`  Strict mode: ${strictI18n ? 'ENABLED' : 'disabled'}`);
  console.log(`  Min dict hit rate: ${(getMinDictHitRate() * 100).toFixed(0)}%`);
  console.log(`  Max fallback rate: ${(getMaxFallbackRate() * 100).toFixed(0)}%`);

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

    // Enrich with Testing column (with strict mode)
    console.log(`\n${LOG_PREFIX} Enriching with Testing column...`);
    const enrichResult = await enrichPairsWithTesting(pairs, {
      translateMissing: false,
      strictI18n,
    });

    const enriched = enrichResult.pairs;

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
        if (failures.length < 5) {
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

    // Print validation results
    console.log('');
    console.log('┌' + '─'.repeat(58) + '┐');
    console.log('│ ' + 'VALIDATION RESULTS'.padEnd(56) + ' │');
    console.log('├' + '─'.repeat(58) + '┤');
    console.log('│ ' + `Row validation: ${passed}/${passed + failed} passed`.padEnd(56) + ' │');
    console.log('│ ' + `Coverage gates: ${enrichResult.coveragePassed ? 'PASSED' : 'FAILED'}`.padEnd(56) + ' │');
    console.log('└' + '─'.repeat(58) + '┘');

    if (failures.length > 0) {
      console.log(`\n${LOG_PREFIX} Sample row failures:`);
      for (const f of failures) {
        console.log(`  Make: ${f.make || '(empty)'}, Model: ${f.model || '(empty)'}`);
        console.log(`  Testing: "${f.testing || ''}"`);
        console.log(`  Issues: ${f.issues.join(', ')}`);
      }
    }

    // Check coverage gates
    const gateResult = checkCoverageGates();
    console.log(`\n${LOG_PREFIX} Coverage metrics:`);
    console.log(`  Dict hit rate:  ${(gateResult.dictHitRate * 100).toFixed(1)}% (min: ${(getMinDictHitRate() * 100).toFixed(0)}%)`);
    console.log(`  Fallback rate:  ${(gateResult.fallbackRate * 100).toFixed(1)}% (max: ${(getMaxFallbackRate() * 100).toFixed(0)}%)`);

    // Determine overall result
    const rowsPassed = failed === 0;
    const overallPassed = rowsPassed && enrichResult.coveragePassed;

    console.log('\n' + '═'.repeat(60));
    if (overallPassed) {
      console.log('  ✅ ALL TESTS PASSED');
    } else {
      if (!rowsPassed) {
        console.log(`  ❌ ROW VALIDATION FAILED: ${failed} issues`);
      }
      if (!enrichResult.coveragePassed) {
        console.log('  ⚠️  COVERAGE GATES NOT MET');
        if (strictI18n) {
          console.log('  ❌ STRICT MODE: Exiting with error');
        }
      }
    }
    console.log('═'.repeat(60));

    // Exit with appropriate code
    if (strictI18n && !overallPassed) {
      process.exit(1);
    }
    process.exit(overallPassed ? 0 : (rowsPassed ? 0 : 1));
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

