#!/usr/bin/env node
/**
 * Redis Connectivity Test Script
 * 
 * Tests:
 * 1. Redis connection using resolved URL for current APP_ENV
 * 2. Basic operations (SET, GET, DEL)
 * 3. Pub/Sub functionality (required for domain events)
 * 4. Connection latency
 * 
 * Usage:
 *   APP_ENV=development node scripts/test-redis.js
 *   APP_ENV=production node scripts/test-redis.js
 *   npm run test:redis
 */

import config from '../src/config/runtimeEnv.js';
import {
  getRedisClient,
  healthCheckRedis,
  testRedisPubSub,
  closeRedis,
  getRedisStatus,
} from '../src/infrastructure/redis/client.js';

// ─────────────────────────────────────────────────────────────────────────────
// Test Runner
// ─────────────────────────────────────────────────────────────────────────────

async function runTests() {
  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║               REDIS CONNECTIVITY TEST                            ║');
  console.log('╚══════════════════════════════════════════════════════════════════╝');
  console.log('');
  console.log(`Environment:        ${config.appEnv}`);
  console.log(`Redis URL:          ${config.redis.url || '(not configured)'}`);
  console.log(`Async Links:        ${config.autoLinks.asyncEnabled ? 'ENABLED' : 'DISABLED'}`);
  console.log('');

  // Pre-flight check: is async enabled?
  if (!config.autoLinks.asyncEnabled) {
    console.log('⚠️  AUTO_LINKS_ASYNC is disabled for this environment.');
    console.log(`   To enable, set AUTO_LINKS_ASYNC_ENABLED_${config.isProd ? 'PROD' : 'DEV'}=true`);
    console.log('');
    console.log('Skipping Redis tests.');
    process.exit(0);
  }

  if (!config.redis.url) {
    console.error('❌ FATAL: Redis URL is not configured.');
    console.error(`   Set REDIS_URL_${config.isProd ? 'PROD' : 'DEV'} in your .env file`);
    console.error('');
    process.exit(1);
  }

  let allPassed = true;

  // ─── Test 1: Health Check (PING) ───
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Test 1: Health Check (PING)');
  console.log('──────────────────────────────────────────────────────────────────');

  try {
    const health = await healthCheckRedis();

    if (health.connected) {
      console.log(`✅ PASS: Redis is connected (latency: ${health.latencyMs}ms)`);
    } else {
      console.error(`❌ FAIL: Redis health check failed`);
      console.error(`   Error: ${health.error}`);
      allPassed = false;
    }
  } catch (err) {
    console.error(`❌ FAIL: Exception during health check`);
    console.error(`   Error: ${err.message}`);
    allPassed = false;
  }

  console.log('');

  // ─── Test 2: Basic Operations (SET, GET, DEL) ───
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Test 2: Basic Operations (SET, GET, DEL)');
  console.log('──────────────────────────────────────────────────────────────────');

  try {
    const redis = getRedisClient();
    const testKey = '__test_key__';
    const testValue = JSON.stringify({ test: true, timestamp: Date.now() });

    // SET
    await redis.set(testKey, testValue, 'EX', 60); // Expire in 60s
    console.log('✅ SET operation succeeded');

    // GET
    const retrieved = await redis.get(testKey);
    if (retrieved === testValue) {
      console.log('✅ GET operation succeeded (value matches)');
    } else {
      console.error('❌ FAIL: GET returned unexpected value');
      console.error(`   Expected: ${testValue}`);
      console.error(`   Got: ${retrieved}`);
      allPassed = false;
    }

    // DEL
    const deleted = await redis.del(testKey);
    if (deleted === 1) {
      console.log('✅ DEL operation succeeded');
    } else {
      console.error('❌ FAIL: DEL did not delete the key');
      allPassed = false;
    }

    // Verify deletion
    const afterDelete = await redis.get(testKey);
    if (afterDelete === null) {
      console.log('✅ Key successfully deleted (verified)');
    } else {
      console.error('❌ FAIL: Key still exists after deletion');
      allPassed = false;
    }
  } catch (err) {
    console.error(`❌ FAIL: Exception during basic operations`);
    console.error(`   Error: ${err.message}`);
    allPassed = false;
  }

  console.log('');

  // ─── Test 3: Pub/Sub ───
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Test 3: Pub/Sub (required for domain events)');
  console.log('──────────────────────────────────────────────────────────────────');

  try {
    const pubSubResult = await testRedisPubSub();

    if (pubSubResult.success) {
      console.log(`✅ PASS: Pub/Sub works (round-trip: ${pubSubResult.roundTripMs}ms)`);
    } else {
      console.error(`❌ FAIL: Pub/Sub test failed`);
      console.error(`   Error: ${pubSubResult.error}`);
      allPassed = false;
    }
  } catch (err) {
    console.error(`❌ FAIL: Exception during Pub/Sub test`);
    console.error(`   Error: ${err.message}`);
    allPassed = false;
  }

  console.log('');

  // ─── Test 4: Connection Status ───
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Test 4: Connection Status');
  console.log('──────────────────────────────────────────────────────────────────');

  try {
    const status = getRedisStatus();
    console.log(`Async Enabled:        ${status.asyncEnabled}`);
    console.log(`Main Client:          ${status.clientConnected ? '✅ Connected' : '❌ Not connected'}`);
    console.log(`Subscriber:           ${status.subscriberConnected ? '✅ Connected' : '❌ Not connected'}`);
    console.log(`Publisher:            ${status.publisherConnected ? '✅ Connected' : '❌ Not connected'}`);

    if (!status.clientConnected || !status.subscriberConnected || !status.publisherConnected) {
      console.error('❌ FAIL: Not all Redis clients are connected');
      allPassed = false;
    } else {
      console.log('✅ All Redis clients connected');
    }
  } catch (err) {
    console.error(`❌ FAIL: Exception getting connection status`);
    console.error(`   Error: ${err.message}`);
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
    console.log('Redis is ready for:');
    console.log('  • BullMQ job queues');
    console.log('  • Pub/Sub domain events');
    console.log('  • Worker process communication');
  } else {
    console.error('❌ Some tests FAILED');
    console.error('');
    console.error('Please check:');
    console.error('  • Redis server is running');
    console.error('  • REDIS_URL is correct');
    console.error('  • Network connectivity');
    console.error('  • Firewall rules');
  }

  console.log('');

  // ─── Cleanup ───
  console.log('Closing Redis connections...');
  await closeRedis();

  process.exit(allPassed ? 0 : 1);
}

// ─────────────────────────────────────────────────────────────────────────────
// Run Tests
// ─────────────────────────────────────────────────────────────────────────────

runTests().catch((err) => {
  console.error('');
  console.error('╔══════════════════════════════════════════════════════════════════╗');
  console.error('║  FATAL ERROR                                                     ║');
  console.error('╚══════════════════════════════════════════════════════════════════╝');
  console.error('');
  console.error(err.stack || err.message);
  console.error('');
  process.exit(1);
});

