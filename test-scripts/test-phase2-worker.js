#!/usr/bin/env node
/**
 * Phase 2 Worker Test Script
 * 
 * Tests the complete auto-links worker pipeline end-to-end:
 * 1. Creates test user and conversation in MongoDB
 * 2. Enqueues auto-links job
 * 3. Starts worker in-process
 * 4. Waits for job completion
 * 5. Asserts side effects (conversation updated, idempotency tracked, message sent)
 * 
 * **SAFE FOR TESTING**: Uses OUTBOUND_DRY_RUN=true to simulate message sending
 * without actually calling Twilio/Meta APIs.
 * 
 * Usage:
 *   APP_ENV=development OUTBOUND_DRY_RUN=true node test-scripts/test-phase2-worker.js
 *   npm run test:phase2
 */

import mongoose from 'mongoose';
import { Worker } from 'bullmq';
import config from '../src/config/runtimeEnv.js';
import User from '../src/models/User.js';
import Conversation from '../src/models/Conversation.js';
import ConversationMessage from '../src/models/ConversationMessage.js';
import { enqueueAutoLinksSend } from '../src/infrastructure/queue/enqueueService.js';
import { getAutoLinksQueue, closeQueue } from '../src/infrastructure/queue/autoLinksQueue.js';
import { processAutoLinksJob } from '../src/infrastructure/queue/workerProcessor.js';
import { QUEUE_NAME } from '../src/infrastructure/queue/jobTypes.js';
import { closeRedis } from '../src/infrastructure/redis/client.js';

console.log('╔══════════════════════════════════════════════════════════════════╗');
console.log('║             PHASE 2 WORKER TEST                                  ║');
console.log('╚══════════════════════════════════════════════════════════════════╝');
console.log('');
console.log(`Environment:        ${config.appEnv}`);
console.log(`Async Enabled:      ${config.autoLinks.asyncEnabled}`);
console.log(`Redis URL:          ${config.redis.url || '(not configured)'}`);
console.log(`Dry-Run Mode:       ${process.env.OUTBOUND_DRY_RUN === 'true' ? 'ENABLED' : 'DISABLED'}`);
console.log('');

// Ensure dry-run mode is enabled
if (process.env.OUTBOUND_DRY_RUN !== 'true') {
  console.error('❌ FATAL: OUTBOUND_DRY_RUN must be set to "true" for testing');
  console.error('   This prevents actual WhatsApp messages from being sent during tests');
  console.error('');
  console.error('   Usage: OUTBOUND_DRY_RUN=true npm run test:phase2');
  process.exit(1);
}

let testUser = null;
let testConversation = null;
let worker = null;
let firstJobPersistedMessageId = null;
let allPassed = true;

/**
 * Setup: Create test data in MongoDB
 */
async function setup() {
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Setup: Creating test data');
  console.log('──────────────────────────────────────────────────────────────────');
  
  // Connect to MongoDB
  console.log('[TEST] Connecting to MongoDB...');
  await mongoose.connect(config.mongodb.uri);
  console.log('[TEST] ✅ MongoDB connected');
  
  // Create test user
  console.log('[TEST] Creating test user...');
  testUser = await User.create({
    phone: '972501234567',
    language: 'he',
    state: 'idle',
    lastVehicle: {
      plate: '12345678',
      manufacturer: 'Toyota',
      year: '2020',
      model: 'Corolla',
    },
  });
  console.log(`[TEST] ✅ Test user created: ${testUser._id}`);
  
  // Create test conversation
  console.log('[TEST] Creating test conversation...');
  testConversation = await Conversation.create({
    userId: testUser._id,
    userPhone: testUser.phone,
    status: 'open',
    workflowStatus: 'new',
    plate: '12345678',
    vehicle: testUser.lastVehicle,
    partDescription: 'test bumper for phase 2',
  });
  console.log(`[TEST] ✅ Test conversation created: ${testConversation._id}`);
  console.log('');
}

/**
 * Test 1: Enqueue job
 */
