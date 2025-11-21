/**
 * Tests for TwilioProvider - Twilio WhatsApp API Implementation
 * 
 * These tests verify that TwilioProvider correctly implements the MessagingProvider
 * interface using Twilio SDK and properly handles Twilio webhook formats.
 */

import { test, mock } from 'node:test';
import assert from 'node:assert';

test('TwilioProvider', async (t) => {
  await t.test('can be imported and instantiated', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    assert.ok(provider);
    assert.strictEqual(typeof provider.getProviderName, 'function');
    assert.strictEqual(typeof provider.verifyWebhook, 'function');
    assert.strictEqual(typeof provider.parseWebhook, 'function');
    assert.strictEqual(typeof provider.sendTextMessage, 'function');
    assert.strictEqual(typeof provider.sendVehicleChoiceMessage, 'function');
    assert.strictEqual(typeof provider.markMessageAsRead, 'function');
  });

  await t.test('getProviderName returns "Twilio"', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    assert.strictEqual(provider.getProviderName(), 'Twilio');
  });

  await t.test('verifyWebhook handles GET requests', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    const req = { method: 'GET', query: {} };
    
    let statusCode;
    let sentData;
    const res = {
      status: (code) => {
        statusCode = code;
        return res;
      },
      send: (data) => {
        sentData = data;
      }
    };
    
    const handled = provider.verifyWebhook(req, res);
    
    assert.strictEqual(handled, true);
    assert.strictEqual(statusCode, 200);
    assert.ok(sentData.includes('Twilio'));
  });

  await t.test('verifyWebhook returns false for POST (signature validation TODO)', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    const req = { method: 'POST', body: {} };
    const res = {};
    
    const handled = provider.verifyWebhook(req, res);
    
    // Should return false as signature validation is not implemented yet
    assert.strictEqual(handled, false);
  });

  await t.test('parseWebhook extracts text message from Twilio payload', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    const twilioPayload = {
      MessageSid: 'SM1234567890abcdef',
      From: 'whatsapp:+972501234567',
      To: 'whatsapp:+14155238886',
      Body: 'Hello from Twilio',
      NumMedia: '0'
    };
    
    const messages = provider.parseWebhook(twilioPayload);
    
    assert.strictEqual(messages.length, 1);
    assert.strictEqual(messages[0].messageId, 'SM1234567890abcdef');
    assert.strictEqual(messages[0].from, '972501234567'); // Stripped of "whatsapp:" and "+"
    assert.strictEqual(messages[0].text, 'Hello from Twilio');
    assert.strictEqual(messages[0].type, 'text');
    assert.ok(messages[0].timestamp); // Should have timestamp
  });

  await t.test('parseWebhook strips whatsapp: prefix and + from phone', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    const twilioPayload = {
      MessageSid: 'SM123',
      From: 'whatsapp:+1234567890',
      Body: 'Test',
      NumMedia: '0'
    };
    
    const messages = provider.parseWebhook(twilioPayload);
    
    assert.strictEqual(messages[0].from, '1234567890');
  });

  await t.test('parseWebhook ignores media messages (TODO)', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    const twilioPayload = {
      MessageSid: 'SM789',
      From: 'whatsapp:+972501234567',
      Body: '',
      NumMedia: '1' // Has media
    };
    
    const messages = provider.parseWebhook(twilioPayload);
    
    // Should return empty array for media messages (not yet supported)
    assert.strictEqual(messages.length, 0);
  });

  await t.test('parseWebhook returns empty for invalid payload', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    const invalidPayloads = [
      null,
      {},
      { MessageSid: 'SM123' }, // Missing From
      { From: 'whatsapp:+123' } // Missing MessageSid
    ];
    
    for (const payload of invalidPayloads) {
      const messages = provider.parseWebhook(payload);
      assert.strictEqual(messages.length, 0, `Should return empty for: ${JSON.stringify(payload)}`);
    }
  });

  await t.test('normalizePhoneForTwilio adds whatsapp: prefix and +', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    const testCases = [
      { input: '972501234567', expected: 'whatsapp:+972501234567' },
      { input: '+972501234567', expected: 'whatsapp:+972501234567' },
      { input: 'whatsapp:+972501234567', expected: 'whatsapp:+972501234567' }
    ];
    
    for (const { input, expected } of testCases) {
      const result = provider.normalizePhoneForTwilio(input);
      assert.strictEqual(result, expected, `Failed for input: ${input}`);
    }
  });

  await t.test('sendTextMessage calls Twilio SDK correctly', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    
    // Create provider and replace client after instantiation
    const provider = new TwilioProvider();
    
    // Mock the Twilio client's messages.create method with a plain function
    let createCalled = false;
    let createParams = null;
    
    // Replace the real client with a mock
    provider.client = {
      messages: {
        create: async (params) => {
          createCalled = true;
          createParams = params;
          return {
            sid: 'SM987654321',
            status: 'queued'
          };
        }
      }
    };
    
    const result = await provider.sendTextMessage('972501234567', 'welcome', {}, 'he');
    
    assert.strictEqual(createCalled, true, 'Twilio messages.create should be called');
    assert.ok(createParams !== null, 'Create params should be captured');
    assert.ok(createParams.from.includes('whatsapp:'), 'From should include whatsapp: prefix');
    assert.ok(createParams.to.includes('whatsapp:'), 'To should include whatsapp: prefix');
    assert.ok(createParams.to.includes('972501234567'), 'To should include phone number');
    assert.ok(createParams.body, 'Should have message body');
    
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.messageId, 'SM987654321');
    assert.ok(result.data);
  });

  await t.test('sendTextMessage handles Twilio SDK errors', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    // Mock client to throw error
    provider.client = {
      messages: {
        create: async () => {
          const error = new Error('Invalid phone number');
          error.code = 21211;
          throw error;
        }
      }
    };
    
    const result = await provider.sendTextMessage('invalid', 'welcome', {}, 'he');
    
    assert.strictEqual(result.success, false);
    assert.ok(result.error, 'Should have error message');
    assert.strictEqual(typeof result.error, 'string', 'Error should be string');
  });

  await t.test('sendVehicleChoiceMessage sends text fallback (no buttons)', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    let createParams = null;
    provider.client = {
      messages: {
        create: async (params) => {
          createParams = params;
          return {
            sid: 'SM_vehicle_choice',
            status: 'queued'
          };
        }
      }
    };
    
    const result = await provider.sendVehicleChoiceMessage({
      to: '972501234567',
      lang: 'he',
      detailsBlock: 'Toyota Corolla\n2020'
    });
    
    // Should send as regular text message (no interactive buttons)
    assert.ok(createParams !== null, 'Create params should be captured');
    assert.ok(createParams.body, 'Should have body');
    assert.ok(createParams.body.includes('Toyota Corolla'), 'Should include vehicle details');
    
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.messageId, 'SM_vehicle_choice');
    assert.ok(result.bodyText, 'Should return body text');
  });

  await t.test('markMessageAsRead is a no-op that returns success', async () => {
    const { TwilioProvider } = await import('../providers/TwilioProvider.js');
    const provider = new TwilioProvider();
    
    const result = await provider.markMessageAsRead('SM123456');
    
    // Should return success without doing anything (Twilio doesn't support read receipts)
    assert.strictEqual(result.success, true);
  });

  await t.test('Twilio SDK import works', async () => {
    // This test verifies the Twilio SDK is properly installed and importable
    const twilio = await import('twilio');
    
    assert.ok(twilio);
    assert.strictEqual(typeof twilio.default, 'function');
  });
});

