/**
 * Google Translate Provider Tests
 *
 * Phase 4: Tests for the hardened Google Translate provider.
 *
 * Tests cover:
 * - isGoogleConfigured() function
 * - validateGoogleConfig() fail-fast behavior
 * - getProviderStats() and resetProviderStats()
 * - Rate limiting (simulated)
 * - Retry logic for 429/5xx (mocked fetch)
 *
 * Note: Integration test with real API only runs if GOOGLE_API_KEY is set.
 */

import { describe, it, beforeEach, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';

// Store original env
const originalEnv = { ...process.env };

describe('Google Translate Provider', () => {
  beforeEach(() => {
    // Reset env before each test
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    // Restore original env
    process.env = { ...originalEnv };
  });

  describe('isGoogleConfigured', () => {
    it('should return false when TRANSLATE_PROVIDER is not google', async () => {
      process.env.APP_ENV = 'development';
      process.env.TRANSLATE_PROVIDER = 'none';
      process.env.GOOGLE_API_KEY_DEV = 'test-key';

      // Fresh import
      const { isGoogleConfigured } = await reimportGoogle();
      assert.strictEqual(isGoogleConfigured(), false);
    });

    it('should return true when TRANSLATE_PROVIDER=google and key exists (dev)', async () => {
      process.env.APP_ENV = 'development';
      process.env.TRANSLATE_PROVIDER = 'google';
      process.env.GOOGLE_API_KEY_DEV = 'test-key-dev';

      const { isGoogleConfigured } = await reimportGoogle();
      assert.strictEqual(isGoogleConfigured(), true);
    });

    it('should return true when TRANSLATE_PROVIDER=google and key exists (prod)', async () => {
      process.env.APP_ENV = 'production';
      process.env.TRANSLATE_PROVIDER = 'google';
      process.env.GOOGLE_API_KEY_PROD = 'test-key-prod';

      const { isGoogleConfigured } = await reimportGoogle();
      assert.strictEqual(isGoogleConfigured(), true);
    });

    it('should fallback to GOOGLE_API_KEY if per-env key missing', async () => {
      process.env.APP_ENV = 'development';
      process.env.TRANSLATE_PROVIDER = 'google';
      process.env.GOOGLE_API_KEY = 'fallback-key';
      delete process.env.GOOGLE_API_KEY_DEV;

      const { isGoogleConfigured } = await reimportGoogle();
      assert.strictEqual(isGoogleConfigured(), true);
    });

    it('should return false when TRANSLATE_PROVIDER=google but no key', async () => {
      process.env.APP_ENV = 'development';
      process.env.TRANSLATE_PROVIDER = 'google';
      delete process.env.GOOGLE_API_KEY;
      delete process.env.GOOGLE_API_KEY_DEV;
      delete process.env.GOOGLE_API_KEY_PROD;

      const { isGoogleConfigured } = await reimportGoogle();
      assert.strictEqual(isGoogleConfigured(), false);
    });
  });

  describe('validateGoogleConfig', () => {
    it('should return configured=false when provider is not google', async () => {
      process.env.APP_ENV = 'development';
      process.env.TRANSLATE_PROVIDER = 'none';

      const { validateGoogleConfig } = await reimportGoogle();
      const result = validateGoogleConfig();
      assert.strictEqual(result.configured, false);
    });

    it('should throw in production when key is missing', async () => {
      process.env.APP_ENV = 'production';
      process.env.TRANSLATE_PROVIDER = 'google';
      delete process.env.GOOGLE_API_KEY;
      delete process.env.GOOGLE_API_KEY_DEV;
      delete process.env.GOOGLE_API_KEY_PROD;

      const { validateGoogleConfig } = await reimportGoogle();

      assert.throws(
        () => validateGoogleConfig(),
        (err) => {
          assert.ok(err.message.includes('GOOGLE_API_KEY_PROD'));
          assert.ok(err.message.includes('FATAL'));
          assert.strictEqual(err.code, 'MISSING_GOOGLE_KEY_PROD');
          return true;
        }
      );
    });

    it('should warn but not throw in development when key is missing', async () => {
      process.env.APP_ENV = 'development';
      process.env.TRANSLATE_PROVIDER = 'google';
      delete process.env.GOOGLE_API_KEY;
      delete process.env.GOOGLE_API_KEY_DEV;
      delete process.env.GOOGLE_API_KEY_PROD;

      const { validateGoogleConfig } = await reimportGoogle();

      // Should not throw
      const result = validateGoogleConfig();
      assert.strictEqual(result.configured, false);
      assert.ok(result.warning);
      assert.ok(result.warning.includes('fallback'));
    });

    it('should return configured=true when key is present', async () => {
      process.env.APP_ENV = 'development';
      process.env.TRANSLATE_PROVIDER = 'google';
      process.env.GOOGLE_API_KEY_DEV = 'test-key';

      const { validateGoogleConfig } = await reimportGoogle();
      const result = validateGoogleConfig();
      assert.strictEqual(result.configured, true);
    });
  });

  describe('getProviderStats and resetProviderStats', () => {
    it('should return initial stats', async () => {
      const { getProviderStats, resetProviderStats } = await reimportGoogle();
      resetProviderStats();

      const stats = getProviderStats();
      assert.strictEqual(stats.hits, 0);
      assert.strictEqual(stats.capped, false);
      assert.ok(typeof stats.maxCalls === 'number');
    });

    it('should respect I18N_PROVIDER_MAX_CALLS', async () => {
      process.env.I18N_PROVIDER_MAX_CALLS = '50';

      const { getProviderStats, resetProviderStats } = await reimportGoogle();
      resetProviderStats();

      const stats = getProviderStats();
      assert.strictEqual(stats.maxCalls, 50);
    });
  });
});

describe('Google Translate Provider - translateText', () => {
  let originalFetch;

  beforeEach(() => {
    // Store original fetch
    originalFetch = global.fetch;
  });

  afterEach(() => {
    // Restore fetch
    global.fetch = originalFetch;
    // Restore env
    process.env = { ...originalEnv };
  });

  it('should throw NOT_CONFIGURED when provider is disabled', async () => {
    process.env.APP_ENV = 'development';
    process.env.TRANSLATE_PROVIDER = 'none';

    const { translateText, resetProviderStats } = await reimportGoogle();
    resetProviderStats();

    await assert.rejects(
      () => translateText('test'),
      (err) => {
        assert.strictEqual(err.code, 'NOT_CONFIGURED');
        return true;
      }
    );
  });

  it('should throw NOT_CONFIGURED when key is missing', async () => {
    process.env.APP_ENV = 'development';
    process.env.TRANSLATE_PROVIDER = 'google';
    delete process.env.GOOGLE_API_KEY;
    delete process.env.GOOGLE_API_KEY_DEV;

    const { translateText, resetProviderStats } = await reimportGoogle();
    resetProviderStats();

    await assert.rejects(
      () => translateText('test'),
      (err) => {
        assert.strictEqual(err.code, 'NOT_CONFIGURED');
        return true;
      }
    );
  });

  it('should throw MAX_CALLS_EXCEEDED when limit reached', async () => {
    process.env.APP_ENV = 'development';
    process.env.TRANSLATE_PROVIDER = 'google';
    process.env.GOOGLE_API_KEY_DEV = 'test-key';
    process.env.I18N_PROVIDER_MAX_CALLS = '0'; // Set to 0 to immediately trigger

    const { translateText, resetProviderStats } = await reimportGoogle();
    resetProviderStats();

    await assert.rejects(
      () => translateText('test'),
      (err) => {
        assert.strictEqual(err.code, 'MAX_CALLS_EXCEEDED');
        return true;
      }
    );
  });

  it('should successfully translate when API returns valid response', async () => {
    process.env.APP_ENV = 'development';
    process.env.TRANSLATE_PROVIDER = 'google';
    process.env.GOOGLE_API_KEY_DEV = 'test-key';
    process.env.I18N_PROVIDER_MAX_CALLS = '100';

    // Mock fetch
    global.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          translations: [{ translatedText: 'translated text' }],
        },
      }),
    });

    const { translateText, resetProviderStats, getProviderStats } = await reimportGoogle();
    resetProviderStats();

    const result = await translateText('original text');
    assert.strictEqual(result, 'translated text');

    const stats = getProviderStats();
    assert.strictEqual(stats.hits, 1);
  });

  it('should retry on 429 status', async () => {
    process.env.APP_ENV = 'development';
    process.env.TRANSLATE_PROVIDER = 'google';
    process.env.GOOGLE_API_KEY_DEV = 'test-key';
    process.env.I18N_PROVIDER_MAX_CALLS = '100';

    let callCount = 0;

    // Mock fetch to fail twice then succeed
    global.fetch = async () => {
      callCount++;
      if (callCount <= 2) {
        return {
          ok: false,
          status: 429,
          text: async () => 'Rate limited',
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            translations: [{ translatedText: 'success after retries' }],
          },
        }),
      };
    };

    const { translateText, resetProviderStats } = await reimportGoogle();
    resetProviderStats();

    const result = await translateText('test');
    assert.strictEqual(result, 'success after retries');
    assert.ok(callCount >= 3, `Expected at least 3 calls, got ${callCount}`);
  });

  it('should throw after max retries exhausted', async () => {
    process.env.APP_ENV = 'development';
    process.env.TRANSLATE_PROVIDER = 'google';
    process.env.GOOGLE_API_KEY_DEV = 'test-key';
    process.env.I18N_PROVIDER_MAX_CALLS = '100';

    // Mock fetch to always fail
    global.fetch = async () => ({
      ok: false,
      status: 500,
      text: async () => 'Server error',
    });

    const { translateText, resetProviderStats } = await reimportGoogle();
    resetProviderStats();

    await assert.rejects(
      () => translateText('test'),
      (err) => {
        assert.ok(err.message.includes('500'));
        return true;
      }
    );
  });
});