async function test1EnqueueJob() {
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Test 1: Enqueue Auto-Links Job');
  console.log('──────────────────────────────────────────────────────────────────');
  
  try {
    const result = await enqueueAutoLinksSend({
      userId: testUser._id.toString(),
      userPhone: testUser.phone,
      conversationId: testConversation._id.toString(),
      plate: '12345678',
      partDescription: 'test bumper for phase 2',
      vehicle: testUser.lastVehicle,
    });
    
    if (result.enqueued && result.mode === 'async') {
      console.log(`[TEST] ✅ PASS: Job enqueued`);
      console.log(`[TEST]    Job ID: ${result.jobId}`);
      return result.jobId;
    } else {
      console.error(`[TEST] ❌ FAIL: Job not enqueued`);
      console.error(`[TEST]    Result: ${JSON.stringify(result)}`);
      allPassed = false;
      return null;
    }
  } catch (err) {
    console.error(`[TEST] ❌ FAIL: Exception enqueueing job:`, err.message);
    allPassed = false;
    return null;
  }
}

/**
 * Test 2: Start worker and wait for completion
 */
async function test2ProcessJob(jobId) {
  console.log('');
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Test 2: Start Worker and Process Job');
  console.log('──────────────────────────────────────────────────────────────────');
  
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      console.error(`[TEST] ❌ FAIL: Job did not complete within 30 seconds`);
      allPassed = false;
      resolve({ completed: false });
    }, 30000);
    
    // Create worker
    console.log('[TEST] Creating worker...');
    worker = new Worker(
      QUEUE_NAME,
      async (job) => {
        return await processAutoLinksJob(job);
      },
      {
        connection: {
          host: new URL(config.redis.url).hostname,
          port: parseInt(new URL(config.redis.url).port || '6379', 10),
        },
      }
    );
    
    console.log('[TEST] ✅ Worker created');
    
    // Wait for job completion
    worker.on('completed', (job, result) => {
      if (job.id === jobId) {
        clearTimeout(timeout);
        console.log('[TEST] ✅ PASS: Job completed');
        console.log(`[TEST]    Result: ${JSON.stringify(result.result || result)}`);
        
        // Capture persistedMessageId from result
        if (result.result && result.result.persistedMessageId) {
          firstJobPersistedMessageId = result.result.persistedMessageId;
          console.log(`[TEST]    Captured persistedMessageId: ${firstJobPersistedMessageId}`);
        }
        
        resolve({ completed: true, result });
      }
    });
    
    worker.on('failed', (job, err) => {
      if (job?.id === jobId) {
        clearTimeout(timeout);
        console.error('[TEST] ❌ FAIL: Job failed');
        console.error(`[TEST]    Error: ${err.message}`);
        allPassed = false;
        resolve({ completed: false });
      }
    });
  });
}

/**
 * Test 3: Assert side effects
 */
