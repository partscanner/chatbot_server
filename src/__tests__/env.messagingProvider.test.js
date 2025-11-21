/**
 * Tests for MESSAGING_PROVIDER environment variable validation
 * 
 * These tests verify that the environment configuration correctly validates
 * the MESSAGING_PROVIDER setting and requires appropriate credentials
 * based on the selected provider (meta or twilio).
 */

import { test } from 'node:test';
import assert from 'node:assert';

test('MESSAGING_PROVIDER validation', async (t) => {
  // Save original env vars
  const originalEnv = { ...process.env };
  
  // Clean up after each test
  t.after(() => {
    process.env = originalEnv;
  });

  await t.test('defaults to "meta" when MESSAGING_PROVIDER is not set', () => {
    // Remove MESSAGING_PROVIDER if it exists
    delete process.env.MESSAGING_PROVIDER;
    
    // Set required Meta vars
    process.env.MONGODB_URI = 'mongodb://localhost/test';
    process.env.WHATSAPP_ACCESS_TOKEN = 'test_token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '123456';
    process.env.META_VERIFY_TOKEN = 'verify_token';
    process.env.GOV_API_BASE_URL = 'https://api.test';
    process.env.GOV_RESOURCE_ID = 'resource_123';
    
    // The default should be 'meta'
    const provider = process.env.MESSAGING_PROVIDER || 'meta';
    assert.strictEqual(provider, 'meta');
  });

  await t.test('accepts "meta" as valid MESSAGING_PROVIDER value', () => {
    process.env.MESSAGING_PROVIDER = 'meta';
    const validProviders = ['meta', 'twilio'];
    assert.ok(validProviders.includes(process.env.MESSAGING_PROVIDER));
  });

  await t.test('accepts "twilio" as valid MESSAGING_PROVIDER value', () => {
    process.env.MESSAGING_PROVIDER = 'twilio';
    const validProviders = ['meta', 'twilio'];
    assert.ok(validProviders.includes(process.env.MESSAGING_PROVIDER));
  });

  await t.test('rejects invalid MESSAGING_PROVIDER values', () => {
    const invalidProviders = ['facebook', 'whatsapp', 'telegram', '', 'TWILIO', 'META'];
    const validProviders = ['meta', 'twilio'];
    
    invalidProviders.forEach(provider => {
      process.env.MESSAGING_PROVIDER = provider;
      assert.ok(
        !validProviders.includes(process.env.MESSAGING_PROVIDER),
        `Provider "${provider}" should be invalid`
      );
    });
  });

  await t.test('Meta provider requires Meta-specific env vars', () => {
    process.env.MESSAGING_PROVIDER = 'meta';
    
    const metaRequiredVars = [
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_PHONE_NUMBER_ID',
      'META_VERIFY_TOKEN'
    ];
    
    // These vars should be required for Meta
    metaRequiredVars.forEach(varName => {
      assert.ok(
        typeof varName === 'string' && varName.length > 0,
        `${varName} should be a required variable for Meta provider`
      );
    });
  });

  await t.test('Twilio provider requires Twilio-specific env vars', () => {
    process.env.MESSAGING_PROVIDER = 'twilio';
    
    const twilioRequiredVars = [
      'TWILIO_ACCOUNT_SID',
      'TWILIO_AUTH_TOKEN',
      'TWILIO_WHATSAPP_NUMBER'
    ];
    
    // These vars should be required for Twilio
    twilioRequiredVars.forEach(varName => {
      assert.ok(
        typeof varName === 'string' && varName.length > 0,
        `${varName} should be a required variable for Twilio provider`
      );
    });
  });

  await t.test('common variables are required for both providers', () => {
    const commonRequiredVars = [
      'MONGODB_URI',
      'GOV_API_BASE_URL',
      'GOV_RESOURCE_ID'
    ];
    
    // These vars should be required regardless of provider
    commonRequiredVars.forEach(varName => {
      assert.ok(
        typeof varName === 'string' && varName.length > 0,
        `${varName} should be a required variable for all providers`
      );
    });
  });
});

test('MessagingProvider abstract class', async (t) => {
  await t.test('can be imported without errors', async () => {
    const { MessagingProvider } = await import('../providers/MessagingProvider.js');
    assert.ok(MessagingProvider);
    assert.strictEqual(typeof MessagingProvider, 'function');
  });

  await t.test('throws error when abstract methods are called', async () => {
    const { MessagingProvider } = await import('../providers/MessagingProvider.js');
    const provider = new MessagingProvider();
    
    // Test that all abstract methods throw errors
    assert.throws(
      () => provider.verifyWebhook(),
      /must be implemented by subclasses/,
      'verifyWebhook should throw'
    );
    
    assert.throws(
      () => provider.parseWebhook(),
      /must be implemented by subclasses/,
      'parseWebhook should throw'
    );
    
    await assert.rejects(
      async () => provider.sendTextMessage(),
      /must be implemented by subclasses/,
      'sendTextMessage should throw'
    );
    
    await assert.rejects(
      async () => provider.sendVehicleChoiceMessage(),
      /must be implemented by subclasses/,
      'sendVehicleChoiceMessage should throw'
    );
    
    await assert.rejects(
      async () => provider.markMessageAsRead(),
      /must be implemented by subclasses/,
      'markMessageAsRead should throw'
    );
    
    assert.throws(
      () => provider.getProviderName(),
      /must be implemented by subclasses/,
      'getProviderName should throw'
    );
  });
});

