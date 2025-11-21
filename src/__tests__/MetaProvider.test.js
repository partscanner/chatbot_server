/**
 * Tests for MetaProvider - Meta WhatsApp Cloud API Implementation
 * 
 * These tests verify that MetaProvider correctly wraps the existing Meta logic
 * and maintains 100% backward compatibility with previous behavior.
 */

import { test, mock } from 'node:test';
import assert from 'node:assert';

test('MetaProvider', async (t) => {
  await t.test('can be imported and instantiated', async () => {
    const { MetaProvider } = await import('../providers/MetaProvider.js');
    const provider = new MetaProvider();
    
    assert.ok(provider);
    assert.strictEqual(typeof provider.getProviderName, 'function');
    assert.strictEqual(typeof provider.verifyWebhook, 'function');
    assert.strictEqual(typeof provider.parseWebhook, 'function');
    assert.strictEqual(typeof provider.sendTextMessage, 'function');
    assert.strictEqual(typeof provider.sendVehicleChoiceMessage, 'function');
    assert.strictEqual(typeof provider.markMessageAsRead, 'function');
  });

  await t.test('getProviderName returns "Meta"', async () => {
    const { MetaProvider } = await import('../providers/MetaProvider.js');
    const provider = new MetaProvider();
    
    assert.strictEqual(provider.getProviderName(), 'Meta');
  });

  await t.test('verifyWebhook handles Meta challenge flow', async () => {
    const { MetaProvider } = await import('../providers/MetaProvider.js');
    const provider = new MetaProvider();
    
    // Mock request with valid Meta verification
    const req = {
      query: {
        'hub.mode': 'subscribe',
        'hub.verify_token': process.env.META_VERIFY_TOKEN || 'test_token',
        'hub.challenge': 'test_challenge_123'
      }
    };
    
    // Mock response
    let statusCode;
    let sentData;
    const res = {
      status: (code) => {
        statusCode = code;
        return res;
      },
      send: (data) => {
        sentData = data;
      },
      json: () => {}
    };
    
    // Call verifyWebhook
    const handled = provider.verifyWebhook(req, res);
    
    // Should return true (handled)
    assert.strictEqual(handled, true);
    
    // Should send 200 with challenge
    assert.strictEqual(statusCode, 200);
    assert.strictEqual(sentData, 'test_challenge_123');
  });

  await t.test('verifyWebhook rejects invalid token', async () => {
    const { MetaProvider } = await import('../providers/MetaProvider.js');
    const provider = new MetaProvider();
    
    const req = {
      query: {
        'hub.mode': 'subscribe',
        'hub.verify_token': 'wrong_token',
        'hub.challenge': 'test_challenge'
      }
    };
    
    let statusCode;
    let jsonData;
    const res = {
      status: (code) => {
        statusCode = code;
        return res;
      },
      send: () => {},
      json: (data) => {
        jsonData = data;
      }
    };
    
    const handled = provider.verifyWebhook(req, res);
    
    assert.strictEqual(handled, true);
    assert.strictEqual(statusCode, 403);
    assert.ok(jsonData.error);
  });

  await t.test('parseWebhook extracts text messages from Meta payload', async () => {
    const { MetaProvider } = await import('../providers/MetaProvider.js');
    const provider = new MetaProvider();
    
    const metaPayload = {
      object: 'whatsapp_business_account',
      entry: [{
        changes: [{
          field: 'messages',
          value: {
            messages: [{
              id: 'wamid.test123',
              from: '972501234567',
              timestamp: '1234567890',
              type: 'text',
              text: {
                body: 'Hello World'
              }
            }]
          }
        }]
      }]
    };
    
    const messages = provider.parseWebhook(metaPayload);
    
    assert.strictEqual(messages.length, 1);
    assert.strictEqual(messages[0].messageId, 'wamid.test123');
    assert.strictEqual(messages[0].from, '972501234567');
    assert.strictEqual(messages[0].text, 'Hello World');
    assert.strictEqual(messages[0].type, 'text');
  });

  await t.test('parseWebhook maps button replies to synthetic text', async () => {
    const { MetaProvider } = await import('../providers/MetaProvider.js');
    const provider = new MetaProvider();
    
    const buttonPayload = {
      object: 'whatsapp_business_account',
      entry: [{
        changes: [{
          field: 'messages',
          value: {
            messages: [{
              id: 'wamid.button456',
              from: '972501234567',
              timestamp: '1234567890',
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
    };
    
    const messages = provider.parseWebhook(buttonPayload);
    
    assert.strictEqual(messages.length, 1);
    assert.strictEqual(messages[0].text, '1'); // vehicle_reuse maps to "1"
    assert.strictEqual(messages[0].type, 'text'); // Mapped to text for compatibility
    assert.strictEqual(messages[0].originalButtonId, 'vehicle_reuse');
  });

  await t.test('parseWebhook returns empty array for invalid payload', async () => {
    const { MetaProvider } = await import('../providers/MetaProvider.js');
    const provider = new MetaProvider();
    
    const invalidPayloads = [
      null,
      {},
      { object: 'wrong_type' },
      { object: 'whatsapp_business_account', entry: 'not_array' }
    ];
    
    for (const payload of invalidPayloads) {
      const messages = provider.parseWebhook(payload);
      assert.strictEqual(messages.length, 0, `Should return empty array for invalid payload: ${JSON.stringify(payload)}`);
    }
  });

  await t.test('sendTextMessage builds correct Meta Graph API payload', async () => {
    const { MetaProvider } = await import('../providers/MetaProvider.js');
    const provider = new MetaProvider();
    
    // Mock global fetch
    const originalFetch = globalThis.fetch;
    let fetchCalled = false;
    let fetchUrl;
    let fetchOptions;
    
    globalThis.fetch = async (url, options) => {
      fetchCalled = true;
      fetchUrl = url;
      fetchOptions = options;
      return {
        ok: true,
        json: async () => ({
          messages: [{ id: 'wamid.sent123' }]
        })
      };
    };
    
    try {
      const result = await provider.sendTextMessage('972501234567', 'welcome', {}, 'he');
      
      assert.ok(fetchCalled);
      assert.ok(fetchUrl.includes('graph.facebook.com'));
      assert.ok(fetchUrl.includes('/messages'));
      assert.strictEqual(fetchOptions.method, 'POST');
      assert.ok(fetchOptions.headers.Authorization);
      
      const body = JSON.parse(fetchOptions.body);
      assert.strictEqual(body.messaging_product, 'whatsapp');
      assert.strictEqual(body.to, '972501234567');
      assert.strictEqual(body.type, 'text');
      assert.ok(body.text.body);
      
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.messageId, 'wamid.sent123');
      
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await t.test('sendTextMessage handles errors gracefully', async () => {
    const { MetaProvider } = await import('../providers/MetaProvider.js');
    const provider = new MetaProvider();
    
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      return {
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        json: async () => ({ error: { message: 'Invalid phone number' } })
      };
    };
    
    try {
      const result = await provider.sendTextMessage('invalid', 'welcome', {}, 'he');
      
      assert.strictEqual(result.success, false);
      assert.ok(result.error);
      
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await t.test('sendVehicleChoiceMessage sends interactive buttons', async () => {
    const { MetaProvider } = await import('../providers/MetaProvider.js');
    const provider = new MetaProvider();
    
    const originalFetch = globalThis.fetch;
    let fetchOptions;
    
    globalThis.fetch = async (url, options) => {
      fetchOptions = options;
      return {
        ok: true,
        json: async () => ({
          messages: [{ id: 'wamid.interactive789' }]
        })
      };
    };
    
    try {
      const result = await provider.sendVehicleChoiceMessage({
        to: '972501234567',
        lang: 'he',
        detailsBlock: 'Toyota Corolla\n2020'
      });
      
      const body = JSON.parse(fetchOptions.body);
      assert.strictEqual(body.type, 'interactive');
      assert.strictEqual(body.interactive.type, 'button');
      assert.ok(body.interactive.body.text);
      assert.ok(Array.isArray(body.interactive.action.buttons));
      assert.strictEqual(body.interactive.action.buttons.length, 2);
      
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.messageId, 'wamid.interactive789');
      assert.ok(result.bodyText); // Should return body text for persistence
      
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await t.test('markMessageAsRead sends correct payload', async () => {
    const { MetaProvider } = await import('../providers/MetaProvider.js');
    const provider = new MetaProvider();
    
    const originalFetch = globalThis.fetch;
    let fetchOptions;
    
    globalThis.fetch = async (url, options) => {
      fetchOptions = options;
      return {
        ok: true,
        json: async () => ({ success: true })
      };
    };
    
    try {
      const result = await provider.markMessageAsRead('wamid.test123');
      
      const body = JSON.parse(fetchOptions.body);
      assert.strictEqual(body.messaging_product, 'whatsapp');
      assert.strictEqual(body.status, 'read');
      assert.strictEqual(body.message_id, 'wamid.test123');
      
      assert.strictEqual(result.success, true);
      
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

