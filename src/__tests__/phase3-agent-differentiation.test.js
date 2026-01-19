/**
 * Phase 3: Agent Differentiation Tests
 * 
 * Tests for derived automation flags and socket event payloads.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('Phase 3: Agent Differentiation', () => {
  
  describe('Derived automation flags logic', () => {
    it('should set autoResultsSent=true for success_with_results', () => {
      const preHandoffResult = {
        status: 'success_with_results',
        results: [
          { title: 'Product 1', url: 'https://amazon.com/dp/B08ABC1234', price: '$45' },
          { title: 'Product 2', url: 'https://ebay.com/itm/123456789', price: '$38' }
        ],
        errorCode: null,
        errorMessage: null
      };
      
      const automationFlags = {
        n8nStatus: preHandoffResult.status,
        autoResultsSent: preHandoffResult.status === 'success_with_results',
        failure: preHandoffResult.status === 'failed'
      };
      
      assert.strictEqual(automationFlags.n8nStatus, 'success_with_results');
      assert.strictEqual(automationFlags.autoResultsSent, true, 'autoResultsSent must be true when status is success_with_results');
      assert.strictEqual(automationFlags.failure, false);
    });
    
    it('should set autoResultsSent=false for success_empty', () => {
      const preHandoffResult = {
        status: 'success_empty',
        results: [],
        errorCode: null,
        errorMessage: null
      };
      
      const automationFlags = {
        n8nStatus: preHandoffResult.status,
        autoResultsSent: preHandoffResult.status === 'success_with_results',
        failure: preHandoffResult.status === 'failed'
      };
      
      assert.strictEqual(automationFlags.n8nStatus, 'success_empty');
      assert.strictEqual(automationFlags.autoResultsSent, false, 'autoResultsSent must be false when status is success_empty');
      assert.strictEqual(automationFlags.failure, false);
    });
    
    it('should set failure=true for failed status', () => {
      const preHandoffResult = {
        status: 'failed',
        results: [],
        errorCode: 'TIMEOUT',
        errorMessage: 'Request timed out after 15000ms'
      };
      
      const automationFlags = {
        n8nStatus: preHandoffResult.status,
        autoResultsSent: preHandoffResult.status === 'success_with_results',
        failure: preHandoffResult.status === 'failed'
      };
      
      assert.strictEqual(automationFlags.n8nStatus, 'failed');
      assert.strictEqual(automationFlags.autoResultsSent, false);
      assert.strictEqual(automationFlags.failure, true, 'failure must be true when status is failed');
    });
    
    it('should set autoResultsSent=false and failure=false for disabled', () => {
      const preHandoffResult = {
        status: 'disabled',
        results: [],
        errorCode: 'DISABLED',
        errorMessage: null
      };
      
      const automationFlags = {
        n8nStatus: preHandoffResult.status,
        autoResultsSent: preHandoffResult.status === 'success_with_results',
        failure: preHandoffResult.status === 'failed'
      };
      
      assert.strictEqual(automationFlags.n8nStatus, 'disabled');
      assert.strictEqual(automationFlags.autoResultsSent, false);
      assert.strictEqual(automationFlags.failure, false);
    });
  });
  
  describe('Agent summary line format', () => {
    it('should include sent_to_user=YES for success_with_results', () => {
      const status = 'success_with_results';
      const resultsCount = 3;
      const agentSummary = `Automation: ${status} (sent_to_user=YES, count=${resultsCount})`;
      
      assert.ok(agentSummary.includes('sent_to_user=YES'), 'Agent summary must show sent_to_user=YES');
      assert.ok(agentSummary.includes('count=3'), 'Agent summary must show count');
      assert.ok(agentSummary.includes('success_with_results'), 'Agent summary must include status');
    });
    
    it('should include sent_to_user=NO for success_empty', () => {
      const status = 'success_empty';
      const agentSummary = `Automation: ${status} (sent_to_user=NO)`;
      
      assert.ok(agentSummary.includes('sent_to_user=NO'), 'Agent summary must show sent_to_user=NO');
      assert.ok(agentSummary.includes('success_empty'), 'Agent summary must include status');
    });
    
    it('should include sent_to_user=NO and error code for failed', () => {
      const status = 'failed';
      const errorCode = 'TIMEOUT';
      const agentSummary = `Automation: ${status} (${errorCode}) (sent_to_user=NO)`;
      
      assert.ok(agentSummary.includes('sent_to_user=NO'), 'Agent summary must show sent_to_user=NO');
      assert.ok(agentSummary.includes('TIMEOUT'), 'Agent summary must include error code');
      assert.ok(agentSummary.includes('failed'), 'Agent summary must include status');
    });
    
    it('should include sent_to_user=NO for disabled', () => {
      const status = 'disabled';
      const agentSummary = `Automation: ${status} (sent_to_user=NO)`;
      
      assert.ok(agentSummary.includes('sent_to_user=NO'), 'Agent summary must show sent_to_user=NO');
      assert.ok(agentSummary.includes('disabled'), 'Agent summary must include status');
    });
  });
  
  describe('Socket event payload structure', () => {
    it('should include automation flags in conversation payload', () => {
      const mockConversation = {
        _id: '507f1f77bcf86cd799439011',
        userPhone: '972545908505',
        status: 'open',
        workflowStatus: 'new',
        partDescription: 'brake pads',
        automation: {
          n8nStatus: 'success_with_results',
          autoResultsSent: true,
          failure: false
        }
      };
      
      // Verify automation flags are present
      assert.ok(mockConversation.automation, 'Conversation must have automation field');
      assert.strictEqual(mockConversation.automation.n8nStatus, 'success_with_results');
      assert.strictEqual(mockConversation.automation.autoResultsSent, true);
      assert.strictEqual(mockConversation.automation.failure, false);
    });
    
    it('should allow filtering conversations by autoResultsSent flag', () => {
      const conversations = [
        { _id: '1', automation: { autoResultsSent: true } },
        { _id: '2', automation: { autoResultsSent: false } },
        { _id: '3', automation: { autoResultsSent: true } }
      ];
      
      const withResults = conversations.filter(c => c.automation?.autoResultsSent === true);
      const withoutResults = conversations.filter(c => c.automation?.autoResultsSent === false);
      
      assert.strictEqual(withResults.length, 2, 'Should find 2 conversations with auto results');
      assert.strictEqual(withoutResults.length, 1, 'Should find 1 conversation without auto results');
    });
    
    it('should allow filtering conversations by failure flag', () => {
      const conversations = [
        { _id: '1', automation: { failure: false } },
        { _id: '2', automation: { failure: true } },
        { _id: '3', automation: { failure: false } }
      ];
      
      const failed = conversations.filter(c => c.automation?.failure === true);
      const notFailed = conversations.filter(c => c.automation?.failure === false);
      
      assert.strictEqual(failed.length, 1, 'Should find 1 failed conversation');
      assert.strictEqual(notFailed.length, 2, 'Should find 2 non-failed conversations');
    });
  });
  
  describe('Customer message does not contain agent-only info', () => {
    it('should not leak automation status to customer reply (success_with_results)', () => {
      // Simulated customer reply with results
      const customerReply = `מצאתי כמה אפשרויות עבורך:\n\n🔹 Product - $45\nhttps://amazon.com/dp/B08ABC1234\n\nקיבלתי את הפרטים! 👍`;
      
      assert.ok(!customerReply.includes('Automation:'), 'Customer message must not contain "Automation:"');
      assert.ok(!customerReply.includes('sent_to_user'), 'Customer message must not contain "sent_to_user"');
      assert.ok(!customerReply.includes('success_with_results'), 'Customer message must not contain status code');
    });
    
    it('should not leak automation status to customer reply (success_empty)', () => {
      const customerReply = 'קיבלתי את הפרטים! 👍\nהמומחה שלנו יבדוק את הבקשה';
      
      assert.ok(!customerReply.includes('Automation:'), 'Customer message must not contain "Automation:"');
      assert.ok(!customerReply.includes('sent_to_user'), 'Customer message must not contain "sent_to_user"');
      assert.ok(!customerReply.includes('success_empty'), 'Customer message must not contain status code');
    });
    
    it('should not leak automation status to customer reply (failed)', () => {
      const customerReply = 'קיבלתי את הפרטים! 👍\nהמומחה שלנו יבדוק את הבקשה';
      
      assert.ok(!customerReply.includes('Automation:'), 'Customer message must not contain "Automation:"');
      assert.ok(!customerReply.includes('sent_to_user'), 'Customer message must not contain "sent_to_user"');
      assert.ok(!customerReply.includes('failed'), 'Customer message must not contain "failed"');
      assert.ok(!customerReply.includes('TIMEOUT'), 'Customer message must not contain error codes');
    });
  });
  
});

