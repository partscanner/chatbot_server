import { describe, it, beforeEach, mock } from 'node:test';
import assert from 'node:assert';

/**
 * Unit Tests for whatsapp.controller.js
 * 
 * Tests the webhook controller including:
 * - Webhook verification (GET endpoint)
 * - Webhook message handling (POST endpoint)
 * - Valid and invalid payloads
 * - Error handling
 */

describe('whatsapp.controller.js', () => {
  
  describe('verifyWebhook', () => {
    
    it('should verify webhook with correct token', async () => {
      const { verifyWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        query: {
          'hub.mode': 'subscribe',
          'hub.verify_token': process.env.META_VERIFY_TOKEN || 'test_verify_token',
          'hub.challenge': 'test_challenge_123'
        }
      };
      
      let statusCode;
      let sentData;
      
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        send(data) {
          sentData = data;
          return this;
        },
        json(data) {
          sentData = data;
          return this;
        }
      };
      
      await verifyWebhook(req, res);
      
      assert.strictEqual(statusCode, 200, 'Should return 200 OK');
      assert.strictEqual(sentData, 'test_challenge_123', 'Should return challenge string');
    });
    
    it('should reject webhook with wrong token', async () => {
      const { verifyWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        query: {
          'hub.mode': 'subscribe',
          'hub.verify_token': 'wrong_token',
          'hub.challenge': 'test_challenge_123'
        }
      };
      
      let statusCode;
      let sentData;
      
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        send(data) {
          sentData = data;
          return this;
        },
        json(data) {
          sentData = data;
          return this;
        }
      };
      
      await verifyWebhook(req, res);
      
      assert.strictEqual(statusCode, 403, 'Should return 403 Forbidden');
      assert.strictEqual(sentData.error, 'Forbidden', 'Should have error message');
    });
    
    it('should reject webhook with wrong mode', async () => {
      const { verifyWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        query: {
          'hub.mode': 'unsubscribe',
          'hub.verify_token': process.env.META_VERIFY_TOKEN || 'test_verify_token',
          'hub.challenge': 'test_challenge_123'
        }
      };
      
      let statusCode;
      
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        send() { return this; },
        json() { return this; }
      };
      
      await verifyWebhook(req, res);
      
      assert.strictEqual(statusCode, 403, 'Should return 403 Forbidden for wrong mode');
    });
    
    it('should handle missing parameters', async () => {
      const { verifyWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        query: {}
      };
      
      let statusCode;
      
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        send() { return this; },
        json() { return this; }
      };
      
      await verifyWebhook(req, res);
      
      assert.strictEqual(statusCode, 403, 'Should return 403 for missing parameters');
    });
    
  });
  
  describe('handleWebhook', () => {
    
    it('should handle valid text message webhook', async () => {
      const { handleWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        body: {
          object: 'whatsapp_business_account',
          entry: [{
            changes: [{
              field: 'messages',
              value: {
                messages: [{
                  id: 'wamid.test123',
                  from: '972501234567',
                  timestamp: '1700000000',
                  type: 'text',
                  text: {
                    body: '1234567'
                  }
                }]
              }
            }]
          }]
        }
      };
      
      let statusCode;
      let responseData;
      
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(data) {
          responseData = data;
          return this;
        }
      };
      
      await handleWebhook(req, res);
      
      assert.strictEqual(statusCode, 200, 'Should return 200 OK');
      assert.strictEqual(responseData.status, 'received', 'Should acknowledge receipt');
    });
    
    it('should handle invalid webhook payload gracefully', async () => {
      const { handleWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        body: {
          object: 'wrong_object_type',
          entry: []
        }
      };
      
      let statusCode;
      let responseData;
      
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(data) {
          responseData = data;
          return this;
        }
      };
      
      await handleWebhook(req, res);
      
      assert.strictEqual(statusCode, 200, 'Should return 200 even for invalid payload');
      // Provider's parseWebhook returns empty array for invalid payload, but we still return 'received'
      assert.strictEqual(responseData.status, 'received', 'Should acknowledge receipt');
    });
    
    it('should handle empty messages array', async () => {
      const { handleWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        body: {
          object: 'whatsapp_business_account',
          entry: [{
            changes: [{
              field: 'messages',
              value: {
                messages: []
              }
            }]
          }]
        }
      };
      
      let statusCode;
      
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json() { return this; }
      };
      
      await handleWebhook(req, res);
      
      assert.strictEqual(statusCode, 200, 'Should handle empty messages gracefully');
    });
    
    it('should handle interactive button reply', async () => {
      const { handleWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        body: {
          object: 'whatsapp_business_account',
          entry: [{
            changes: [{
              field: 'messages',
              value: {
                messages: [{
                  id: 'wamid.button123',
                  from: '972501234567',
                  timestamp: '1700000000',
                  type: 'interactive',
                  interactive: {
                    type: 'button_reply',
                    button_reply: {
                      id: 'vehicle_reuse',
                      title: 'Use this car'
                    }
                  }
                }]
              }
            }]
          }]
        }
      };
      
      let statusCode;
      
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json() { return this; }
      };
      
      await handleWebhook(req, res);
      
      assert.strictEqual(statusCode, 200, 'Should handle button replies');
    });
    
    it('should handle image messages', async () => {
      const { handleWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        body: {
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
                    caption: 'Part photo'
                  }
                }]
              }
            }]
          }]
        }
      };
      
      let statusCode;
      
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json() { return this; }
      };
      
      await handleWebhook(req, res);
      
      assert.strictEqual(statusCode, 200, 'Should handle image messages');
    });
    
    it('should handle status update notifications', async () => {
      const { handleWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        body: {
          object: 'whatsapp_business_account',
          entry: [{
            changes: [{
              field: 'messages',
              value: {
                statuses: [{
                  id: 'wamid.status123',
                  status: 'delivered',
                  timestamp: '1700000000'
                }]
              }
            }]
          }]
        }
      };
      
      let statusCode;
      
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json() { return this; }
      };
      
      await handleWebhook(req, res);
      
      assert.strictEqual(statusCode, 200, 'Should handle status updates gracefully');
    });
    
    it('should not throw on malformed message data', async () => {
      const { handleWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        body: {
          object: 'whatsapp_business_account',
          entry: [{
            changes: [{
              field: 'messages',
              value: {
                messages: [{
                  id: 'wamid.malformed',
                  from: '972501234567',
                  // Missing required fields intentionally
                }]
              }
            }]
          }]
        }
      };
      
      const res = {
        status() { return this; },
        json() { return this; }
      };
      
      // Should not throw
      await assert.doesNotReject(
        async () => await handleWebhook(req, res),
        'Should handle malformed messages without throwing'
      );
    });
    
  });
  
  describe('webhook error resilience', () => {
    
    it('should continue processing other messages if one fails', async () => {
      const { handleWebhook } = await import('../controllers/whatsapp.controller.js');
      
      const req = {
        body: {
          object: 'whatsapp_business_account',
          entry: [{
            changes: [{
              field: 'messages',
              value: {
                messages: [
                  {
                    id: 'wamid.good1',
                    from: '972501234567',
                    timestamp: '1700000000',
                    type: 'text',
                    text: { body: 'Valid message' }
                  },
                  {
                    id: 'wamid.bad',
                    from: '972501234567',
                    // Malformed message
                  },
                  {
                    id: 'wamid.good2',
                    from: '972501234567',
                    timestamp: '1700000002',
                    type: 'text',
                    text: { body: 'Another valid message' }
                  }
                ]
              }
            }]
          }]
        }
      };
      
      const res = {
        status() { return this; },
        json() { return this; }
      };
      
      // Should not throw and process valid messages
      await assert.doesNotReject(
        async () => await handleWebhook(req, res),
        'Should be resilient to individual message errors'
      );
    });
    
  });
  
});

console.log('✅ WhatsApp controller tests complete');

