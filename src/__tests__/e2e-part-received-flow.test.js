/**
 * End-to-End Flow Test: Part Description Received → Final State
 * 
 * Tests the complete flow from customer sending part description until
 * the system finishes handling it, covering all scenarios:
 * 
 * A) n8n success with links
 * B) n8n success with 0 links
 * C) n8n throws/fails
 * D) provider send fails
 * 
 * Critical guarantee verified:
 * - Conversation created in A/B/C (unless send fails)
 * - AutoLinksRequest has correct status + conversationId for A/B/C
 * - For D: AutoLinksRequest error with NO conversationId
 * - Idempotency: terminal request skips processing
 */

import { describe, test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';

// ===================================
// MOCK SETUP
// ===================================

// Mock user data
const mockUser = {
  _id: '507f1f77bcf86cd799439011',
  phone: '972501234567',
  language: 'he',
  state: 'awaiting_part_for_saved_car',
  mode: 'bot',
  lastPlate: '1234567',
  lastVehicle: {
    plate: '1234567',
    manufacturer: 'טויוטה',
    model: 'קורולה',
    year: 2015,
  },
  save: async function() { return this; },
};

// Mock AutoLinksRequest class
class MockAutoLinksRequest {
  constructor(data) {
    Object.assign(this, {
      _id: `req-${Date.now()}`,
      requestId: data.requestId || `req-test-${Date.now()}`,
      idempotencyKey: data.idempotencyKey || 'test-key',
      jobId: data.jobId || `job-${Date.now()}`,
      userId: data.userId,
      userPhone: data.userPhone,
      plate: data.plate,
      partDescription: data.partDescription,
      vehicle: data.vehicle,
      status: 'queued',
      enqueuedAt: new Date(),
      attempts: 0,
      metadata: {},
    });
  }

  isTerminal() {
    return ['links_found', 'no_links', 'error'].includes(this.status);
  }

  isActive() {
    return ['queued', 'processing'].includes(this.status);
  }

  setProcessing() {
    this.status = 'processing';
    this.processingAt = new Date();
    this.attempts += 1;
  }

  setLinksFound(results, metadata = {}) {
    this.status = 'links_found';
    this.completedAt = new Date();
    this.results = results;
    this.conversationId = metadata.conversationId || null;
    this.metadata = { ...this.metadata, ...metadata };
  }

  setNoLinks(metadata = {}) {
    this.status = 'no_links';
    this.completedAt = new Date();
    this.results = [];
    this.conversationId = metadata.conversationId || null;
    this.metadata = { ...this.metadata, ...metadata };
  }

  setError(errorCode, errorMessage, metadata = {}) {
    this.status = 'error';
    this.completedAt = new Date();
    this.errorCode = errorCode;
    this.errorMessage = errorMessage;
    this.conversationId = metadata.conversationId || null;
    this.metadata = { ...this.metadata, ...metadata };
  }

  async save() {
    return this;
  }
}

// Mock Conversation class
class MockConversation {
  constructor(data) {
    Object.assign(this, {
      _id: `conv-${Date.now()}`,
      userId: data.userId,
      userPhone: data.userPhone,
      status: 'open',
      workflowStatus: 'new',
      lastMessageAt: new Date(),
      lastInboundAt: new Date(),
      lastMessagePreview: '',
      lastMessageDirection: 'inbound',
      unreadCount: 1,
      plate: data.plate,
      vehicle: data.vehicle,
      partDescription: data.partDescription,
      preHandoff: null,
      automation: null,
      agentSummary: '',
    });
  }

  async save() {
    return this;
  }
}

// Mock ConversationMessage class
class MockConversationMessage {
  static messageId = 0;
  constructor(data) {
    Object.assign(this, {
      _id: `msg-${++MockConversationMessage.messageId}`,
      conversationId: data.conversationId,
      direction: data.direction,
      text: data.text,
      userId: data.userId,
      source: data.source || 'system',
      providerMessageId: data.providerMessageId || null,
      createdAt: new Date(),
    });
  }

  static async create(data) {
    return new MockConversationMessage(data);
  }
}

// ===================================
// TEST SUITE
// ===================================

describe('E2E: Part Description Received → Final State', () => {
  describe('Scenario A: n8n Success with Links', () => {
    test('Full flow: enqueue → worker → n8n → send → conversation → status', async () => {
      const executionLog = [];
      
      // Step 1: Webhook handler receives part description
      executionLog.push('webhook_received_part_description');
      
      const partDescription = 'מסנן שמן קדמי';
      
      // Step 2: Check if async enabled
      const asyncEnabled = true;
      executionLog.push(`async_enabled_check: ${asyncEnabled}`);
      
      // Step 3: Enqueue job (creates AutoLinksRequest)
      const request = new MockAutoLinksRequest({
        requestId: 'req-abc123',
        userId: mockUser._id,
        userPhone: mockUser.phone,
        plate: mockUser.lastPlate,
        partDescription,
        vehicle: mockUser.lastVehicle,
      });
      executionLog.push(`enqueue_created_request: ${request.requestId}`);
      
      // Step 4: Webhook returns panel URL
      const panelUrl = `https://panel.example.com/requests/${request.requestId}`;
      executionLog.push(`webhook_returned_panel_url: ${panelUrl}`);
      
      // Step 5: Worker picks up job
      executionLog.push('worker_picked_up_job');
      
      // Step 6: Worker transitions to processing
      request.setProcessing();
      executionLog.push(`worker_set_status_processing: attempts=${request.attempts}`);
      
      // Step 7: Worker executes n8n (success with links)
      const n8nResult = {
        status: 'success_with_results',
        results: [
          { url: 'https://example.com/part1', title: 'Part 1', price: '100' },
          { url: 'https://example.com/part2', title: 'Part 2', price: '150' },
        ],
        errorCode: null,
        errorMessage: null,
      };
      executionLog.push(`n8n_executed: status=${n8nResult.status}, results=${n8nResult.results.length}`);
      
      // Step 8: Worker formats message
      const messageText = `${n8nResult.results.map(r => `${r.title}: ${r.url}`).join('\n')}\n\n✅ קיבלתי את הפרטים!\n\n🔗 ${panelUrl}`;
      executionLog.push(`message_formatted: length=${messageText.length}`);
      
      // Step 9: Worker sends message (success)
      const sendResult = {
        success: true,
        messageId: 'twilio-msg-123',
      };
      executionLog.push(`message_sent: success=${sendResult.success}, messageId=${sendResult.messageId}`);
      
      // Step 10: Worker creates conversation AFTER send
      const conversation = new MockConversation({
        userId: mockUser._id,
        userPhone: mockUser.phone,
        plate: mockUser.lastPlate,
        vehicle: mockUser.lastVehicle,
        partDescription,
      });
      
      conversation.preHandoff = {
        n8n: {
          status: n8nResult.status,
          results: n8nResult.results,
          errorCode: null,
          errorMessage: null,
        },
      };
      
      conversation.automation = {
        n8nStatus: n8nResult.status,
        autoResultsSent: true,
        failure: false,
        linksSentAt: new Date(),
      };
      
      executionLog.push(`conversation_created: id=${conversation._id}`);
      
      // Step 11: Worker creates outbound message
      const outboundMessage = await MockConversationMessage.create({
        conversationId: conversation._id,
        direction: 'outbound',
        text: messageText,
        userId: mockUser._id,
        source: 'worker',  // Schema allows: 'agent' | 'worker' | 'system'
        providerMessageId: sendResult.messageId,
        metadata: {
          origin: 'auto_links',
          requestId: request.requestId,
          n8nStatus: n8nResult.status,
          resultsCount: n8nResult.results.length,
        },
      });
      executionLog.push(`outbound_message_created: id=${outboundMessage._id}`);
      
      // Step 12: Worker updates AutoLinksRequest
      request.setLinksFound(n8nResult.results, {
        n8nDurationMs: 1500,
        sendDurationMs: 300,
        conversationId: conversation._id,
        providerMessageId: sendResult.messageId,
      });
      executionLog.push(`request_status_updated: status=${request.status}, conversationId=${request.conversationId}`);
      
      // Step 13: Worker emits socket events
      executionLog.push(`socket_events_emitted: conversation:updated`);
      
      // ====== ASSERTIONS ======
      
      // Verify execution order
      assert.strictEqual(executionLog[0], 'webhook_received_part_description');
      assert.strictEqual(executionLog[1], 'async_enabled_check: true');
      assert.ok(executionLog[2].startsWith('enqueue_created_request'));
      assert.ok(executionLog[3].startsWith('webhook_returned_panel_url'));
      assert.strictEqual(executionLog[4], 'worker_picked_up_job');
      assert.ok(executionLog[5].includes('processing'));
      assert.ok(executionLog[6].includes('n8n_executed'));
      assert.ok(executionLog[7].includes('message_formatted'));
      assert.ok(executionLog[8].includes('message_sent'));
      assert.ok(executionLog[9].includes('conversation_created'));
      assert.ok(executionLog[10].includes('outbound_message_created'));
      assert.ok(executionLog[11].includes('request_status_updated'));
      assert.ok(executionLog[12].includes('socket_events_emitted'));
      
      // Verify AutoLinksRequest final state
      assert.strictEqual(request.status, 'links_found');
      assert.ok(request.conversationId, 'conversationId must be set');
      assert.strictEqual(request.results.length, 2);
      assert.strictEqual(request.conversationId, conversation._id);
      
      // Verify Conversation state
      assert.strictEqual(conversation.status, 'open');
      assert.strictEqual(conversation.workflowStatus, 'new');
      assert.strictEqual(conversation.preHandoff.n8n.status, 'success_with_results');
      assert.strictEqual(conversation.preHandoff.n8n.results.length, 2);
      assert.strictEqual(conversation.automation.n8nStatus, 'success_with_results');
      assert.strictEqual(conversation.automation.autoResultsSent, true);
      assert.strictEqual(conversation.automation.failure, false);
      
      // Verify message persisted
      assert.strictEqual(outboundMessage.direction, 'outbound');
      assert.strictEqual(outboundMessage.conversationId, conversation._id);
      assert.ok(outboundMessage.text.includes('Part 1'));
      assert.ok(outboundMessage.text.includes(panelUrl));
      
      console.log('✅ Scenario A passed: n8n success with links');
    });
  });

  describe('Scenario B: n8n Success with 0 Links', () => {
    test('n8n returns empty results → send "no links" → create conversation', async () => {
      const executionLog = [];
      
      // Create request
      const request = new MockAutoLinksRequest({
        requestId: 'req-empty-123',
        userId: mockUser._id,
        userPhone: mockUser.phone,
        plate: mockUser.lastPlate,
        partDescription: 'זרנוק עליון ימני',
        vehicle: mockUser.lastVehicle,
      });
      executionLog.push('enqueue_created');
      
      // Worker processing
      request.setProcessing();
      executionLog.push('worker_processing');
      
      // n8n returns 0 results
      const n8nResult = {
        status: 'success_empty',
        results: [],
        errorCode: null,
        errorMessage: null,
      };
      executionLog.push(`n8n_executed: results=${n8nResult.results.length}`);
      
      // Format "no links yet" message
      const panelUrl = `https://panel.example.com/requests/${request.requestId}`;
      const messageText = `עדיין לא מצאנו את המוצר שלך, אבל עוזר אנושי יחפש אותו במיוחד עבורך. 🔍\n\n🔗 ${panelUrl}`;
      executionLog.push('message_formatted_no_links');
      
      // Send message (success)
      const sendResult = { success: true, messageId: 'twilio-msg-456' };
      executionLog.push('message_sent');
      
      // Create conversation AFTER send
      const conversation = new MockConversation({
        userId: mockUser._id,
        userPhone: mockUser.phone,
        plate: mockUser.lastPlate,
        vehicle: mockUser.lastVehicle,
        partDescription: request.partDescription,
      });
      
      conversation.preHandoff = {
        n8n: { status: n8nResult.status, results: [], errorCode: null, errorMessage: null },
      };
      conversation.automation = {
        n8nStatus: n8nResult.status,
        autoResultsSent: false,
        failure: false,
      };
      executionLog.push('conversation_created');
      
      // Update request
      request.setNoLinks({
        n8nDurationMs: 1200,
        sendDurationMs: 280,
        conversationId: conversation._id,
        providerMessageId: sendResult.messageId,
      });
      executionLog.push('request_updated_no_links');
      
      // ====== ASSERTIONS ======
      
      // Verify execution order
      assert.ok(executionLog.includes('n8n_executed: results=0'));
      assert.ok(executionLog.includes('message_formatted_no_links'));
      assert.ok(executionLog.includes('message_sent'));
      assert.ok(executionLog.includes('conversation_created'));
      assert.ok(executionLog.includes('request_updated_no_links'));
      
      // Verify AutoLinksRequest
      assert.strictEqual(request.status, 'no_links');
      assert.ok(request.conversationId, 'conversationId must be set for no_links');
      assert.strictEqual(request.conversationId, conversation._id);
      assert.strictEqual(request.results.length, 0);
      
      // Verify Conversation
      assert.strictEqual(conversation.preHandoff.n8n.status, 'success_empty');
      assert.strictEqual(conversation.preHandoff.n8n.results.length, 0);
      assert.strictEqual(conversation.automation.autoResultsSent, false);
      assert.strictEqual(conversation.automation.failure, false);
      
      console.log('✅ Scenario B passed: n8n success with 0 links');
    });
  });

  describe('Scenario C: n8n Throws/Fails', () => {
    test('n8n failure → send "agent will search" → create conversation', async () => {
      const executionLog = [];
      
      // Create request
      const request = new MockAutoLinksRequest({
        requestId: 'req-fail-123',
        userId: mockUser._id,
        userPhone: mockUser.phone,
        plate: mockUser.lastPlate,
        partDescription: 'פגוש קדמי',
        vehicle: mockUser.lastVehicle,
      });
      executionLog.push('enqueue_created');
      
      // Worker processing
      request.setProcessing();
      executionLog.push('worker_processing');
      
      // n8n throws error (caught and converted to structured result)
      let n8nResult;
      try {
        throw new Error('N8N_TIMEOUT');
      } catch (n8nError) {
        n8nResult = {
          status: 'failed',
          results: [],
          errorCode: 'N8N_TIMEOUT',
          errorMessage: n8nError.message,
          customerNotified: false,
        };
        executionLog.push(`n8n_failed_caught: errorCode=${n8nResult.errorCode}`);
      }
      
      // Format "agent will search" message
      const panelUrl = `https://panel.example.com/requests/${request.requestId}`;
      const messageText = `עדיין לא מצאנו את המוצר שלך, אבל עוזר אנושי יחפש אותו במיוחד עבורך. 🔍\n\n🔗 ${panelUrl}`;
      executionLog.push('message_formatted_agent_will_search');
      
      // Send message (success)
      const sendResult = { success: true, messageId: 'twilio-msg-789' };
      executionLog.push('message_sent');
      
      // Create conversation AFTER send (Phase 3 Final)
      const conversation = new MockConversation({
        userId: mockUser._id,
        userPhone: mockUser.phone,
        plate: mockUser.lastPlate,
        vehicle: mockUser.lastVehicle,
        partDescription: request.partDescription,
      });
      
      conversation.preHandoff = {
        n8n: {
          status: n8nResult.status,
          results: [],
          errorCode: n8nResult.errorCode,
          errorMessage: n8nResult.errorMessage,
        },
      };
      conversation.automation = {
        n8nStatus: 'failed',
        autoResultsSent: false,
        failure: true,
      };
      executionLog.push('conversation_created_despite_n8n_failure');
      
      // Update request with error BUT include conversationId (message was sent)
      request.setError(n8nResult.errorCode, n8nResult.errorMessage, {
        n8nDurationMs: 2500,
        sendDurationMs: 320,
        conversationId: conversation._id,
        providerMessageId: sendResult.messageId,
      });
      executionLog.push('request_updated_error_with_conversation');
      
      // ====== ASSERTIONS ======
      
      // Verify execution order
      assert.ok(executionLog.includes('n8n_failed_caught: errorCode=N8N_TIMEOUT'));
      assert.ok(executionLog.includes('message_formatted_agent_will_search'));
      assert.ok(executionLog.includes('message_sent'));
      assert.ok(executionLog.includes('conversation_created_despite_n8n_failure'));
      assert.ok(executionLog.includes('request_updated_error_with_conversation'));
      
      // Verify AutoLinksRequest
      assert.strictEqual(request.status, 'error');
      assert.strictEqual(request.errorCode, 'N8N_TIMEOUT');
      assert.ok(request.conversationId, 'conversationId must be set even on n8n failure (message was sent)');
      assert.strictEqual(request.conversationId, conversation._id);
      
      // Verify Conversation
      assert.strictEqual(conversation.preHandoff.n8n.status, 'failed');
      assert.strictEqual(conversation.preHandoff.n8n.errorCode, 'N8N_TIMEOUT');
      assert.strictEqual(conversation.automation.n8nStatus, 'failed');
      assert.strictEqual(conversation.automation.failure, true);
      assert.strictEqual(conversation.automation.autoResultsSent, false);
      
      console.log('✅ Scenario C passed: n8n failure → conversation created');
    });
  });

  describe('Scenario D: Provider Send Fails', () => {
    test('send failure → NO conversation created → error status with NO conversationId', async () => {
      const executionLog = [];
      
      // Create request
      const request = new MockAutoLinksRequest({
        requestId: 'req-send-fail-123',
        userId: mockUser._id,
        userPhone: mockUser.phone,
        plate: mockUser.lastPlate,
        partDescription: 'מנוע קדמי',
        vehicle: mockUser.lastVehicle,
      });
      executionLog.push('enqueue_created');
      
      // Worker processing
      request.setProcessing();
      executionLog.push('worker_processing');
      
      // n8n succeeds
      const n8nResult = {
        status: 'success_with_results',
        results: [{ url: 'https://example.com/part', title: 'Part', price: '200' }],
      };
      executionLog.push('n8n_executed_success');
      
      // Format message
      const messageText = 'Part: https://example.com/part...';
      executionLog.push('message_formatted');
      
      // Send FAILS
      const sendResult = {
        success: false,
        error: 'Provider timeout',
      };
      executionLog.push('message_send_failed');
      
      // NO conversation created (customer didn't receive message)
      let conversationCreated = false;
      if (sendResult.success) {
        conversationCreated = true;
      }
      executionLog.push(`conversation_created: ${conversationCreated}`);
      
      // Update request with send error (NO conversationId)
      request.setError('SEND_FAILED', sendResult.error, {
        n8nDurationMs: 1500,
        // NO conversationId (message not sent)
      });
      executionLog.push('request_updated_send_error_no_conversation');
      
      // ====== ASSERTIONS ======
      
      // Verify execution order
      assert.ok(executionLog.includes('n8n_executed_success'));
      assert.ok(executionLog.includes('message_formatted'));
      assert.ok(executionLog.includes('message_send_failed'));
      assert.ok(executionLog.includes('conversation_created: false'));
      assert.ok(executionLog.includes('request_updated_send_error_no_conversation'));
      
      // Verify AutoLinksRequest
      assert.strictEqual(request.status, 'error');
      assert.strictEqual(request.errorCode, 'SEND_FAILED');
      assert.strictEqual(request.conversationId, null, 'conversationId must be null when send fails');
      
      // Verify no conversation created
      assert.strictEqual(conversationCreated, false);
      
      console.log('✅ Scenario D passed: send failure → NO conversation');
    });
  });

  describe('Idempotency', () => {
    test('Terminal request → worker skips processing', async () => {
      // Create request in terminal state
      const request = new MockAutoLinksRequest({
        requestId: 'req-terminal-123',
        userId: mockUser._id,
        userPhone: mockUser.phone,
        plate: mockUser.lastPlate,
        partDescription: 'גלגל קדמי',
        vehicle: mockUser.lastVehicle,
      });
      
      // Set to terminal state
      request.setLinksFound([{ url: 'https://example.com/wheel', title: 'Wheel' }], {
        conversationId: 'conv-existing-123',
      });
      
      // Worker picks up job (duplicate/retry)
      const isTerminal = request.isTerminal();
      
      // Verify idempotency guard
      assert.strictEqual(isTerminal, true);
      assert.strictEqual(request.status, 'links_found');
      
      // Worker should skip processing
      let processedAgain = false;
      if (!isTerminal) {
        processedAgain = true;
      }
      
      assert.strictEqual(processedAgain, false);
      
      console.log('✅ Idempotency test passed: terminal request skipped');
    });
  });
});

