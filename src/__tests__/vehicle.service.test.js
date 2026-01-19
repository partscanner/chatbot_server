import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert';

/**
 * Unit Tests for vehicle.service.js
 * 
 * Tests the active+fallback logic and error handling.
 * Uses Node.js built-in test runner (node:test) available in Node 18+.
 * 
 * Note: These tests use the real config from .env but mock fetch() to avoid actual API calls.
 * The GOV_API_* environment variables should be set in .env for tests to pass.
 */

// Store original fetch
let originalFetch;

// Mock fetch function
let mockFetchCalls = [];
let mockFetchResponses = [];

function setupFetchMock() {
  originalFetch = global.fetch;
  mockFetchCalls = [];
  mockFetchResponses = [];
  
  global.fetch = async (url, options) => {
    mockFetchCalls.push({ url, options });
    
    const response = mockFetchResponses.shift();
    if (!response) {
      throw new Error('No mock response configured');
    }
    
    if (response.shouldReject) {
      throw response.error;
    }
    
    return {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      json: async () => response.data
    };
  };
}

function teardownFetchMock() {
  global.fetch = originalFetch;
}

describe('vehicle.service.js', () => {
  
  before(() => {
    console.log('📝 Starting vehicle.service.js tests...\n');
  });
  
  after(() => {
    console.log('\n✅ All vehicle.service.js tests complete');
  });
  
  describe('fetchVehicleByPlate - Active Dataset', () => {
    
    beforeEach(() => {
      setupFetchMock();
    });
    
    after(() => {
      teardownFetchMock();
    });
    
    it('should find vehicle in active dataset', async () => {
      // Mock successful response from active dataset
      mockFetchResponses.push({
        ok: true,
        status: 200,
        statusText: 'OK',
        data: {
          success: true,
          result: {
            records: [{
              mispar_rechev: '1234567',
              tozeret_nm: 'Toyota',
              kinuy_mishari: 'Toyota Corolla',
              shnat_yitzur: '2018',
              tzeva_rechev: 'White'
            }]
          }
        }
      });
      
      // Dynamically import the service (to use mocked fetch)
      const { getVehicleInfo: fetchVehicleByPlate } = await import('../services/vehicle.service.js');
      
      const result = await fetchVehicleByPlate('1234567');
      
      assert.strictEqual(result.found, true, 'Vehicle should be found');
      assert.strictEqual(result.source, 'active', 'Source should be active');
      assert.strictEqual(result.data.make, 'TOYOTA', 'Make should match (uppercase)');
      assert.strictEqual(result.data.model, 'Corolla', 'Model should match');
      assert.strictEqual(result.data.year, 2018, 'Year should match (as number)');
      assert.strictEqual(result.data.color, 'White', 'Color should match');
      assert.strictEqual(mockFetchCalls.length, 1, 'Should make exactly 1 API call');
    });
  });
  
  describe('fetchVehicleByPlate - Fallback Dataset', () => {
    
    beforeEach(() => {
      setupFetchMock();
    });
    
    after(() => {
      teardownFetchMock();
    });
    
    it('should find vehicle in inactive dataset when not in active', async () => {
      // Mock empty response from active dataset
      mockFetchResponses.push({
        ok: true,
        status: 200,
        statusText: 'OK',
        data: {
          success: true,
          result: {
            records: []
          }
        }
      });
      
      // Mock successful response from inactive dataset
      mockFetchResponses.push({
        ok: true,
        status: 200,
        statusText: 'OK',
        data: {
          success: true,
          result: {
            records: [{
              mispar_rechev: '8888888',
              tozeret_nm: 'Honda',
              kinuy_mishari: 'Honda Civic',
              shnat_yitzur: '2015',
              tzeva_rechev: 'Blue'
            }]
          }
        }
      });
      
      const { getVehicleInfo: fetchVehicleByPlate } = await import('../services/vehicle.service.js');
      
      const result = await fetchVehicleByPlate('8888888');
      
      assert.strictEqual(result.found, true, 'Vehicle should be found');
      assert.strictEqual(result.source, 'inactive', 'Source should be inactive');
      assert.strictEqual(result.data.make, 'HONDA', 'Make should match (uppercase)');
      assert.strictEqual(result.data.model, 'Civic', 'Model should match');
      assert.strictEqual(mockFetchCalls.length, 2, 'Should make 2 API calls (active + inactive)');
    });
  });
  
  describe('fetchVehicleByPlate - Not Found', () => {
    
    beforeEach(() => {
      setupFetchMock();
    });
    
    after(() => {
      teardownFetchMock();
    });
    
    it('should return not found when vehicle is in neither dataset', async () => {
      // Mock empty response from active dataset
      mockFetchResponses.push({
        ok: true,
        status: 200,
        statusText: 'OK',
        data: {
          success: true,
          result: {
            records: []
          }
        }
      });
      
      // Mock empty response from inactive dataset
      mockFetchResponses.push({
        ok: true,
        status: 200,
        statusText: 'OK',
        data: {
          success: true,
          result: {
            records: []
          }
        }
      });
      
      const { getVehicleInfo: fetchVehicleByPlate } = await import('../services/vehicle.service.js');
      
      const result = await fetchVehicleByPlate('9999999');
      
      assert.strictEqual(result.found, false, 'Vehicle should not be found');
      assert.strictEqual(result.source, null, 'Source should be null');
      assert.strictEqual(result.data.make, null, 'Make should be null');
      assert.strictEqual(mockFetchCalls.length, 2, 'Should try both datasets');
    });
  });
  
  describe('fetchVehicleByPlate - Error Handling', () => {
    
    beforeEach(() => {
      setupFetchMock();
    });
    
    after(() => {
      teardownFetchMock();
    });
    
    it('should handle active dataset error and try fallback', async () => {
      // Mock error from active dataset
      mockFetchResponses.push({
        shouldReject: true,
        error: new Error('Network error')
      });
      
      // Mock successful response from inactive dataset
      mockFetchResponses.push({
        ok: true,
        status: 200,
        statusText: 'OK',
        data: {
          success: true,
          result: {
            records: [{
              mispar_rechev: '7777777',
              tozeret_nm: 'Mazda',
              kinuy_mishari: 'Mazda CX-5',
              shnat_yitzur: '2020',
              tzeva_rechev: 'Red'
            }]
          }
        }
      });
      
      const { getVehicleInfo: fetchVehicleByPlate } = await import('../services/vehicle.service.js');
      
      const result = await fetchVehicleByPlate('7777777');
      
      assert.strictEqual(result.found, true, 'Should still find vehicle in fallback');
      assert.strictEqual(result.source, 'inactive', 'Source should be inactive');
      assert.strictEqual(result.data.make, 'MAZDA', 'Make should match (uppercase)');
    });
    
    it('should return not found when both datasets error', async () => {
      // Mock error from active dataset
      mockFetchResponses.push({
        shouldReject: true,
        error: new Error('Network error')
      });
      
      // Mock error from inactive dataset
      mockFetchResponses.push({
        shouldReject: true,
        error: new Error('Network error')
      });
      
      const { getVehicleInfo: fetchVehicleByPlate } = await import('../services/vehicle.service.js');
      
      const result = await fetchVehicleByPlate('6666666');
      
      assert.strictEqual(result.found, false, 'Vehicle should not be found');
      assert.strictEqual(result.source, null, 'Source should be null');
      // Should not throw - error handling should be graceful
    });
    
    it('should handle HTTP 500 error gracefully', async () => {
      // Mock 500 error from active dataset
      mockFetchResponses.push({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        data: {}
      });
      
      // Mock successful response from inactive dataset
      mockFetchResponses.push({
        ok: true,
        status: 200,
        statusText: 'OK',
        data: {
          success: true,
          result: {
            records: [{
              mispar_rechev: '5555555',
              tozeret_nm: 'Kia',
              kinuy_mishari: 'Kia Sportage',
              shnat_yitzur: '2019',
              tzeva_rechev: 'Black'
            }]
          }
        }
      });
      
      const { getVehicleInfo: fetchVehicleByPlate } = await import('../services/vehicle.service.js');
      
      const result = await fetchVehicleByPlate('5555555');
      
      assert.strictEqual(result.found, true, 'Should find vehicle in fallback despite active error');
      assert.strictEqual(result.source, 'inactive', 'Source should be inactive');
    });
    
    it('should handle HTTP 404 error gracefully', async () => {
      // Mock 404 error from both datasets
      mockFetchResponses.push({
        ok: false,
        status: 404,
        statusText: 'Not Found',
        data: {}
      });
      
      mockFetchResponses.push({
        ok: false,
        status: 404,
        statusText: 'Not Found',
        data: {}
      });
      
      const { getVehicleInfo: fetchVehicleByPlate } = await import('../services/vehicle.service.js');
      
      const result = await fetchVehicleByPlate('4444444');
      
      assert.strictEqual(result.found, false, 'Vehicle should not be found');
      assert.strictEqual(result.source, null, 'Source should be null');
      // Should not throw
    });
  });
});

