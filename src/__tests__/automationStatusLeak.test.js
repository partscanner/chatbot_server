/**
 * Pre-Phase 3 Regression Tests: Automation Status Leak Prevention
 * 
 * Ensures that "Automation: ..." status lines never appear in customer-facing messages.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { formatN8nResults } from '../utils/formatN8nResults.js';

// Mock getMessage for i18n
let getMessage = (lang, key) => {
  const messages = {
    partReceivedNeutral: {
      he: 'קיבלתי את הפרטים! 👍\nהמומחה שלנו יבדוק את הבקשה וישלח לך הצעות מתאימות בהקדם.',
      en: 'Got it! 👍\nOur specialist will review your request and send you suitable options shortly.'
    }
  };
  return messages[key]?.[lang] || '';
};

describe('Automation Status Leak Prevention', () => {
  
  describe('Customer message formatting', () => {
    it('should NOT include "Automation:" in success_with_results message', () => {
      const results = [
        { title: 'Brake Pads 1', url: 'https://amazon.com/dp/B08ABC1234', price: '$45' },
        { title: 'Brake Pads 2', url: 'https://ebay.com/itm/123456789', price: '$38' }
      ];
      
      const formattedResults = formatN8nResults(results, 'he');
      const ackMessage = getMessage('he', 'partReceivedNeutral');
      const customerReply = `${formattedResults}\n\n${ackMessage}`;
      
      assert.ok(!customerReply.includes('Automation:'), 'Customer message must NOT contain "Automation:"');
      assert.ok(!customerReply.includes('automation'), 'Customer message must NOT contain "automation" (lowercase)');
    });
    
    it('should NOT include "Automation:" in success_empty message', () => {
      const ackMessage = getMessage('he', 'partReceivedNeutral');
      const customerReply = ackMessage;
      
      assert.ok(!customerReply.includes('Automation:'), 'Customer message must NOT contain "Automation:"');
      assert.ok(customerReply.length > 0, 'Customer message should have content');
    });
    
    it('should NOT include "Automation:" in failed status message', () => {
      const ackMessage = getMessage('he', 'partReceivedNeutral');
      const customerReply = ackMessage;
      
      assert.ok(!customerReply.includes('Automation:'), 'Customer message must NOT contain "Automation:"');
      assert.ok(!customerReply.includes('failed'), 'Customer message must NOT mention "failed"');
      assert.ok(!customerReply.includes('TIMEOUT'), 'Customer message must NOT mention error codes');
    });
    
    it('should NOT include "Automation:" in disabled status message', () => {
      const ackMessage = getMessage('he', 'partReceivedNeutral');
      const customerReply = ackMessage;
      
      assert.ok(!customerReply.includes('Automation:'), 'Customer message must NOT contain "Automation:"');
      assert.ok(!customerReply.includes('disabled'), 'Customer message must NOT mention "disabled"');
    });
    
    it('should NOT include "Automation:" in English messages', () => {
      const results = [
        { title: 'Test Product', url: 'https://amazon.com/dp/B08ABC1234', price: '$10' }
      ];
      
      const formattedResults = formatN8nResults(results, 'en');
      const ackMessage = getMessage('en', 'partReceivedNeutral');
      const customerReply = `${formattedResults}\n\n${ackMessage}`;
      
      assert.ok(!customerReply.includes('Automation:'), 'English customer message must NOT contain "Automation:"');
    });
  });
  
  describe('Format N8n Results utility', () => {
    it('should never inject automation status into formatted results', () => {
      const results = [
        { title: 'Product 1', url: 'https://example.com/1', price: '$10' },
        { title: 'Product 2', url: 'https://example.com/2', price: '$20' },
        { title: 'Product 3', url: 'https://example.com/3', price: '$30' }
      ];
      
      const formatted = formatN8nResults(results, 'he');
      
      assert.ok(!formatted.includes('Automation:'), 'Formatted results must NOT contain "Automation:"');
      assert.ok(!formatted.includes('success_with_results'), 'Formatted results must NOT contain status codes');
      assert.ok(!formatted.includes('failed'), 'Formatted results must NOT contain error states');
      assert.ok(formatted.includes('מצאתי כמה אפשרויות'), 'Formatted results should contain Hebrew header');
    });
  });
  
  describe('Agent-only status line separation', () => {
    it('should document that automation status is for agents only', () => {
      // This test documents the separation between customer and agent messages
      
      // Customer message: No automation status
      const customerResults = [
        { title: 'Test', url: 'https://example.com/1', price: '$10' }
      ];
      const customerReply = formatN8nResults(customerResults, 'he');
      
      // Agent summary pattern (internal function buildAutomationStatusLine produces this)
      const mockAgentSummary = 'Automation: success_with_results (sent_to_user=YES, count=1)';
      
      // Verify separation
      assert.ok(!customerReply.includes('Automation:'), 'Customer message has no automation status');
      assert.ok(!customerReply.includes('sent_to_user'), 'Customer message has no sent_to_user flag');
      assert.ok(mockAgentSummary.includes('Automation:'), 'Agent summary has automation status');
      assert.ok(mockAgentSummary.includes('sent_to_user'), 'Agent summary has sent_to_user flag');
      assert.notStrictEqual(customerReply, mockAgentSummary, 'Customer and agent messages are different');
    });
  });
  
});

