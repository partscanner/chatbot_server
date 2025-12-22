/**
 * Tests for n8n Integration Client
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert';
import { searchParts } from '../integrations/n8n/client.js';
import { N8N_ERROR_CODES } from '../integrations/n8n/types.js';

// Mock config
let originalConfig;
let mockConfig = {
  n8n: null, // Will be set in tests
};

describe('n8n Client', () => {
  
  before(async () => {
    // Store original config
    const configModule = await import('../config/runtimeEnv.js');
    originalConfig = configModule.default;
    
    // Mock the config module
    configModule.default = mockConfig;
  });
  
  beforeEach(() => {
    // Reset mock config before each test
    mockConfig.n8n = null;
    
    // Reset fetch mock
    global.fetch = undefined;
  });
  
  describe('when n8n is disabled', () => {
    it('should return DISABLED error code', async () => {
      mockConfig.n8n = null;
      
      const payload = {
        vehicle: { make: 'TOYOTA', model: 'COROLLA', year: '2015' },
        part: 'brake pads',
        language: 'he',
      };
      
      const result = await searchParts(payload, 'test-request-id');
      
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.errorCode, N8N_ERROR_CODES.DISABLED);
      assert.strictEqual(result.results.length, 0);
      assert.strictEqual(result.meta.requestId, 'test-request-id');
      assert.strictEqual(result.meta.attempts, 0);
    });
  });
  
  describe('when n8n is enabled', () => {
    beforeEach(() => {
      mockConfig.n8n = {
        webhookUrl: 'https://n8n.example.com/webhook/test',
        authToken: 'test-token',
        timeoutMs: 5000,
        retryCount: 1,
        retryDelayMs: 100,
      };
    });
    
    it('should return success with 3 results', async () => {
      const mockResponse = {
        success: true,
        results: [
          { title: 'Brake Pads Set 1', url: 'https://amazon.com/1', price: '$45.99', source: 'amazon', rank: 1 },
          { title: 'Brake Pads Set 2', url: 'https://ebay.com/2', price: '$38.50', source: 'ebay', rank: 2 },
          { title: 'Brake Pads Set 3', url: 'https://amazon.com/3', price: '$52.00', source: 'amazon', rank: 3 },
        ],
      };
      
      global.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => mockResponse,
      });
      
      const payload = {
        vehicle: { make: 'TOYOTA', model: 'COROLLA', year: '2015' },
        part: 'brake pads',
        language: 'he',
      };
      
      const result = await searchParts(payload, 'test-request-id');
      
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.results.length, 3);
      assert.strictEqual(result.results[0].title, 'Brake Pads Set 1');
      assert.strictEqual(result.results[0].url, 'https://amazon.com/1');
      assert.strictEqual(result.meta.requestId, 'test-request-id');
      assert.strictEqual(result.meta.attempts, 1);
      assert.ok(result.meta.durationMs >= 0);
    });
    
    it('should return success with empty results', async () => {
      const mockResponse = {
        success: true,
        results: [],
      };
      
      global.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => mockResponse,
      });
      
      const payload = {
        vehicle: { make: 'TOYOTA', model: 'COROLLA' },
        part: 'non-existent-part',
        language: 'he',
      };
      
      const result = await searchParts(payload);
      
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.results.length, 0);
      assert.strictEqual(result.meta.requestId, undefined);
    });
    
    it('should return TIMEOUT on request timeout', async () => {
      mockConfig.n8n.timeoutMs = 50; // Very short timeout
      
      global.fetch = async (url, options) => {
        // Simulate slow response
        await new Promise(resolve => setTimeout(resolve, 200));
        
        // Check if aborted
        if (options.signal.aborted) {
          const error = new Error('The operation was aborted');
          error.name = 'AbortError';
          throw error;
        }
        
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, results: [] }),
        };
      };
      
      const payload = {
        vehicle: { make: 'TOYOTA', model: 'COROLLA' },
        part: 'brake pads',
        language: 'he',
      };
      
      const result = await searchParts(payload, 'timeout-test');
      
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.errorCode, N8N_ERROR_CODES.TIMEOUT);
      assert.ok(result.errorMessage.includes('timed out'));
      assert.strictEqual(result.results.length, 0);
      assert.strictEqual(result.meta.attempts, 2); // Initial + 1 retry
    });
    
    it('should return NETWORK on network error', async () => {
      global.fetch = async () => {
        throw new Error('Network connection failed');
      };
      
      const payload = {
        vehicle: { make: 'TOYOTA', model: 'COROLLA' },
        part: 'brake pads',
        language: 'he',
      };
      
      const result = await searchParts(payload, 'network-error-test');
      
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.errorCode, N8N_ERROR_CODES.NETWORK);
      assert.ok(result.errorMessage.includes('Network connection failed'));
      assert.strictEqual(result.results.length, 0);
      assert.strictEqual(result.meta.attempts, 2); // Initial + 1 retry
    });
    
    it('should return INVALID_RESPONSE on invalid JSON', async () => {
      global.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new Error('Unexpected token < in JSON');
        },
      });
      
      const payload = {
        vehicle: { make: 'TOYOTA', model: 'COROLLA' },
        part: 'brake pads',
        language: 'he',
      };
      
      const result = await searchParts(payload);
      
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.errorCode, N8N_ERROR_CODES.INVALID_RESPONSE);
      assert.ok(result.errorMessage.includes('Invalid JSON'));
      assert.strictEqual(result.results.length, 0);
    });
    
    it('should return INVALID_RESPONSE on missing results array', async () => {
      global.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({ success: true }), // Missing 'results' field
      });
      
      const payload = {
        vehicle: { make: 'TOYOTA', model: 'COROLLA' },
        part: 'brake pads',
        language: 'he',
      };
      
      const result = await searchParts(payload);
      
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.errorCode, N8N_ERROR_CODES.INVALID_RESPONSE);
      assert.ok(result.errorMessage.includes('not an array'));
    });
    
    it('should return N8N_ERROR when n8n returns error response', async () => {
      global.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          success: false,
          error: { message: 'SerpAPI rate limit exceeded' },
        }),
      });
      
      const payload = {
        vehicle: { make: 'TOYOTA', model: 'COROLLA' },
        part: 'brake pads',
        language: 'he',
      };
      
      const result = await searchParts(payload);
      
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.errorCode, N8N_ERROR_CODES.N8N_ERROR);
      assert.ok(result.errorMessage.includes('SerpAPI rate limit exceeded'));
    });
    
    it('should pass requestId in X-Request-ID header', async () => {
      let capturedHeaders = null;
      
      global.fetch = async (url, options) => {
        capturedHeaders = options.headers;
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, results: [] }),
        };
      };
      
      const payload = {
        vehicle: { make: 'TOYOTA', model: 'COROLLA' },
        part: 'brake pads',
        language: 'he',
      };
      
      await searchParts(payload, 'my-custom-request-id');
      
      assert.strictEqual(capturedHeaders['X-Request-ID'], 'my-custom-request-id');
    });
    
    it('should pass Authorization header when authToken is configured', async () => {
      let capturedHeaders = null;
      
      global.fetch = async (url, options) => {
        capturedHeaders = options.headers;
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, results: [] }),
        };
      };
      
      const payload = {
        vehicle: { make: 'TOYOTA', model: 'COROLLA' },
        part: 'brake pads',
        language: 'he',
      };
      
      await searchParts(payload);
      
      assert.strictEqual(capturedHeaders['Authorization'], 'Bearer test-token');
    });
    
    it('should retry on failure up to retryCount times', async () => {
      let attemptCount = 0;
      
      global.fetch = async () => {
        attemptCount++;
        if (attemptCount < 2) {
          throw new Error('Temporary network error');
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, results: [] }),
        };
      };
      
      mockConfig.n8n.retryCount = 2;
      mockConfig.n8n.retryDelayMs = 10; // Fast retry for testing
      
      const payload = {
        vehicle: { make: 'TOYOTA', model: 'COROLLA' },
        part: 'brake pads',
        language: 'he',
      };
      
      const result = await searchParts(payload);
      
      assert.strictEqual(result.success, true);
      assert.strictEqual(attemptCount, 2);
      assert.strictEqual(result.meta.attempts, 2);
    });
  });
  
});

