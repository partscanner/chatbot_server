#!/usr/bin/env node
/**
 * Test script for mailer dry-run mode
 *
 * Usage:
 *   node scripts/test-mailer.js
 *
 * This script tests the mailer in DRY mode and asserts the expected log output.
 */

import { sendReportEmail, buildReportSubject, isEmailConfigured } from '../src/reports/mailer.js';

const LOG_PREFIX = '[TEST-MAILER]';

async function main() {
  console.log('═'.repeat(60));
  console.log('  MAILER TEST');
  console.log('═'.repeat(60));

  // Set dry-run mode
  process.env.MAILER_DRY = 'true';

  // Set minimal SMTP config for testing
  process.env.SMTP_HOST = 'test.smtp.example.com';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_USER = 'test@example.com';
  process.env.SMTP_PASS = 'testpassword';
  process.env.REPORT_EMAIL_TO = 'recipient@example.com';

  console.log(`\n${LOG_PREFIX} Testing email configuration...`);
  const configured = isEmailConfigured();
  console.log(`  Email configured: ${configured}`);

  if (!configured) {
    console.error(`\n${LOG_PREFIX} ❌ FAIL: Email should be configured`);
    process.exit(1);
  }
  console.log(`  ✓ Email is configured`);

  console.log(`\n${LOG_PREFIX} Testing subject builder...`);
  const subject1 = buildReportSubject('2025-01-01', '2025-12-31');
  const subject2 = buildReportSubject();
  console.log(`  With range: ${subject1}`);
  console.log(`  Without range: ${subject2}`);

  if (!subject1.includes('2025-01-01')) {
    console.error(`\n${LOG_PREFIX} ❌ FAIL: Subject should include date`);
    process.exit(1);
  }
  console.log(`  ✓ Subject builder works`);

  console.log(`\n${LOG_PREFIX} Testing dry-run mode...`);
  console.log('');

  // Capture dry-run output
  const result = await sendReportEmail({
    to: 'recipient@example.com',
    subject: 'Test Report',
    attachmentPath: './reports/test-file.xlsx',
  });

  console.log('');
  console.log(`${LOG_PREFIX} Result:`, JSON.stringify(result, null, 2));

  // Assertions
  const assertions = [
    { condition: result.dryRun === true, message: 'dryRun should be true' },
    { condition: result.emailSent === false, message: 'emailSent should be false' },
    { condition: result.recipient === 'recipient@example.com', message: 'recipient should match' },
  ];

  let passed = true;
  for (const { condition, message } of assertions) {
    if (condition) {
      console.log(`  ✓ ${message}`);
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      passed = false;
    }
  }

  console.log('\n' + '═'.repeat(60));
  if (passed) {
    console.log('  ALL MAILER TESTS PASSED ✓');
    console.log('═'.repeat(60));
    process.exit(0);
  } else {
    console.log('  MAILER TESTS FAILED ❌');
    console.log('═'.repeat(60));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`${LOG_PREFIX} Unexpected error:`, err);
  process.exit(1);
});

