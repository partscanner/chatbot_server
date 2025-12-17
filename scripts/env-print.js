#!/usr/bin/env node
/**
 * Environment Print Script
 *
 * Prints a redacted summary of the current environment configuration.
 * Safe to run in any environment - no secrets are exposed.
 *
 * Usage:
 *   APP_ENV=development node scripts/env-print.js
 *   APP_ENV=production node scripts/env-print.js
 */

import 'dotenv/config';

// This import will fail fast if APP_ENV is missing
import { getRedactedSummary } from '../src/config/runtimeEnv.js';

console.log('\n╔══════════════════════════════════════════════════════════════════╗');
console.log('║                    Environment Configuration                      ║');
console.log('╚══════════════════════════════════════════════════════════════════╝\n');

const summary = getRedactedSummary();
console.log(JSON.stringify(summary, null, 2));

console.log('\n✅ Environment configuration loaded successfully\n');

