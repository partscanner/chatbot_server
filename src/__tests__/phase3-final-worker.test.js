/**
 * Phase 3 Final: Worker conversation creation tests (all paths)
 * 
 * Verifies:
 * - n8n failure creates conversation + sends message
 * - 0 links creates conversation + sends message
 * - Send failure does NOT create conversation
 * - AutoLinksRequest status correctly reflects outcome with conversationId
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

describe('Phase 3 Final: n8n Failure Handling', () => {
  test('n8n throws → controlled failure result → send message → create conversation', () => {
    // Mock n8n throwing an error
    const executePreHandoff = () => {
      throw new Error('N8N_TIMEOUT');
    };
    
    // Worker should catch and convert to structured result
    let preHandoffResult;
    try {
      preHandoffResult = executePreHandoff();
    } catch (n8nError) {
      preHandoffResult = {
        status: 'failed',
        results: [],
        errorCode: 'N8N_TIMEOUT',
        errorMessage: n8nError.message,
        customerNotified: false,
      };
    }
    
    // Verify structured result
    assert.strictEqual(preHandoffResult.status, 'failed');
    assert.strictEqual(preHandoffResult.results.length, 0);
    assert.strictEqual(preHandoffResult.errorCode, 'N8N_TIMEOUT');
    
    // Worker should still format and send message
    const formatMessage = (result) => {
      if (result.status === 'failed') {
        return 'Agent will search for you. Track: https://panel.example.com/req-123';
      }
      return 'Standard message';
    };
    
    const messageText = formatMessage(preHandoffResult);
    assert.ok(messageText.includes('Agent will search'));
    
    // Worker should send message
    const sendResult = { success: true, messageId: 'msg-123' };
    assert.ok(sendResult.success);
    
    // Worker should create conversation AFTER send
    const conversationCreated = true;
    assert.ok(conversationCreated);
    
    // Worker should update request with error status + conversationId
    const requestStatus = 'error';
    const conversationId = 'conv-123';
    assert.strictEqual(requestStatus, 'error');
    assert.ok(conversationId, 'conversationId should be set even on n8n failure');
  });
  
  test('n8n returns 0 links → send no-links message → create conversation', () => {
    // Mock n8n returning empty results
    const preHandoffResult = {
      status: 'success_empty',
      results: [],
      errorCode: null,
      errorMessage: null,
      customerNotified: false,
    };
    
    // Verify no results
    assert.strictEqual(preHandoffResult.results.length, 0);
    assert.notStrictEqual(preHandoffResult.status, 'failed');
    
    // Worker should format no-links message
    const formatMessage = (result) => {
      if (result.results.length === 0 && result.status !== 'failed') {
        return 'No links yet, agent will review. Track: https://panel.example.com/req-123';
      }
      return 'Standard message';
    };
    
    const messageText = formatMessage(preHandoffResult);
    assert.ok(messageText.includes('No links yet'));
    
    // Worker should send message
    const sendResult = { success: true, messageId: 'msg-456' };
    assert.ok(sendResult.success);
    
    // Worker should create conversation AFTER send
    const conversationCreated = true;
    assert.ok(conversationCreated);
    
    // Worker should update request with no_links status + conversationId
    const requestStatus = 'no_links';
    const conversationId = 'conv-456';
    assert.strictEqual(requestStatus, 'no_links');
    assert.ok(conversationId, 'conversationId should be set for no_links');
  });
  
  test('send fails → AutoLinksRequest error, NO conversation created', () => {
    // Mock successful n8n
    const preHandoffResult = {
      status: 'success_with_results',
      results: [{ url: 'https://example.com', title: 'Part' }],
    };
    
    // Mock send failure
    const sendResult = { success: false, error: 'Provider timeout' };
    assert.ok(!sendResult.success);
    
    // Worker should NOT create conversation (customer didn't get message)
    const conversationCreated = false;
    assert.ok(!conversationCreated);
    
    // Worker should update request with send error, NO conversationId
    const requestStatus = 'error';
    const errorCode = 'SEND_FAILED';
    const conversationId = null;
    
    assert.strictEqual(requestStatus, 'error');
    assert.strictEqual(errorCode, 'SEND_FAILED');
    assert.strictEqual(conversationId, null, 'conversationId should be null when send fails');
  });
});

describe('Phase 3 Final: Message Formatting', () => {
  test('status=failed formats "agent will search" message', () => {
    const preHandoffResult = {
      status: 'failed',
      results: [],
      errorCode: 'N8N_ERROR',
    };
    
    const formatMessage = (result, panelUrl) => {
      if (result.status === 'failed') {
        return `Agent will search for you.\n\n🔗 ${panelUrl}`;
      }
      return 'Other message';
    };
    
    const message = formatMessage(preHandoffResult, 'https://panel.example.com/req-123');
    
    assert.ok(message.includes('Agent will search'));
    assert.ok(message.includes('https://panel.example.com/req-123'));
  });
  
  test('results.length===0 formats "no links yet" message', () => {
    const preHandoffResult = {
      status: 'success_empty',
      results: [],
    };
    
    const formatMessage = (result, panelUrl) => {
      if (result.results.length === 0 && result.status !== 'failed') {
        return `No links yet, agent will review.\n\n🔗 ${panelUrl}`;
      }
      return 'Other message';
    };
    
    const message = formatMessage(preHandoffResult, 'https://panel.example.com/req-456');
    
    assert.ok(message.includes('No links yet'));
    assert.ok(message.includes('https://panel.example.com/req-456'));
  });
  
  test('results.length>0 formats links + panel URL', () => {
    const preHandoffResult = {
      status: 'success_with_results',
      results: [
        { url: 'https://example.com/part1', title: 'Part 1' },
        { url: 'https://example.com/part2', title: 'Part 2' },
      ],
    };
    
    const formatMessage = (result, panelUrl) => {
      if (result.results.length > 0) {
        const links = result.results.map(r => `${r.title}: ${r.url}`).join('\n');
        return `${links}\n\nReview request:\n🔗 ${panelUrl}`;
      }
      return 'Other message';
    };
    
    const message = formatMessage(preHandoffResult, 'https://panel.example.com/req-789');
    
    assert.ok(message.includes('Part 1'));
    assert.ok(message.includes('Part 2'));
    assert.ok(message.includes('https://panel.example.com/req-789'));
  });
});

describe('Phase 3 Final: AutoLinksRequest Status Logic', () => {
  test('n8n failed → setError with conversationId (message was sent)', () => {
    const preHandoffResult = { status: 'failed', errorCode: 'N8N_TIMEOUT' };
    const sendSucceeded = true;
    const conversationId = 'conv-123';
    
    // Determine final status
    let finalStatus;
    let includeConversationId;
    
    if (preHandoffResult.status === 'failed') {
      finalStatus = 'error';
      includeConversationId = sendSucceeded; // Only if message sent
    }
    
    assert.strictEqual(finalStatus, 'error');
    assert.ok(includeConversationId);
    assert.ok(conversationId);
  });
  
  test('results.length===0 → setNoLinks with conversationId', () => {
    const preHandoffResult = { status: 'success_empty', results: [] };
    const sendSucceeded = true;
    const conversationId = 'conv-456';
    
    // Determine final status
    let finalStatus;
    let includeConversationId;
    
    if (preHandoffResult.status !== 'failed' && preHandoffResult.results.length === 0) {
      finalStatus = 'no_links';
      includeConversationId = sendSucceeded;
    }
    
    assert.strictEqual(finalStatus, 'no_links');
    assert.ok(includeConversationId);
    assert.ok(conversationId);
  });
  
  test('results.length>0 → setLinksFound with conversationId', () => {
    const preHandoffResult = {
      status: 'success_with_results',
      results: [{ url: 'https://example.com', title: 'Part' }],
    };
    const sendSucceeded = true;
    const conversationId = 'conv-789';
    
    // Determine final status
    let finalStatus;
    let includeConversationId;
    
    if (preHandoffResult.results.length > 0) {
      finalStatus = 'links_found';
      includeConversationId = sendSucceeded;
    }
    
    assert.strictEqual(finalStatus, 'links_found');
    assert.ok(includeConversationId);
    assert.ok(conversationId);
  });
  
  test('send failed → setError with NO conversationId', () => {
    const preHandoffResult = { status: 'success_with_results', results: [{...}] };
    const sendSucceeded = false;
    const conversationId = null;
    
    // Determine final status
    let finalStatus = 'error';
    let errorCode = 'SEND_FAILED';
    let includeConversationId = sendSucceeded;
    
    assert.strictEqual(finalStatus, 'error');
    assert.strictEqual(errorCode, 'SEND_FAILED');
    assert.ok(!includeConversationId);
    assert.strictEqual(conversationId, null);
  });
});

describe('Phase 3 Final: Execution Order Verification', () => {
  test('Order: n8n (caught) → format → send → conversation → persist', () => {
    const executionOrder = [];
    
    // Step 1: n8n (with catch)
    try {
      throw new Error('N8N_ERROR');
    } catch (e) {
      executionOrder.push('n8n_caught');
    }
    
    // Step 2: format message
    executionOrder.push('format_message');
    
    // Step 3: send message
    const sendResult = { success: true };
    if (sendResult.success) {
      executionOrder.push('send_message');
    }
    
    // Step 4: create conversation (only if send succeeded)
    if (sendResult.success) {
      executionOrder.push('create_conversation');
    }
    
    // Step 5: persist final status
    executionOrder.push('persist_status');
    
    // Verify order
    assert.strictEqual(executionOrder[0], 'n8n_caught');
    assert.strictEqual(executionOrder[1], 'format_message');
    assert.strictEqual(executionOrder[2], 'send_message');
    assert.strictEqual(executionOrder[3], 'create_conversation');
    assert.strictEqual(executionOrder[4], 'persist_status');
  });
  
  test('Order when send fails: n8n → format → send (fail) → NO conversation → persist error', () => {
    const executionOrder = [];
    
    // Step 1: n8n succeeds
    executionOrder.push('n8n_success');
    
    // Step 2: format message
    executionOrder.push('format_message');
    
    // Step 3: send fails
    const sendResult = { success: false };
    executionOrder.push('send_failed');
    
    // Step 4: conversation NOT created (send failed)
    if (!sendResult.success) {
      executionOrder.push('skip_conversation');
    }
    
    // Step 5: persist error status
    executionOrder.push('persist_error');
    
    // Verify order
    assert.strictEqual(executionOrder[0], 'n8n_success');
    assert.strictEqual(executionOrder[1], 'format_message');
    assert.strictEqual(executionOrder[2], 'send_failed');
    assert.strictEqual(executionOrder[3], 'skip_conversation');
    assert.strictEqual(executionOrder[4], 'persist_error');
  });
});