// Integration test - only runs if GOOGLE_API_KEY is available
describe('Google Translate Provider - Integration', () => {
  it('should translate Hebrew to English with real API (skip if no key)', async () => {
    const hasKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_API_KEY_DEV;

    if (!hasKey) {
      console.log('   ⏭️  Skipping integration test: No GOOGLE_API_KEY available');
      return;
    }

    process.env.APP_ENV = 'development';
    process.env.TRANSLATE_PROVIDER = 'google';

    const { translateHeToEn, resetProviderStats } = await reimportGoogle();
    resetProviderStats();

    try {
      const result = await translateHeToEn('שלום');
      assert.ok(result, 'Should return a translation');
      assert.ok(typeof result === 'string', 'Translation should be a string');
      console.log(`   ✅ Translated "שלום" → "${result}"`);
    } catch (err) {
      if (err.code === 'NOT_CONFIGURED') {
        console.log('   ⏭️  Skipping: Provider not configured');
      } else {
        throw err;
      }
    }
  });
});

/**
 * Helper to reimport the google module with fresh state
 */
async function reimportGoogle() {
  // Create a unique query param to bust the module cache
  const timestamp = Date.now() + Math.random();
  return await import(`../reports/i18n/providers/google.js?t=${timestamp}`);
}

console.log('✅ Google Translate provider tests loaded');

