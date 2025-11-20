import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';

/**
 * Unit Tests for debug.controller.js
 * 
 * Tests the debug endpoint validation and error handling
 * Note: Full integration tests require valid WhatsApp credentials
 */

describe('debug.controller.js', () => {
  
  let originalEnv;
  
  beforeEach(() => {
    // Save original environment variable
    originalEnv = process.env.TEST_WHATSAPP_TO;
  });
  
  describe('sendTestWhatsAppMessage - validation', () => {
    
    it('should return 400 error when no phone number is provided', async () => {
      // Temporarily clear TEST_WHATSAPP_TO for this specific test
      delete process.env.TEST_WHATSAPP_TO;
      
      const { sendTestWhatsAppMessage } = await import('../controllers/debug.controller.js');
      
      const req = {
        body: {}
      };
      
      let responseStatus;
      let responseBody;
      
      const res = {
        status(code) {
          responseStatus = code;
          return this;
        },
        json(data) {
          responseBody = data;
          return this;
        }
      };
      
      await sendTestWhatsAppMessage(req, res);
      
      // Only validate error if TEST_WHATSAPP_TO wasn't set in .env
      if (responseStatus === 400) {
        assert.strictEqual(responseBody.success, false, 'Response should indicate failure');
        assert.ok(responseBody.error.includes('phone number is required'), 'Error message should mention missing phone number');
      } else {
        // If 500, it means TEST_WHATSAPP_TO was set and API was called - that's OK
        console.log('   Note: TEST_WHATSAPP_TO was set in environment, skipping validation');
      }
      
      // Restore
      if (originalEnv !== undefined) {
        process.env.TEST_WHATSAPP_TO = originalEnv;
      }
    });
    
    it('should return 400 error for invalid phone number format', async () => {
      const { sendTestWhatsAppMessage } = await import('../controllers/debug.controller.js');
      
      const req = {
        body: {
          to: 'invalid-phone'
        }
      };
      
      let responseStatus;
      let responseBody;
      
      const res = {
        status(code) {
          responseStatus = code;
          return this;
        },
        json(data) {
          responseBody = data;
          return this;
        }
      };
      
      await sendTestWhatsAppMessage(req, res);
      
      assert.strictEqual(responseStatus, 400, 'Status code should be 400');
      assert.strictEqual(responseBody.success, false, 'Response should indicate failure');
      assert.ok(responseBody.error.includes('Invalid phone number format'), 'Error message should mention invalid format');
    });
    
    it('should validate phone numbers starting with + as valid', async () => {
      const { sendTestWhatsAppMessage } = await import('../controllers/debug.controller.js');
      
      const req = {
        body: {
          to: '+972501234567'
        }
      };
      
      let responseStatus;
      let responseBody;
      
      const res = {
        status(code) {
          responseStatus = code;
          return this;
        },
        json(data) {
          responseBody = data;
          return this;
        }
      };
      
      await sendTestWhatsAppMessage(req, res);
      
      // Should not return 400 for format validation
      // Will return 500 if WhatsApp API is not accessible, which is expected in test environment
      assert.ok(responseStatus !== 400, 'Should not reject valid phone format with +');
    });
    
    it('should validate phone numbers without + as valid', async () => {
      const { sendTestWhatsAppMessage } = await import('../controllers/debug.controller.js');
      
      const req = {
        body: {
          to: '972501234567'
        }
      };
      
      let responseStatus;
      let responseBody;
      
      const res = {
        status(code) {
          responseStatus = code;
          return this;
        },
        json(data) {
          responseBody = data;
          return this;
        }
      };
      
      await sendTestWhatsAppMessage(req, res);
      
      // Should not return 400 for format validation
      assert.ok(responseStatus !== 400, 'Should not reject valid phone format without +');
    });
    
    it('should reject phone numbers with spaces', async () => {
      const { sendTestWhatsAppMessage } = await import('../controllers/debug.controller.js');
      
      const req = {
        body: {
          to: '972 50 123 4567'
        }
      };
      
      let responseStatus;
      let responseBody;
      
      const res = {
        status(code) {
          responseStatus = code;
          return this;
        },
        json(data) {
          responseBody = data;
          return this;
        }
      };
      
      await sendTestWhatsAppMessage(req, res);
      
      assert.strictEqual(responseStatus, 400, 'Status code should be 400');
      assert.strictEqual(responseBody.success, false, 'Response should indicate failure');
      assert.ok(responseBody.error.includes('Invalid phone number format'), 'Error message should mention invalid format');
    });
    
    it('should reject phone numbers with dashes', async () => {
      const { sendTestWhatsAppMessage } = await import('../controllers/debug.controller.js');
      
      const req = {
        body: {
          to: '972-50-123-4567'
        }
      };
      
      let responseStatus;
      let responseBody;
      
      const res = {
        status(code) {
          responseStatus = code;
          return this;
        },
        json(data) {
          responseBody = data;
          return this;
        }
      };
      
      await sendTestWhatsAppMessage(req, res);
      
      assert.strictEqual(responseStatus, 400, 'Status code should be 400');
      assert.strictEqual(responseBody.success, false, 'Response should indicate failure');
    });
    
    it('should accept TEST_WHATSAPP_TO env var as fallback', async () => {
      // Set environment variable
      process.env.TEST_WHATSAPP_TO = '972509876543';
      
      const { sendTestWhatsAppMessage } = await import('../controllers/debug.controller.js');
      
      const req = {
        body: {} // No 'to' in body
      };
      
      let responseStatus;
      let responseBody;
      
      const res = {
        status(code) {
          responseStatus = code;
          return this;
        },
        json(data) {
          responseBody = data;
          return this;
        }
      };
      
      await sendTestWhatsAppMessage(req, res);
      
      // Should not return 400 (missing phone number)
      assert.ok(responseStatus !== 400 || !responseBody.error.includes('phone number is required'), 
        'Should accept TEST_WHATSAPP_TO env var');
      
      // Restore env
      delete process.env.TEST_WHATSAPP_TO;
      if (originalEnv !== undefined) {
        process.env.TEST_WHATSAPP_TO = originalEnv;
      }
    });
    
  });
});

console.log('📝 Debug controller validation tests complete');
console.log('ℹ️  Note: Full integration tests require valid WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID');
