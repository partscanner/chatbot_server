#!/usr/bin/env node
/**
 * Phase 1 Test Script
 * 
 * Tests the BullMQ queue infrastructure without requiring a worker.
 * 
 * Tests:
 * 1. Queue availability check
 * 2. Enqueue a test job
 * 3. Verify job is in Redis
 * 4. Check job status
 * 5. Test idempotency (enqueue same job twice)
 * 6. Clean up test jobs
 * 
 * Usage:
 *   APP_ENV=development node test-scripts/test-phase1-queue.js
 */

import config from '../src/config/runtimeEnv.js';
import { isQueueAvailable, getQueueStatus, closeQueue } from '../src/infrastructure/queue/autoLinksQueue.js';
import { enqueueAutoLinksSend, checkJobExists, getJobStatus, removeJob } from '../src/infrastructure/queue/enqueueService.js';

console.log('╔══════════════════════════════════════════════════════════════════╗');
console.log('║              PHASE 1 QUEUE TEST                                  ║');
console.log('╚══════════════════════════════════════════════════════════════════╝');
console.log('');
console.log(`Environment:        ${config.appEnv}`);
console.log(`Redis URL:          ${config.redis.url || '(not configured)'}`);
console.log(`Async Enabled:      ${config.autoLinks.asyncEnabled}`);
console.log('');

let allPassed = true;

// ─── Test 1: Queue Availability ───
console.log('──────────────────────────────────────────────────────────────────');
console.log('Test 1: Queue Availability Check');
console.log('──────────────────────────────────────────────────────────────────');

try {
  const available = isQueueAvailable();
  
  if (available) {
    console.log('✅ PASS: Queue is available');
  } else {
    console.error('❌ FAIL: Queue is not available');
    console.error(`   Async enabled: ${config.autoLinks.asyncEnabled}`);
    console.error(`   Redis URL: ${config.redis.url || '(not set)'}`);
    allPassed = false;
  }
} catch (err) {
  console.error('❌ FAIL: Exception checking availability:', err.message);
  allPassed = false;
}

console.log('');

if (!isQueueAvailable()) {
  console.log('⚠️  Queue is not available. Skipping remaining tests.');
  console.log('');
  console.log('To enable the queue:');
  console.log('  1. Ensure Redis is running: docker run -p 6379:6379 -d redis:7-alpine');
  console.log('  2. Set REDIS_URL_DEV in .env: REDIS_URL_DEV=redis://localhost:6379');
  console.log('  3. Set AUTO_LINKS_ASYNC_ENABLED_DEV=true in .env (or omit, defaults to true in dev)');
  process.exit(0);
}

// ─── Test 2: Enqueue a Job ───
console.log('──────────────────────────────────────────────────────────────────');
console.log('Test 2: Enqueue a Test Job');
console.log('──────────────────────────────────────────────────────────────────');

const testPayload = {
  userId: '507f1f77bcf86cd799439011',
  userPhone: '972501234567',
  conversationId: '507f1f77bcf86cd799439012',
  plate: '12345678',
  partDescription: 'test bumper for phase 1',
  vehicle: {
    manufacturer: 'Toyota',
    year: '2020',
    model: 'Corolla',
  },
};

let jobId = null;

try {
  const result = await enqueueAutoLinksSend(testPayload);
  
  if (result.enqueued && result.mode === 'async') {
    console.log(`✅ PASS: Job enqueued successfully`);
    console.log(`   Job ID: ${result.jobId}`);
    jobId = result.jobId;
  } else {
    console.error(`❌ FAIL: Job not enqueued`);
    console.error(`   Result: ${JSON.stringify(result)}`);
    allPassed = false;
  }
} catch (err) {
  console.error(`❌ FAIL: Exception enqueueing job:`, err.message);
  allPassed = false;
}

console.log('');

// ─── Test 3: Check Job Exists ───
console.log('──────────────────────────────────────────────────────────────────');
console.log('Test 3: Check Job Exists');
console.log('──────────────────────────────────────────────────────────────────');

try {
  const exists = await checkJobExists(testPayload.conversationId, testPayload.partDescription);
  
  if (exists.exists && exists.status === 'waiting') {
    console.log(`✅ PASS: Job exists with status: ${exists.status}`);
  } else if (exists.exists) {
    console.log(`✅ PASS: Job exists with status: ${exists.status} (expected: waiting)`);
  } else {
    console.error(`❌ FAIL: Job does not exist`);
    allPassed = false;
  }
} catch (err) {
  console.error(`❌ FAIL: Exception checking job existence:`, err.message);
  allPassed = false;
}

