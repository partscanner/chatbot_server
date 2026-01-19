#!/usr/bin/env node
/**
 * Phase 3 Domain Events Test Script
 * 
 * Tests the Redis Pub/Sub domain events infrastructure:
 * 1. Starts a subscriber with a mock Socket.IO instance
 * 2. Publishes a CONVERSATION_UPDATED event
 * 3. Asserts the mock io.emit() was invoked with expected payload
 * 
 * Requirements:
 * - Local Redis running
 * - APP_ENV=development
 * 
 * Usage:
 *   APP_ENV=development node test-scripts/test-phase3-events.js
 *   npm run test:phase3
 */

import config from '../src/config/runtimeEnv.js';
import { publishEvent } from '../src/infrastructure/events/publisher.js';
import { startDomainEventSubscriber, stopDomainEventSubscriber } from '../src/infrastructure/events/subscriber.js';
import { createConversationUpdatedEvent, CONVERSATION_UPDATED } from '../src/infrastructure/events/eventTypes.js';
import { closeRedis } from '../src/infrastructure/redis/client.js';

console.log('╔══════════════════════════════════════════════════════════════════╗');
console.log('║             PHASE 3 DOMAIN EVENTS TEST                          ║');
console.log('╚══════════════════════════════════════════════════════════════════╝');
console.log('');
console.log(`Environment:        ${config.appEnv}`);
console.log(`Redis URL:          ${config.redis.url || '(not configured)'}`);
console.log('');

// Pre-flight checks
if (!config.redis.url) {
  console.error('❌ FATAL: Redis URL is not configured');
  console.error(`   Set REDIS_URL_${config.isProd ? 'PROD' : 'DEV'} in .env`);
  process.exit(1);
}

// Test state
let allPassed = true;
const emittedEvents = [];

/**
 * Create mock Socket.IO instance
 */
function createMockIO() {
  return {
    emit: (eventName, payload) => {
      console.log(`[MOCK IO] emit('${eventName}', ...)`);
      console.log(`[MOCK IO]    Payload: ${JSON.stringify(payload, null, 2)}`);
      
      emittedEvents.push({
        eventName,
        payload
      });
    },
    
    to: (room) => {
      return {
        emit: (eventName, payload) => {
          console.log(`[MOCK IO] to('${room}').emit('${eventName}', ...)`);
          console.log(`[MOCK IO]    Payload: ${JSON.stringify(payload, null, 2)}`);
          
          emittedEvents.push({
            room,
            eventName,
            payload
          });
        }
      };
    }
  };
}

/**
 * Test 1: Start subscriber
 */
async function test1StartSubscriber(mockIO) {
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Test 1: Start Domain Event Subscriber');
  console.log('──────────────────────────────────────────────────────────────────');
  
  try {
    const result = await startDomainEventSubscriber({ io: mockIO });
    
    if (result.success) {
      console.log('[TEST] ✅ PASS: Subscriber started successfully');
      return true;
    } else {
      console.error(`[TEST] ❌ FAIL: Subscriber failed to start: ${result.error}`);
      allPassed = false;
      return false;
    }
  } catch (err) {
    console.error(`[TEST] ❌ FAIL: Exception starting subscriber:`, err.message);
    allPassed = false;
    return false;
  }
}

/**
 * Test 2: Publish event
 */
async function test2PublishEvent() {
  console.log('');
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Test 2: Publish CONVERSATION_UPDATED Event');
  console.log('──────────────────────────────────────────────────────────────────');
  
  try {
    // Create test event
    const event = createConversationUpdatedEvent({
      conversationId: '676f1234567890abcdef1234',
      userId: '676f1234567890abcdef5678',
      jobId: 'test-job-123',
      preHandoffResult: {
        status: 'success_with_results',
        results: [
          { title: 'Test Part 1', url: 'https://example.com/part1', price: '100' },
          { title: 'Test Part 2', url: 'https://example.com/part2', price: '200' }
        ],
        errorCode: null,
        errorMessage: null
      },
      messageId: 'SM1234567890',
      persistedMessageId: '676f1234567890abcdef9999'
    });
    
    console.log(`[TEST] Publishing event:`);
    console.log(`[TEST]    Type: ${event.eventType}`);
    console.log(`[TEST]    ConversationId: ${event.conversationId}`);
    console.log(`[TEST]    JobId: ${event.jobId}`);
    
    const result = await publishEvent(event);
    
    if (result.success) {
      console.log('[TEST] ✅ PASS: Event published successfully');
      console.log(`[TEST]    Subscribers notified: ${result.subscriberCount}`);
      
      if (result.subscriberCount === 0) {
        console.warn('[TEST] ⚠️  WARNING: No subscribers (this is expected in test, but event still published)');
      }
      
      return true;
    } else {
      console.error(`[TEST] ❌ FAIL: Event publishing failed: ${result.error}`);
      allPassed = false;
      return false;
    }
  } catch (err) {
    console.error(`[TEST] ❌ FAIL: Exception publishing event:`, err.message);
    allPassed = false;
    return false;
  }
}

