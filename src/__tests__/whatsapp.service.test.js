import { describe, it, beforeEach, mock } from 'node:test';
import assert from 'node:assert';

/**
 * Unit Tests for whatsapp.service.js
 * 
 * Tests the WhatsApp Cloud API integration including:
 * - Sending text messages
 * - Sending interactive button messages
 * - Marking messages as read
 * - Error handling
 * - API request structure validation
 */

describe('whatsapp.service.js', () => {
  
  let originalFetch;
  
  beforeEach(() => {
    // Save original fetch
    originalFetch = global.fetch;
  });
  
  describe('sendTextMessage', () => {
    
    it('should send text message with correct API structure', async () => {
      // Mock fetch to capture request details
      let capturedUrl;
      let capturedOptions;
      
      global.fetch = mock.fn(async (url, options) => {
        capturedUrl = url;
        capturedOptions = options;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            messaging_product: 'whatsapp',
            messages: [{
              id: 'wamid.test123'
            }]
          })
        };
      });
      
      const { sendTextMessage } = await import('../services/whatsapp.service.js');
      
      const result = await sendTextMessage('972501234567', 'welcome', {}, 'en');
      
      // Verify result
      assert.strictEqual(result.success, true, 'Should return success');
      assert.strictEqual(result.messageId, 'wamid.test123', 'Should return message ID');
      
      // Verify API call structure
      assert.ok(capturedUrl.includes('/messages'), 'Should call messages endpoint');
      assert.strictEqual(capturedOptions.method, 'POST', 'Should use POST method');
      
      // Verify headers
      assert.strictEqual(capturedOptions.headers['Content-Type'], 'application/json', 'Should have correct content type');
      assert.ok(capturedOptions.headers['Authorization'].startsWith('Bearer '), 'Should have Bearer token');
      
      // Verify payload structure
      const payload = JSON.parse(capturedOptions.body);
      assert.strictEqual(payload.messaging_product, 'whatsapp', 'Should specify whatsapp product');
      assert.strictEqual(payload.recipient_type, 'individual', 'Should specify individual recipient');
      assert.strictEqual(payload.to, '972501234567', 'Should have correct recipient');
      assert.strictEqual(payload.type, 'text', 'Should be text type');
      assert.ok(payload.text.body, 'Should have message body');
      
      // Restore fetch
      global.fetch = originalFetch;
    });
    
    it('should handle API errors gracefully', async () => {
      // Mock fetch to return error
      global.fetch = mock.fn(async () => ({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        json: async () => ({
          error: {
            message: 'Invalid parameter',
            type: 'GraphMethodException',
            code: 100
          }
        })
      }));
      
      const { sendTextMessage } = await import('../services/whatsapp.service.js');
      
      const result = await sendTextMessage('invalid', 'welcome', {}, 'en');
      
      // Verify error handling
      assert.strictEqual(result.success, false, 'Should return failure');
      assert.ok(result.error, 'Should have error message');
      assert.ok(result.error.includes('400'), 'Should include status code in error');
      
      // Restore fetch
      global.fetch = originalFetch;
    });
    
    it('should handle network failures', async () => {
      // Mock fetch to throw network error
      global.fetch = mock.fn(async () => {
        throw new Error('Network error');
      });
      
      const { sendTextMessage } = await import('../services/whatsapp.service.js');
      
      const result = await sendTextMessage('972501234567', 'welcome', {}, 'en');
      
      // Verify error handling
      assert.strictEqual(result.success, false, 'Should return failure');
      assert.ok(result.error, 'Should have error message');
      
      // Restore fetch
      global.fetch = originalFetch;
    });
    
    it('should use correct i18n message key', async () => {
      let capturedPayload;
      
      global.fetch = mock.fn(async (url, options) => {
        capturedPayload = JSON.parse(options.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            messages: [{ id: 'wamid.test' }]
          })
        };
      });
      
      const { sendTextMessage } = await import('../services/whatsapp.service.js');
      
      await sendTextMessage('972501234567', 'welcome', {}, 'en');
      
      // Verify message was resolved from i18n
      assert.ok(capturedPayload.text.body.length > 0, 'Should have message text');
      assert.ok(capturedPayload.text.body.includes('Hello'), 'Should contain English welcome text');
      
      // Restore fetch
      global.fetch = originalFetch;
    });
    
  });
  
  describe('sendVehicleChoiceMessage', () => {
    
    it('should send interactive buttons with correct structure', async () => {
      let capturedPayload;
      
      global.fetch = mock.fn(async (url, options) => {
        capturedPayload = JSON.parse(options.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            messages: [{ id: 'wamid.interactive123' }]
          })
        };
      });
      
      const { sendVehicleChoiceMessage } = await import('../services/whatsapp.service.js');
      
      const result = await sendVehicleChoiceMessage({
        to: '972501234567',
        lang: 'en',
        detailsBlock: 'Toyota Corolla 2020'
      });
      
      // Verify result
      assert.strictEqual(result.success, true, 'Should return success');
      assert.strictEqual(result.messageId, 'wamid.interactive123', 'Should return message ID');
      
      // Verify interactive payload structure
      assert.strictEqual(capturedPayload.type, 'interactive', 'Should be interactive type');
      assert.strictEqual(capturedPayload.interactive.type, 'button', 'Should be button interactive');
      assert.ok(capturedPayload.interactive.body.text, 'Should have body text');
      
      // Verify buttons structure
      const buttons = capturedPayload.interactive.action.buttons;
      assert.strictEqual(buttons.length, 2, 'Should have 2 buttons');
      assert.strictEqual(buttons[0].type, 'reply', 'Buttons should be reply type');
      assert.ok(buttons[0].reply.id, 'Buttons should have IDs');
      assert.ok(buttons[0].reply.title, 'Buttons should have titles');
      
      // Restore fetch
      global.fetch = originalFetch;
    });
    
    it('should handle interactive message errors', async () => {
      global.fetch = mock.fn(async () => ({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        json: async () => ({
          error: { message: 'Server error' }
        })
      }));
      
      const { sendVehicleChoiceMessage } = await import('../services/whatsapp.service.js');
      
      const result = await sendVehicleChoiceMessage({
        to: '972501234567',
        lang: 'en',
        detailsBlock: 'Test vehicle'
      });
      
      // Verify error handling
      assert.strictEqual(result.success, false, 'Should return failure');
      assert.ok(result.error, 'Should have error message');
      
      // Restore fetch
      global.fetch = originalFetch;
    });
    
  });
  
  describe('markMessageAsRead', () => {
    
    it('should send read receipt with correct structure', async () => {
      let capturedPayload;
      
      global.fetch = mock.fn(async (url, options) => {
        capturedPayload = JSON.parse(options.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true })
        };
      });
      
      const { markMessageAsRead } = await import('../services/whatsapp.service.js');
      
      await markMessageAsRead('wamid.test123');
      
      // Verify payload structure
      assert.strictEqual(capturedPayload.messaging_product, 'whatsapp', 'Should specify whatsapp product');
      assert.strictEqual(capturedPayload.status, 'read', 'Should have read status');
      assert.strictEqual(capturedPayload.message_id, 'wamid.test123', 'Should have message ID');
      
      // Restore fetch
      global.fetch = originalFetch;
    });
    
    it('should handle read receipt errors gracefully without throwing', async () => {
      global.fetch = mock.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({ error: 'Invalid message ID' })
      }));
      
      const { markMessageAsRead } = await import('../services/whatsapp.service.js');
      
      // Should not throw
      await assert.doesNotReject(
        async () => await markMessageAsRead('invalid-id'),
        'Should not throw on error'
      );
      
      // Restore fetch
      global.fetch = originalFetch;
    });
    
  });
  
  describe('API configuration', () => {
    
    it('should use correct API version and endpoint', async () => {
      let capturedUrl;
      
      global.fetch = mock.fn(async (url) => {
        capturedUrl = url;
        return {
          ok: true,
          status: 200,
          json: async () => ({ messages: [{ id: 'test' }] })
        };
      });
      
      const { sendTextMessage } = await import('../services/whatsapp.service.js');
      
      await sendTextMessage('972501234567', 'welcome');
      
      // Verify URL structure
      assert.ok(capturedUrl.includes('graph.facebook.com'), 'Should use Facebook Graph API');
      assert.ok(capturedUrl.includes('/v21.0/'), 'Should use v21.0 API version');
      assert.ok(capturedUrl.includes('/messages'), 'Should call messages endpoint');
      
      // Restore fetch
      global.fetch = originalFetch;
    });
    
  });
  
});

console.log('✅ WhatsApp service tests complete');