async function test3AssertSideEffects() {
  console.log('');
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Test 3: Assert Side Effects');
  console.log('──────────────────────────────────────────────────────────────────');
  
  // Reload conversation from DB
  const updatedConversation = await Conversation.findById(testConversation._id);
  
  if (!updatedConversation) {
    console.error('[TEST] ❌ FAIL: Conversation not found');
    allPassed = false;
    return;
  }
  
  // Check 1: preHandoff results persisted
  if (updatedConversation.preHandoff && updatedConversation.preHandoff.n8n) {
    console.log('[TEST] ✅ PASS: preHandoff results persisted');
    console.log(`[TEST]    Status: ${updatedConversation.preHandoff.n8n.status}`);
  } else {
    console.error('[TEST] ❌ FAIL: preHandoff results not persisted');
    allPassed = false;
  }
  
  // Check 2: automation fields updated
  if (updatedConversation.automation && updatedConversation.automation.linksSentAt) {
    console.log('[TEST] ✅ PASS: Idempotency tracked (linksSentAt set)');
    console.log(`[TEST]    Sent at: ${updatedConversation.automation.linksSentAt}`);
    console.log(`[TEST]    Job ID: ${updatedConversation.automation.linksJobId}`);
  } else {
    console.error('[TEST] ❌ FAIL: Idempotency not tracked');
    allPassed = false;
  }
  
  // Check 3: conversation metadata updated
  if (updatedConversation.lastMessageAt && updatedConversation.lastMessagePreview) {
    console.log('[TEST] ✅ PASS: Conversation metadata updated');
    console.log(`[TEST]    Last message: ${updatedConversation.lastMessagePreview.substring(0, 50)}...`);
  } else {
    console.error('[TEST] ❌ FAIL: Conversation metadata not updated');
    allPassed = false;
  }
  
  // Check 4: Message persisted (by exact ID, not fuzzy query)
  if (!firstJobPersistedMessageId) {
    console.error('[TEST] ❌ FAIL: No persistedMessageId captured from worker result');
    allPassed = false;
    return;
  }
  
  console.log(`[TEST] Fetching message by persistedMessageId: ${firstJobPersistedMessageId}`);
  const workerMessage = await ConversationMessage.findById(firstJobPersistedMessageId);
  
  if (workerMessage) {
    console.log('[TEST] ✅ PASS: Outbound message persisted (fetched by exact ID)');
    console.log(`[TEST]    Message ID: ${workerMessage._id}`);
    console.log(`[TEST]    Source: ${workerMessage.source}`);
    console.log(`[TEST]    Direction: ${workerMessage.direction}`);
    console.log(`[TEST]    Provider Message ID: ${workerMessage.providerMessageId}`);
    console.log(`[TEST]    Metadata: ${JSON.stringify(workerMessage.metadata || {})}`);
    
    // Verify it's the correct message
    if (workerMessage.source !== 'worker') {
      console.error('[TEST] ❌ FAIL: Message source is not "worker"');
      allPassed = false;
    }
    if (workerMessage.direction !== 'outbound') {
      console.error('[TEST] ❌ FAIL: Message direction is not "outbound"');
      allPassed = false;
    }
    if (workerMessage.conversationId.toString() !== testConversation._id.toString()) {
      console.error('[TEST] ❌ FAIL: Message conversationId mismatch');
      allPassed = false;
    }
    
    // Verify dry-run indication (both metadata.dryRun and providerMessageId prefix)
    const isDryRunByMetadata = workerMessage.metadata?.dryRun === true;
    const isDryRunByProvider = workerMessage.providerMessageId?.startsWith('dry-run-');
    
    if (isDryRunByMetadata && isDryRunByProvider) {
      console.log('[TEST] ✅ PASS: Dry-run correctly indicated (metadata.dryRun=true, providerMessageId starts with "dry-run-")');
    } else {
      console.error('[TEST] ❌ FAIL: Dry-run indication missing or incorrect');
      console.error(`[TEST]    metadata.dryRun: ${isDryRunByMetadata}`);
      console.error(`[TEST]    providerMessageId starts with "dry-run-": ${isDryRunByProvider}`);
      allPassed = false;
    }
  } else {
    console.error('[TEST] ❌ FAIL: Outbound message not found by persistedMessageId');
    allPassed = false;
  }
}

/**
 * Test 4: Idempotency (different part but same conversation)
 * 
 * This test verifies that once automation.linksSentAt is set on a conversation,
 * subsequent jobs for the SAME conversation (even with different part descriptions)
 * will be skipped by the idempotency guard.
 * 
 * Strategy:
 * - Enqueue a SECOND job with a DIFFERENT partDescription
 * - This creates a different deterministic jobId (based on part description hash)
 * - Worker should check automation.linksSentAt and skip processing (no-op)
 * - Assert: job completes, but NO additional outbound message is created
 */
