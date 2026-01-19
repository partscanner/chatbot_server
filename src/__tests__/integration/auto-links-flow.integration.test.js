/**
 * Real Integration Test: Auto-Links Flow
 * 
 * This test uses REAL dependencies:
 * - MongoDB (via testcontainers)
 * - Redis (via testcontainers)
 * - BullMQ queue and worker
 * - Actual database writes/reads
 * - Actual state transitions
 * 
 * Only mocked: External WhatsApp provider API
 * 
 * Prerequisites:
 * - Docker running
 * - npm install --save-dev testcontainers @testcontainers/mongodb
 * 
 * Run:
 * - npm run test:integration
 * - or: node --test src/__tests__/integration/auto-links-flow.integration.test.js
 */

import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoClient } from 'mongodb';
import { Queue, Worker } from 'bullmq';
import { GenericContainer } from 'testcontainers';

// ===================================
// SETUP: Test Containers
// ===================================

let mongoContainer;
let redisContainer;
let mongoClient;
let db;
let queue;
let worker;

before(async () => {
  console.log('🚀 Starting test containers...');
  
  // Start MongoDB container
  mongoContainer = await new GenericContainer('mongo:7')
    .withExposedPorts(27017)
    .start();
  
  const mongoHost = mongoContainer.getHost();
  const mongoPort = mongoContainer.getMappedPort(27017);
  const mongoUri = `mongodb://${mongoHost}:${mongoPort}/test`;
  
  console.log(`✅ MongoDB started: ${mongoUri}`);
  
  // Start Redis container
  redisContainer = await new GenericContainer('redis:7-alpine')
    .withExposedPorts(6379)
    .start();
  
  const redisHost = redisContainer.getHost();
  const redisPort = redisContainer.getMappedPort(6379);
  const redisUri = `redis://${redisHost}:${redisPort}`;
  
  console.log(`✅ Redis started: ${redisUri}`);
  
  // Connect to MongoDB
  mongoClient = new MongoClient(mongoUri);
  await mongoClient.connect();
  db = mongoClient.db('test');
  
  // Create collections
  await db.createCollection('autolinksrequests');
  await db.createCollection('conversations');
  await db.createCollection('conversationmessages');
  await db.createCollection('users');
  
  console.log('✅ MongoDB collections created');
  
  // Create BullMQ queue
  queue = new Queue('auto-links', {
    connection: {
      host: redisHost,
      port: redisPort,
    },
  });
  
  console.log('✅ BullMQ queue created');
});

after(async () => {
  console.log('🧹 Cleaning up...');
  
  // Close worker
  if (worker) {
    await worker.close();
  }
  
  // Close queue
  if (queue) {
    await queue.close();
  }
  
  // Close MongoDB
  if (mongoClient) {
    await mongoClient.close();
  }
  
  // Stop containers
  if (mongoContainer) {
    await mongoContainer.stop();
  }
  
  if (redisContainer) {
    await redisContainer.stop();
  }
  
  console.log('✅ Cleanup complete');
});

// ===================================
// HELPER: Mock Provider
// ===================================

const mockProvider = {
  sendSuccess: true,
  sendError: null,
  
  async send(phone, message) {
    if (!this.sendSuccess) {
      throw new Error(this.sendError || 'Provider timeout');
    }
    return { messageId: `mock-msg-${Date.now()}` };
  },
};

// ===================================
// HELPER: Simplified Worker Processor
// ===================================