/**
 * Test 3: Verify Socket.IO emission
 */
async function test3VerifyEmission() {
  console.log('');
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Test 3: Verify Socket.IO Emission');
  console.log('──────────────────────────────────────────────────────────────────');
  
  // Wait a moment for event to be processed
  console.log('[TEST] Waiting for event processing...');
  await new Promise(resolve => setTimeout(resolve, 500));
  
  // Check if io.emit was called
  console.log(`[TEST] Emitted events count: ${emittedEvents.length}`);
  
  if (emittedEvents.length === 0) {
    console.error('[TEST] ❌ FAIL: No Socket.IO events were emitted');
    allPassed = false;
    return false;
  }
  
  // Verify event details
  const emission = emittedEvents[0];
  
  console.log('[TEST] Verifying emission details:');
  console.log(`[TEST]    Event name: ${emission.eventName}`);
  console.log(`[TEST]    ConversationId: ${emission.payload.conversationId}`);
  console.log(`[TEST]    Status: ${emission.payload.status}`);
  console.log(`[TEST]    Results: ${emission.payload.results?.length || 0}`);
  
  // Assert event name
  if (emission.eventName !== 'preHandoffResult') {
    console.error(`[TEST] ❌ FAIL: Expected event name 'preHandoffResult', got '${emission.eventName}'`);
    allPassed = false;
    return false;
  }
  
  console.log('[TEST] ✅ PASS: Event name correct (preHandoffResult)');
  
  // Assert conversation ID
  if (emission.payload.conversationId !== '676f1234567890abcdef1234') {
    console.error(`[TEST] ❌ FAIL: ConversationId mismatch`);
    allPassed = false;
    return false;
  }
  
  console.log('[TEST] ✅ PASS: ConversationId correct');
  
  // Assert status
  if (emission.payload.status !== 'success_with_results') {
    console.error(`[TEST] ❌ FAIL: Status mismatch`);
    allPassed = false;
    return false;
  }
  
  console.log('[TEST] ✅ PASS: Status correct');
  
  // Assert results array
  if (!emission.payload.results || emission.payload.results.length !== 2) {
    console.error(`[TEST] ❌ FAIL: Results array mismatch`);
    allPassed = false;
    return false;
  }
  
  console.log('[TEST] ✅ PASS: Results array correct (2 items)');
  
  return true;
}

/**
 * Cleanup
 */
async function cleanup() {
  console.log('');
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Cleanup');
  console.log('──────────────────────────────────────────────────────────────────');
  
  console.log('[TEST] Stopping subscriber...');
  await stopDomainEventSubscriber();
  
  console.log('[TEST] Closing Redis...');
  await closeRedis();
  
  console.log('[TEST] ✅ Cleanup complete');
}

/**
 * Main test runner
 */
async function main() {
  try {
    // Create mock Socket.IO instance
    const mockIO = createMockIO();
    
    // Test 1: Start subscriber
    const test1Passed = await test1StartSubscriber(mockIO);
    if (!test1Passed) {
      throw new Error('Test 1 failed');
    }
    
    // Wait a moment for subscriber to be ready
    await new Promise(resolve => setTimeout(resolve, 500));
    
    // Test 2: Publish event
    const test2Passed = await test2PublishEvent();
    if (!test2Passed) {
      throw new Error('Test 2 failed');
    }
    
    // Test 3: Verify emission
    const test3Passed = await test3VerifyEmission();
    if (!test3Passed) {
      throw new Error('Test 3 failed');
    }
    
    // Summary
    console.log('');
    console.log('══════════════════════════════════════════════════════════════════');
    console.log('SUMMARY');
    console.log('══════════════════════════════════════════════════════════════════');
    
    if (allPassed) {
      console.log('✅ All tests PASSED');
      console.log('');
      console.log('Phase 3 is working correctly:');
      console.log('  • Subscriber starts and connects to Redis');
      console.log('  • Publisher publishes events to Redis channel');
      console.log('  • Subscriber receives events and emits Socket.IO updates');
      console.log('  • Worker → Dashboard communication decoupled');
      console.log('');
      console.log('Next: Deploy worker and web server as separate services');
    } else {
      console.error('❌ Some tests FAILED');
      console.error('');
      console.error('Please check the test output above for details.');
    }
    
    console.log('');
    
    // Cleanup
    await cleanup();
    
    process.exit(allPassed ? 0 : 1);
    
  } catch (err) {
    console.error('');
    console.error('╔══════════════════════════════════════════════════════════════════╗');
    console.error('║  FATAL ERROR                                                     ║');
    console.error('╚══════════════════════════════════════════════════════════════════╝');
    console.error('');
    console.error(err.stack || err.message);
    console.error('');
    
    await cleanup();
    process.exit(1);
  }
}

// Run tests
main();