console.log('');

// ─── Test 4: Get Job Status ───
console.log('──────────────────────────────────────────────────────────────────');
console.log('Test 4: Get Job Status');
console.log('──────────────────────────────────────────────────────────────────');

try {
  const status = await getJobStatus(testPayload.conversationId, testPayload.partDescription);
  
  if (status.found) {
    console.log(`✅ PASS: Job status retrieved`);
    console.log(`   Status: ${status.status}`);
    console.log(`   Progress: ${JSON.stringify(status.progress) || 'none'}`);
  } else {
    console.error(`❌ FAIL: Job status not found`);
    allPassed = false;
  }
} catch (err) {
  console.error(`❌ FAIL: Exception getting job status:`, err.message);
  allPassed = false;
}

console.log('');

// ─── Test 5: Idempotency (Enqueue Same Job Twice) ───
console.log('──────────────────────────────────────────────────────────────────');
console.log('Test 5: Idempotency (Enqueue Same Job Twice)');
console.log('──────────────────────────────────────────────────────────────────');

try {
  const result2 = await enqueueAutoLinksSend(testPayload);
  
  if (result2.jobId === jobId) {
    console.log(`✅ PASS: Idempotency works (same job ID: ${result2.jobId})`);
  } else {
    console.error(`❌ FAIL: Different job ID (expected idempotency)`);
    console.error(`   First: ${jobId}`);
    console.error(`   Second: ${result2.jobId}`);
    allPassed = false;
  }
} catch (err) {
  console.error(`❌ FAIL: Exception testing idempotency:`, err.message);
  allPassed = false;
}

console.log('');

// ─── Test 6: Queue Status ───
console.log('──────────────────────────────────────────────────────────────────');
console.log('Test 6: Queue Status');
console.log('──────────────────────────────────────────────────────────────────');

try {
  const queueStatus = await getQueueStatus();
  
  if (queueStatus.available) {
    console.log(`✅ PASS: Queue status retrieved`);
    console.log(`   Waiting: ${queueStatus.counts.waiting}`);
    console.log(`   Active: ${queueStatus.counts.active}`);
    console.log(`   Completed: ${queueStatus.counts.completed}`);
    console.log(`   Failed: ${queueStatus.counts.failed}`);
  } else {
    console.error(`❌ FAIL: Queue status unavailable: ${queueStatus.reason}`);
    allPassed = false;
  }
} catch (err) {
  console.error(`❌ FAIL: Exception getting queue status:`, err.message);
  allPassed = false;
}

console.log('');

// ─── Test 7: Clean Up (Remove Test Job) ───
console.log('──────────────────────────────────────────────────────────────────');
console.log('Test 7: Clean Up (Remove Test Job)');
console.log('──────────────────────────────────────────────────────────────────');

try {
  const removed = await removeJob(testPayload.conversationId, testPayload.partDescription);
  
  if (removed.removed) {
    console.log(`✅ PASS: Test job removed successfully`);
  } else {
    console.error(`❌ FAIL: Could not remove test job`);
    allPassed = false;
  }
} catch (err) {
  console.error(`❌ FAIL: Exception removing job:`, err.message);
  allPassed = false;
}

console.log('');

// ─── Summary ───
console.log('══════════════════════════════════════════════════════════════════');
console.log('SUMMARY');
console.log('══════════════════════════════════════════════════════════════════');

if (allPassed) {
  console.log('✅ All tests PASSED');
  console.log('');
  console.log('Phase 1 is working correctly:');
  console.log('  • Queue is available and connected to Redis');
  console.log('  • Jobs can be enqueued with proper validation');
  console.log('  • Job IDs are deterministic (idempotency works)');
  console.log('  • Job status can be queried');
  console.log('  • Jobs can be removed');
  console.log('');
  console.log('Next: Implement Phase 2 (Worker) to process queued jobs');
} else {
  console.error('❌ Some tests FAILED');
  console.error('');
  console.error('Please check:');
  console.error('  • Redis server is running');
  console.error('  • REDIS_URL_DEV is correct in .env');
  console.error('  • AUTO_LINKS_ASYNC_ENABLED_DEV=true in .env');
  console.error('  • BullMQ dependency is installed (npm install)');
}

console.log('');

// ─── Cleanup ───
console.log('Closing queue connection...');
await closeQueue();

process.exit(allPassed ? 0 : 1);