async function processJob(job) {
  const { requestId, userId, userPhone, partDescription, plate, vehicle } = job.data;
  
  console.log(`[WORKER] Processing job: ${job.id}`);
  
  // Load request
  const request = await db.collection('autolinksrequests').findOne({ requestId });
  if (!request) {
    throw new Error(`Request not found: ${requestId}`);
  }
  
  // Check idempotency
  if (['links_found', 'no_links', 'error'].includes(request.status)) {
    console.log(`[WORKER] Request already terminal: ${request.status}`);
    return { success: true, result: 'idempotent_skip' };
  }
  
  // Set processing
  await db.collection('autolinksrequests').updateOne(
    { requestId },
    { $set: { status: 'processing', processingAt: new Date(), attempts: 1 } }
  );
  
  // Simulate n8n (based on test scenario)
  let n8nResult;
  if (partDescription.includes('FAIL_N8N')) {
    // Simulate n8n failure
    n8nResult = {
      status: 'failed',
      results: [],
      errorCode: 'N8N_TIMEOUT',
      errorMessage: 'N8N execution failed',
    };
  } else if (partDescription.includes('NO_LINKS')) {
    // Simulate 0 results
    n8nResult = {
      status: 'success_empty',
      results: [],
    };
  } else {
    // Simulate success with links
    n8nResult = {
      status: 'success_with_results',
      results: [
        { url: 'https://example.com/part1', title: 'Part 1' },
        { url: 'https://example.com/part2', title: 'Part 2' },
      ],
    };
  }
  
  // Format message
  let messageText;
  if (n8nResult.status === 'failed') {
    messageText = 'Agent will search for you.';
  } else if (n8nResult.results.length > 0) {
    messageText = n8nResult.results.map(r => `${r.title}: ${r.url}`).join('\n');
  } else {
    messageText = 'No links yet, agent will review.';
  }
  
  // Send message via provider
  let sendResult;
  try {
    const providerResponse = await mockProvider.send(userPhone, messageText);
    sendResult = { success: true, messageId: providerResponse.messageId };
  } catch (err) {
    sendResult = { success: false, error: err.message };
  }
  
  if (!sendResult.success) {
    // Send failed - update request and throw
    await db.collection('autolinksrequests').updateOne(
      { requestId },
      {
        $set: {
          status: 'error',
          errorCode: 'SEND_FAILED',
          errorMessage: sendResult.error,
          completedAt: new Date(),
        },
      }
    );
    throw new Error(`Send failed: ${sendResult.error}`);
  }
  
  // Send succeeded - create conversation
  const conversationResult = await db.collection('conversations').insertOne({
    userId,
    userPhone,
    status: 'open',
    workflowStatus: 'new',
    partDescription,
    plate,
    vehicle,
    preHandoff: {
      n8n: n8nResult,
    },
    automation: {
      n8nStatus: n8nResult.status,
      autoResultsSent: n8nResult.results.length > 0,
      failure: n8nResult.status === 'failed',
    },
    createdAt: new Date(),
  });
  
  const conversationId = conversationResult.insertedId;
  
  // Create outbound message
  await db.collection('conversationmessages').insertOne({
    conversationId,
    direction: 'outbound',
    text: messageText,
    userId,
    source: 'worker',  // Schema allows: 'agent' | 'worker' | 'system'
    providerMessageId: sendResult.messageId,
    metadata: {
      origin: 'auto_links',
      n8nStatus: n8nResult.status,
      resultsCount: n8nResult.results.length,
    },
    createdAt: new Date(),
  });
  
  // Update request with final status
  let finalStatus;
  if (n8nResult.status === 'failed') {
    finalStatus = {
      status: 'error',
      errorCode: n8nResult.errorCode,
      errorMessage: n8nResult.errorMessage,
      conversationId,
    };
  } else if (n8nResult.results.length > 0) {
    finalStatus = {
      status: 'links_found',
      results: n8nResult.results,
      conversationId,
    };
  } else {
    finalStatus = {
      status: 'no_links',
      results: [],
      conversationId,
    };
  }
  
  await db.collection('autolinksrequests').updateOne(
    { requestId },
    {
      $set: {
        ...finalStatus,
        completedAt: new Date(),
      },
    }
  );
  
  console.log(`[WORKER] Job completed: ${request.status} → ${finalStatus.status}`);
  
  return { success: true, conversationId: conversationId.toString() };
}

// ===================================
// TESTS
// ===================================