async function test4Idempotency() {
  console.log('');
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Test 4: Idempotency (Different Part, Same Conversation)');
  console.log('──────────────────────────────────────────────────────────────────');
  
  // Count messages before second job
  const messagesBefore = await ConversationMessage.find({ 
    conversationId: testConversation._id 
  });
  const messagesCountBefore = messagesBefore.length;
  console.log(`[TEST] Messages before second job: ${messagesCountBefore}`);
  
  try {
    // Enqueue SECOND job with DIFFERENT partDescription (but same conversationId)
    const result = await enqueueAutoLinksSend({
      userId: testUser._id.toString(),
      userPhone: testUser.phone,
      conversationId: testConversation._id.toString(),
      plate: '12345678',
      partDescription: 'DIFFERENT part description for idempotency test', // <-- DIFFERENT
      vehicle: testUser.lastVehicle,
    });
    
    console.log(`[TEST] Second job enqueued: ${result.jobId}`);
    console.log(`[TEST]    (Different jobId due to different part description)`);
    
    // Wait for completion
    await new Promise((resolve) => {
      const timeout = setTimeout(() => {
        console.error(`[TEST] ❌ FAIL: Idempotency test timed out`);
        allPassed = false;
        resolve();
      }, 15000);
      
      const completionHandler = (job, jobResult) => {
        if (job.id === result.jobId) {
          clearTimeout(timeout);
          
          console.log(`[TEST] Second job completed`);
          console.log(`[TEST]    Result: ${JSON.stringify(jobResult)}`);
          
          if (jobResult.alreadySent) {
            console.log('[TEST] ✅ PASS: Idempotency guard worked (no-op)');
            console.log(`[TEST]    Reason: automation.linksSentAt already set`);
            console.log(`[TEST]    Previous send at: ${jobResult.sentAt}`);
          } else {
            console.error('[TEST] ❌ FAIL: Idempotency guard did not work');
            console.error('[TEST]    Expected alreadySent=true, got false');
            allPassed = false;
          }
          
          worker.off('completed', completionHandler);
          resolve();
        }
      };
      
      worker.on('completed', completionHandler);
    });
    
    // Assert: NO additional message was created
    const messagesAfter = await ConversationMessage.find({ 
      conversationId: testConversation._id 
    });
    const messagesCountAfter = messagesAfter.length;
    console.log(`[TEST] Messages after second job: ${messagesCountAfter}`);
    
    if (messagesCountAfter === messagesCountBefore) {
      console.log('[TEST] ✅ PASS: No additional message created (idempotency)');
    } else {
      console.error('[TEST] ❌ FAIL: Additional message was created (idempotency failed)');
      console.error(`[TEST]    Expected: ${messagesCountBefore}, Got: ${messagesCountAfter}`);
      allPassed = false;
    }
    
  } catch (err) {
    console.error(`[TEST] ❌ FAIL: Exception in idempotency test:`, err.message);
    allPassed = false;
  }
}

/**
 * Cleanup
 */
async function cleanup() {
  console.log('');
  console.log('──────────────────────────────────────────────────────────────────');
  console.log('Cleanup');
  console.log('──────────────────────────────────────────────────────────────────');
  
  // Close worker
  if (worker) {
    console.log('[TEST] Closing worker...');
    await worker.close();
    console.log('[TEST] ✅ Worker closed');
  }
  
  // Delete test data
  if (testUser) {
    console.log('[TEST] Deleting test user...');
    await User.findByIdAndDelete(testUser._id);
  }
  
  if (testConversation) {
    console.log('[TEST] Deleting test conversation...');
    await Conversation.findByIdAndDelete(testConversation._id);
    await ConversationMessage.deleteMany({ conversationId: testConversation._id });
  }
  
  // Close connections
  console.log('[TEST] Closing queue...');
  await closeQueue();
  
  console.log('[TEST] Closing Redis...');
  await closeRedis();
  
  console.log('[TEST] Closing MongoDB...');
  await mongoose.connection.close();
  
  console.log('[TEST] ✅ Cleanup complete');
}

/**
 * Main test runner
 */
async function main() {
  try {
    // Setup
    await setup();
    
    // Test 1: Enqueue job
    const jobId = await test1EnqueueJob();
    if (!jobId) {
      throw new Error('Failed to enqueue job');
    }
    
    // Wait a moment for job to be visible
    await new Promise(resolve => setTimeout(resolve, 500));
    
    // Test 2: Process job
    const processResult = await test2ProcessJob(jobId);
    if (!processResult.completed) {
      throw new Error('Failed to process job');
    }
    
    // Wait for side effects to complete
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // Test 3: Assert side effects
    await test3AssertSideEffects();
    
    // Test 4: Idempotency
    await test4Idempotency();
    
    // Summary
    console.log('');
    console.log('══════════════════════════════════════════════════════════════════');
    console.log('SUMMARY');
    console.log('══════════════════════════════════════════════════════════════════');
    
    if (allPassed) {
      console.log('✅ All tests PASSED');
      console.log('');
      console.log('Phase 2 is working correctly:');
      console.log('  • Jobs are enqueued and processed');
      console.log('  • Worker executes n8n pre-handoff logic');
      console.log('  • Messages are sent (dry-run mode)');
      console.log('  • Conversation is updated with results');
      console.log('  • Idempotency prevents duplicate sends');
      console.log('');
      console.log('Next: Deploy worker to Render as separate service');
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

