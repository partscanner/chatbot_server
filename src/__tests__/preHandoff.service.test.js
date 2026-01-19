/**
 * Tests for Pre-Handoff Service
 */

import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert';
import { executePreHandoff } from '../services/preHandoff.service.js';

// Mock modules
let mockConfig;
let mockN8nSearchParts;

// Setup mocks before tests
before(async () => {
  // Mock config
  const configModule = await import('../config/runtimeEnv.js');
  mockConfig = configModule.default;
  
  // Mock n8n client
  const n8nClientModule = await import('../integrations/n8n/client.js');
  mockN8nSearchParts = n8nClientModule.searchParts;
});

describe('preHandoff.service', () => {
  
  const mockUser = {
    _id: 'user123',
    phone: '972545908505',
    language: 'he',
    lastVehicle: {
      make: 'TOYOTA',
      model: 'COROLLA',
      year: '2015'
    },
    lastPlate: '1234567'
  };
  
  beforeEach(() => {
    // Reset mocks before each test
    mockConfig.n8n = null;
  });
  
  describe('when n8n is disabled', () => {
    it('should return disabled status with DISABLED errorCode', async () => {
      mockConfig.n8n = null;
      
      const result = await executePreHandoff(mockUser, 'brake pads', 'test-req-id');
      
      assert.strictEqual(result.status, 'disabled');
      assert.strictEqual(result.results.length, 0);
      assert.strictEqual(result.errorCode, 'DISABLED', 'Disabled status must have DISABLED errorCode');
      assert.strictEqual(result.errorMessage, null);
      assert.ok(result.meta);
      assert.strictEqual(result.meta.requestId, 'test-req-id');
      assert.ok(result.meta.durationMs >= 0);
      assert.ok(result.meta.timestamp);
    });
  });
  
  describe('when n8n is enabled', () => {
    beforeEach(() => {
      mockConfig.n8n = {
        webhookUrl: 'https://n8n.test.com/webhook',
        authToken: 'test-token',
        timeoutMs: 5000,
        retryCount: 1,
        retryDelayMs: 100
      };
    });
    
    it('should return success_with_results when n8n returns results', async () => {
      // Mock n8n client to return success
      const originalSearchParts = mockN8nSearchParts;
      
      const n8nClientModule = await import('../integrations/n8n/client.js');
      n8nClientModule.searchParts = async () => ({
        success: true,
        results: [
          { title: 'Brake Pads 1', url: 'https://amazon.com/1', price: '$45' },
          { title: 'Brake Pads 2', url: 'https://ebay.com/2', price: '$38' }
        ],
        meta: { requestId: 'test-req-id', durationMs: 1234, attempts: 1 }
      });
      
      const result = await executePreHandoff(mockUser, 'brake pads', 'test-req-id');
      
      assert.strictEqual(result.status, 'success_with_results');
      assert.strictEqual(result.results.length, 2);
      assert.strictEqual(result.results[0].title, 'Brake Pads 1');
      assert.strictEqual(result.errorCode, null, 'Success status must have null errorCode');
      assert.strictEqual(result.errorMessage, null, 'Success status must have null errorMessage');
      assert.ok(result.meta);
      assert.strictEqual(result.meta.requestId, 'test-req-id');
      
      // Restore original
      n8nClientModule.searchParts = originalSearchParts;
    });
    
    it('should return success_empty when n8n returns 0 results', async () => {
      const originalSearchParts = mockN8nSearchParts;
      
      const n8nClientModule = await import('../integrations/n8n/client.js');
      n8nClientModule.searchParts = async () => ({
        success: true,
        results: [],
        meta: { requestId: 'test-req-id', durationMs: 1234, attempts: 1 }
      });
      
      const result = await executePreHandoff(mockUser, 'non-existent-part', 'test-req-id');
      
      assert.strictEqual(result.status, 'success_empty');
      assert.strictEqual(result.results.length, 0);
      assert.strictEqual(result.errorCode, null, 'Success_empty must have null errorCode');
      assert.strictEqual(result.errorMessage, null, 'Success_empty must have null errorMessage');
      assert.ok(result.meta);
      
      // Restore original
      n8nClientModule.searchParts = originalSearchParts;
    });
    
    it('should return failed on timeout', async () => {
      const originalSearchParts = mockN8nSearchParts;
      
      const n8nClientModule = await import('../integrations/n8n/client.js');
      n8nClientModule.searchParts = async () => ({
        success: false,
        results: [],
        errorCode: 'TIMEOUT',
        errorMessage: 'Request timed out after 5000ms',
        meta: { requestId: 'test-req-id', durationMs: 5012, attempts: 2 }
      });
      
      const result = await executePreHandoff(mockUser, 'brake pads', 'test-req-id');
      
      assert.strictEqual(result.status, 'failed');
      assert.strictEqual(result.results.length, 0);
      assert.strictEqual(result.errorCode, 'TIMEOUT', 'Failed status must have errorCode');
      assert.ok(result.errorMessage.includes('timed out'));
      assert.ok(result.meta);
      
      // Restore original
      n8nClientModule.searchParts = originalSearchParts;
    });
    
    it('should return failed on network error', async () => {
      const originalSearchParts = mockN8nSearchParts;
      
      const n8nClientModule = await import('../integrations/n8n/client.js');
      n8nClientModule.searchParts = async () => ({
        success: false,
        results: [],
        errorCode: 'NETWORK',
        errorMessage: 'Network connection failed',
        meta: { requestId: 'test-req-id', durationMs: 234, attempts: 2 }
      });
      
      const result = await executePreHandoff(mockUser, 'brake pads', 'test-req-id');
      
      assert.strictEqual(result.status, 'failed');
      assert.strictEqual(result.errorCode, 'NETWORK');
      assert.ok(result.errorMessage.includes('Network'));
      
      // Restore original
      n8nClientModule.searchParts = originalSearchParts;
    });
    
    it('should return failed on invalid response', async () => {
      const originalSearchParts = mockN8nSearchParts;
      
      const n8nClientModule = await import('../integrations/n8n/client.js');
      n8nClientModule.searchParts = async () => ({
        success: false,
        results: [],
        errorCode: 'INVALID_RESPONSE',
        errorMessage: 'Invalid JSON response from n8n',
        meta: { requestId: 'test-req-id', durationMs: 456, attempts: 2 }
      });
      
      const result = await executePreHandoff(mockUser, 'brake pads', 'test-req-id');
      
      assert.strictEqual(result.status, 'failed');
      assert.strictEqual(result.errorCode, 'INVALID_RESPONSE');
      assert.ok(result.errorMessage.includes('Invalid JSON'));
      
      // Restore original
      n8nClientModule.searchParts = originalSearchParts;
    });
    
    it('should limit results to 3 even if n8n returns more', async () => {
      const originalSearchParts = mockN8nSearchParts;
      
      const n8nClientModule = await import('../integrations/n8n/client.js');
      n8nClientModule.searchParts = async () => ({
        success: true,
        results: [
          { title: 'Item 1', url: 'https://a.com/1' },
          { title: 'Item 2', url: 'https://a.com/2' },
          { title: 'Item 3', url: 'https://a.com/3' },
          { title: 'Item 4', url: 'https://a.com/4' },
          { title: 'Item 5', url: 'https://a.com/5' }
        ],
        meta: { requestId: 'test-req-id', durationMs: 1234, attempts: 1 }
      });
      
      const result = await executePreHandoff(mockUser, 'brake pads', 'test-req-id');
      
      assert.strictEqual(result.status, 'success_with_results');
      assert.strictEqual(result.results.length, 3, 'Should limit to 3 results');
      assert.strictEqual(result.results[0].title, 'Item 1');
      assert.strictEqual(result.results[1].title, 'Item 2');
      assert.strictEqual(result.results[2].title, 'Item 3');
      
      // Restore original
      n8nClientModule.searchParts = originalSearchParts;
    });
    
    it('should build correct n8n payload', async () => {
      const originalSearchParts = mockN8nSearchParts;
      let capturedPayload = null;
      
      const n8nClientModule = await import('../integrations/n8n/client.js');
      n8nClientModule.searchParts = async (payload) => {
        capturedPayload = payload;
        return {
          success: true,
          results: [],
          meta: { requestId: 'test-req-id', durationMs: 100, attempts: 1 }
        };
      };
      
      await executePreHandoff(mockUser, 'brake pads front', 'test-req-id');
      
      assert.ok(capturedPayload, 'Payload should be captured');
      assert.strictEqual(capturedPayload.part, 'brake pads front');
      assert.strictEqual(capturedPayload.language, 'he');
      assert.strictEqual(capturedPayload.vehicle.make, 'TOYOTA');
      assert.strictEqual(capturedPayload.vehicle.model, 'COROLLA');
      assert.strictEqual(capturedPayload.vehicle.year, '2015');
      assert.strictEqual(capturedPayload.metadata.requestId, 'test-req-id');
      assert.strictEqual(capturedPayload.metadata.phone, '972545908505');
      assert.strictEqual(capturedPayload.metadata.plate, '1234567');
      
      // Restore original
      n8nClientModule.searchParts = originalSearchParts;
    });
  });
  
});

