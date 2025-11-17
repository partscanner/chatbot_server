import { describe, it } from 'node:test';
import assert from 'node:assert';
import { parseWhatsAppWebhook } from '../utils/webhookParser.js';
import { VEHICLE_CHOICE_REUSE_ID, VEHICLE_CHOICE_CHANGE_ID } from '../constants/whatsappButtons.js';

/**
 * Unit Tests for webhookParser.js
 * 
 * Tests the parsing of WhatsApp webhook payloads, including:
 * - Text messages
 * - Interactive button replies
 * - Button ID to text mapping
 */

describe('webhookParser.js', () => {
  
  describe('parseWhatsAppWebhook - Interactive Button Replies', () => {
    
    it('should parse button reply "vehicle_reuse" as text "1"', () => {
      const mockPayload = {
        object: 'whatsapp_business_account',
        entry: [{
          changes: [{
            field: 'messages',
            value: {
              messages: [{
                id: 'wamid.test123',
                from: '972501234567',
                timestamp: '1700000000',
                type: 'interactive',
                interactive: {
                  type: 'button_reply',
                  button_reply: {
                    id: VEHICLE_CHOICE_REUSE_ID,
                    title: 'Search parts for this car'
                  }
                }
              }]
            }
          }]
        }]
      };
      
      const result = parseWhatsAppWebhook(mockPayload);
      
      assert.strictEqual(result.length, 1, 'Should parse one message');
      assert.strictEqual(result[0].text, '1', 'Button should be mapped to "1"');
      assert.strictEqual(result[0].type, 'text', 'Type should be "text"');
      assert.strictEqual(result[0].from, '972501234567', 'From should match');
      assert.strictEqual(result[0].messageId, 'wamid.test123', 'Message ID should match');
      assert.strictEqual(result[0].originalButtonId, VEHICLE_CHOICE_REUSE_ID, 'Original button ID should be preserved');
      assert.strictEqual(result[0].originalButtonTitle, 'Search parts for this car', 'Original button title should be preserved');
    });
    
    it('should parse button reply "vehicle_change" as text "2"', () => {
      const mockPayload = {
        object: 'whatsapp_business_account',
        entry: [{
          changes: [{
            field: 'messages',
            value: {
              messages: [{
                id: 'wamid.test456',
                from: '972509876543',
                timestamp: '1700000001',
                type: 'interactive',
                interactive: {
                  type: 'button_reply',
                  button_reply: {
                    id: VEHICLE_CHOICE_CHANGE_ID,
                    title: 'Change vehicle'
                  }
                }
              }]
            }
          }]
        }]
      };
      
      const result = parseWhatsAppWebhook(mockPayload);
      
      assert.strictEqual(result.length, 1, 'Should parse one message');
      assert.strictEqual(result[0].text, '2', 'Button should be mapped to "2"');
      assert.strictEqual(result[0].type, 'text', 'Type should be "text"');
      assert.strictEqual(result[0].from, '972509876543', 'From should match');
      assert.strictEqual(result[0].originalButtonId, VEHICLE_CHOICE_CHANGE_ID, 'Original button ID should be preserved');
    });
    
    it('should handle unknown button IDs gracefully', () => {
      const mockPayload = {
        object: 'whatsapp_business_account',
        entry: [{
          changes: [{
            field: 'messages',
            value: {
              messages: [{
                id: 'wamid.test789',
                from: '972501111111',
                timestamp: '1700000002',
                type: 'interactive',
                interactive: {
                  type: 'button_reply',
                  button_reply: {
                    id: 'unknown_button_id',
                    title: 'Unknown Button'
                  }
                }
              }]
            }
          }]
        }]
      };
      
      const result = parseWhatsAppWebhook(mockPayload);
      
      assert.strictEqual(result.length, 1, 'Should parse one message');
      assert.strictEqual(result[0].text, 'Unknown Button', 'Unknown button should use title as text');
      assert.strictEqual(result[0].type, 'text', 'Type should be "text"');
      assert.strictEqual(result[0].originalButtonId, 'unknown_button_id', 'Original button ID should be preserved');
    });
    
    it('should handle multiple messages including button replies', () => {
      const mockPayload = {
        object: 'whatsapp_business_account',
        entry: [{
          changes: [{
            field: 'messages',
            value: {
              messages: [
                {
                  id: 'wamid.text1',
                  from: '972501234567',
                  timestamp: '1700000000',
                  type: 'text',
                  text: {
                    body: 'Hello'
                  }
                },
                {
                  id: 'wamid.button1',
                  from: '972501234567',
                  timestamp: '1700000001',
                  type: 'interactive',
                  interactive: {
                    type: 'button_reply',
                    button_reply: {
                      id: VEHICLE_CHOICE_REUSE_ID,
                      title: 'Search parts for this car'
                    }
                  }
                }
              ]
            }
          }]
        }]
      };
      
      const result = parseWhatsAppWebhook(mockPayload);
      
      assert.strictEqual(result.length, 2, 'Should parse two messages');
      assert.strictEqual(result[0].text, 'Hello', 'First message should be plain text');
      assert.strictEqual(result[1].text, '1', 'Second message should be mapped button');
    });
  });
  
  describe('parseWhatsAppWebhook - Backward Compatibility', () => {
    
    it('should still parse regular text messages', () => {
      const mockPayload = {
        object: 'whatsapp_business_account',
        entry: [{
          changes: [{
            field: 'messages',
            value: {
              messages: [{
                id: 'wamid.text123',
                from: '972501234567',
                timestamp: '1700000000',
                type: 'text',
                text: {
                  body: '1'
                }
              }]
            }
          }]
        }]
      };
      
      const result = parseWhatsAppWebhook(mockPayload);
      
      assert.strictEqual(result.length, 1, 'Should parse one message');
      assert.strictEqual(result[0].text, '1', 'Text should be "1"');
      assert.strictEqual(result[0].type, 'text', 'Type should be "text"');
      assert.strictEqual(result[0].originalButtonId, undefined, 'Should not have button ID for plain text');
    });
    
    it('should still parse image messages', () => {
      const mockPayload = {
        object: 'whatsapp_business_account',
        entry: [{
          changes: [{
            field: 'messages',
            value: {
              messages: [{
                id: 'wamid.image123',
                from: '972501234567',
                timestamp: '1700000000',
                type: 'image',
                image: {
                  id: 'image_id_123',
                  mime_type: 'image/jpeg',
                  caption: 'Test caption'
                }
              }]
            }
          }]
        }]
      };
      
      const result = parseWhatsAppWebhook(mockPayload);
      
      assert.strictEqual(result.length, 1, 'Should parse one message');
      assert.strictEqual(result[0].type, 'image', 'Type should be "image"');
      assert.strictEqual(result[0].imageId, 'image_id_123', 'Image ID should match');
      assert.strictEqual(result[0].caption, 'Test caption', 'Caption should match');
    });
  });
  
  describe('parseWhatsAppWebhook - Edge Cases', () => {
    
    it('should handle empty payload gracefully', () => {
      const result = parseWhatsAppWebhook({});
      assert.strictEqual(result.length, 0, 'Should return empty array');
    });
    
    it('should handle null payload gracefully', () => {
      const result = parseWhatsAppWebhook(null);
      assert.strictEqual(result.length, 0, 'Should return empty array');
    });
    
    it('should handle missing button_reply data', () => {
      const mockPayload = {
        object: 'whatsapp_business_account',
        entry: [{
          changes: [{
            field: 'messages',
            value: {
              messages: [{
                id: 'wamid.test999',
                from: '972501234567',
                timestamp: '1700000000',
                type: 'interactive',
                interactive: {
                  type: 'button_reply'
                  // button_reply missing
                }
              }]
            }
          }]
        }]
      };
      
      const result = parseWhatsAppWebhook(mockPayload);
      
      // Should skip this malformed message
      assert.strictEqual(result.length, 0, 'Should skip malformed button reply');
    });
  });
});