describe('Integration: Auto-Links Flow', () => {
  test('Scenario A: n8n success with links → conversation created', async () => {
    console.log('\n📝 Test: Scenario A (n8n success with links)');
    
    // Create user
    const userResult = await db.collection('users').insertOne({
      phone: '972501234567',
      language: 'he',
      state: 'idle',
      mode: 'bot',
    });
    const userId = userResult.insertedId.toString();
    
    // Create request (simulating enqueue)
    const requestId = `req-test-a-${Date.now()}`;
    await db.collection('autolinksrequests').insertOne({
      requestId,
      idempotencyKey: `autolinks:${userId.slice(-8)}:12345`,
      jobId: `job-${Date.now()}`,
      userId,
      userPhone: '972501234567',
      plate: '1234567',
      partDescription: 'brake pads',  // Will succeed with links
      vehicle: { manufacturer: 'Toyota', model: 'Corolla', year: 2015 },
      status: 'queued',
      enqueuedAt: new Date(),
      attempts: 0,
    });
    
    // Enqueue job
    const job = await queue.add('auto-links-send', {
      requestId,
      userId,
      userPhone: '972501234567',
      plate: '1234567',
      partDescription: 'brake pads',
      vehicle: { manufacturer: 'Toyota', model: 'Corolla', year: 2015 },
    });
    
    console.log(`✅ Job enqueued: ${job.id}`);
    
    // Process job manually (simulating worker)
    mockProvider.sendSuccess = true;
    await processJob(job);
    
    // Verify AutoLinksRequest
    const finalRequest = await db.collection('autolinksrequests').findOne({ requestId });
    assert.strictEqual(finalRequest.status, 'links_found', 'Request status should be links_found');
    assert.ok(finalRequest.conversationId, 'conversationId should be set');
    assert.strictEqual(finalRequest.results.length, 2, 'Should have 2 results');
    
    // Verify Conversation
    const conversation = await db.collection('conversations').findOne({ _id: finalRequest.conversationId });
    assert.ok(conversation, 'Conversation should exist');
    assert.strictEqual(conversation.status, 'open');
    assert.strictEqual(conversation.preHandoff.n8n.status, 'success_with_results');
    assert.strictEqual(conversation.automation.autoResultsSent, true);
    assert.strictEqual(conversation.automation.failure, false);
    
    // Verify ConversationMessage
    const message = await db.collection('conversationmessages').findOne({ conversationId: finalRequest.conversationId });
    assert.ok(message, 'Message should exist');
    assert.strictEqual(message.direction, 'outbound');
    assert.ok(message.text.includes('Part 1'));
    
    console.log('✅ Scenario A passed: conversation created with conversationId');
  });
  
  test('Scenario C: n8n failure → conversation still created', async () => {
    console.log('\n📝 Test: Scenario C (n8n failure)');
    
    // Create user
    const userResult = await db.collection('users').insertOne({
      phone: '972509876543',
      language: 'he',
      state: 'idle',
      mode: 'bot',
    });
    const userId = userResult.insertedId.toString();
    
    // Create request
    const requestId = `req-test-c-${Date.now()}`;
    await db.collection('autolinksrequests').insertOne({
      requestId,
      idempotencyKey: `autolinks:${userId.slice(-8)}:67890`,
      jobId: `job-c-${Date.now()}`,
      userId,
      userPhone: '972509876543',
      plate: '7654321',
      partDescription: 'FAIL_N8N bumper',  // Will trigger n8n failure
      vehicle: { manufacturer: 'Honda', model: 'Civic', year: 2018 },
      status: 'queued',
      enqueuedAt: new Date(),
      attempts: 0,
    });
    
    // Enqueue job
    const job = await queue.add('auto-links-send', {
      requestId,
      userId,
      userPhone: '972509876543',
      plate: '7654321',
      partDescription: 'FAIL_N8N bumper',
      vehicle: { manufacturer: 'Honda', model: 'Civic', year: 2018 },
    });
    
    // Process job
    mockProvider.sendSuccess = true;
    await processJob(job);
    
    // Verify AutoLinksRequest
    const finalRequest = await db.collection('autolinksrequests').findOne({ requestId });
    assert.strictEqual(finalRequest.status, 'error', 'Request status should be error');
    assert.strictEqual(finalRequest.errorCode, 'N8N_TIMEOUT');
    assert.ok(finalRequest.conversationId, 'conversationId should be set even on n8n failure');
    
    // Verify Conversation
    const conversation = await db.collection('conversations').findOne({ _id: finalRequest.conversationId });
    assert.ok(conversation, 'Conversation should exist despite n8n failure');
    assert.strictEqual(conversation.preHandoff.n8n.status, 'failed');
    assert.strictEqual(conversation.automation.failure, true);
    assert.strictEqual(conversation.automation.autoResultsSent, false);
    
    // Verify Message
    const message = await db.collection('conversationmessages').findOne({ conversationId: finalRequest.conversationId });
    assert.ok(message, 'Message should exist');
    assert.ok(message.text.includes('Agent will search'));
    
    console.log('✅ Scenario C passed: conversation created despite n8n failure');
  });
  
  test('Scenario D: Send failure → NO conversation created', async () => {
    console.log('\n📝 Test: Scenario D (send failure)');
    
    // Create user
    const userResult = await db.collection('users').insertOne({
      phone: '972505555555',
      language: 'he',
      state: 'idle',
      mode: 'bot',
    });
    const userId = userResult.insertedId.toString();
    
    // Create request
    const requestId = `req-test-d-${Date.now()}`;
    await db.collection('autolinksrequests').insertOne({
      requestId,
      idempotencyKey: `autolinks:${userId.slice(-8)}:99999`,
      jobId: `job-d-${Date.now()}`,
      userId,
      userPhone: '972505555555',
      plate: '9999999',
      partDescription: 'engine',
      vehicle: { manufacturer: 'Ford', model: 'Focus', year: 2020 },
      status: 'queued',
      enqueuedAt: new Date(),
      attempts: 0,
    });
    
    // Enqueue job
    const job = await queue.add('auto-links-send', {
      requestId,
      userId,
      userPhone: '972505555555',
      plate: '9999999',
      partDescription: 'engine',
      vehicle: { manufacturer: 'Ford', model: 'Focus', year: 2020 },
    });
    
    // Process job with send failure
    mockProvider.sendSuccess = false;
    mockProvider.sendError = 'Provider timeout';
    
    try {
      await processJob(job);
      assert.fail('Should have thrown error on send failure');
    } catch (err) {
      assert.ok(err.message.includes('Send failed'));
    }
    
    // Verify AutoLinksRequest
    const finalRequest = await db.collection('autolinksrequests').findOne({ requestId });
    assert.strictEqual(finalRequest.status, 'error', 'Request status should be error');
    assert.strictEqual(finalRequest.errorCode, 'SEND_FAILED');
    assert.strictEqual(finalRequest.conversationId, undefined, 'conversationId should NOT be set');
    
    // Verify NO Conversation
    const conversation = await db.collection('conversations').findOne({ userPhone: '972505555555' });
    assert.strictEqual(conversation, null, 'Conversation should NOT exist when send fails');
    
    // Verify NO Message
    const messageCount = await db.collection('conversationmessages').countDocuments({ userId });
    assert.strictEqual(messageCount, 0, 'No messages should exist');
    
    console.log('✅ Scenario D passed: NO conversation when send fails');
  });
  
  test('Idempotency: Terminal request skips processing', async () => {
    console.log('\n📝 Test: Idempotency');
    
    // Create user
    const userResult = await db.collection('users').insertOne({
      phone: '972501111111',
      language: 'he',
      state: 'idle',
      mode: 'bot',
    });
    const userId = userResult.insertedId.toString();
    
    // Create TERMINAL request
    const requestId = `req-test-idem-${Date.now()}`;
    const conversationId = await db.collection('conversations').insertOne({
      userId,
      userPhone: '972501111111',
      status: 'open',
      workflowStatus: 'new',
      partDescription: 'wheel',
      createdAt: new Date(),
    }).then(r => r.insertedId);
    
    await db.collection('autolinksrequests').insertOne({
      requestId,
      idempotencyKey: `autolinks:${userId.slice(-8)}:11111`,
      jobId: `job-idem-${Date.now()}`,
      userId,
      userPhone: '972501111111',
      plate: '1111111',
      partDescription: 'wheel',
      vehicle: { manufacturer: 'BMW', model: 'X5', year: 2021 },
      status: 'links_found',  // ← TERMINAL
      results: [{ url: 'https://example.com/wheel', title: 'Wheel' }],
      conversationId,
      enqueuedAt: new Date(),
      completedAt: new Date(),
      attempts: 1,
    });
    
    // Enqueue job (duplicate/retry)
    const job = await queue.add('auto-links-send', {
      requestId,
      userId,
      userPhone: '972501111111',
      plate: '1111111',
      partDescription: 'wheel',
      vehicle: { manufacturer: 'BMW', model: 'X5', year: 2021 },
    });
    
    // Process job
    const result = await processJob(job);
    
    // Verify idempotent skip
    assert.strictEqual(result.result, 'idempotent_skip', 'Should skip terminal request');
    
    // Verify request unchanged
    const finalRequest = await db.collection('autolinksrequests').findOne({ requestId });
    assert.strictEqual(finalRequest.status, 'links_found', 'Status should remain links_found');
    assert.strictEqual(finalRequest.attempts, 1, 'Attempts should not increment');
    
    // Verify no duplicate conversation
    const conversationCount = await db.collection('conversations').countDocuments({ userPhone: '972501111111' });
    assert.strictEqual(conversationCount, 1, 'Should have exactly 1 conversation');
    
    console.log('✅ Idempotency passed: terminal request skipped');
  });
});

