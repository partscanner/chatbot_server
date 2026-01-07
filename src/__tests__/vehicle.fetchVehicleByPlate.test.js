/**
 * Unit Test: fetchVehicleByPlate Stable Return Shape
 * 
 * This test verifies that fetchVehicleByPlate returns a stable shape:
 * { found: boolean, vehicle: VehicleDTO|null }
 * 
 * This prevents the "undefined .found" bug where code expected a wrapped
 * result but got only a DTO.
 * 
 * Requirements:
 * - found is ALWAYS boolean (never undefined)
 * - vehicle is ALWAYS present (VehicleDTO with fields, even if null)
 * - No network calls (mocked)
 */

import { describe, it, before, mock } from 'node:test';
import assert from 'node:assert';

describe('fetchVehicleByPlate - Stable Return Shape', () => {
  let fetchVehicleByPlate;
  let mockFetch;
  
  before(async () => {
    // Mock global fetch to avoid network calls
    mockFetch = mock.method(global, 'fetch', async (url) => {
      // Extract plate from URL
      const plateMatch = url.match(/filters.*?(\d{7,8})/);
      const plate = plateMatch ? plateMatch[1] : '';
      
      // Mock response for "1234567" (found)
      if (plate === '1234567') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            result: {
              records: [{
                mispar_rechev: '1234567',
                tozeret_nm: 'טויוטה',
                kinuy_mishari: 'קורולה',
                shnat_yitzur: '2020',
                tzeva_rechev: 'לבן'
              }]
            }
          })
        };
      }
      
      // Mock response for "9999999" (not found)
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          result: {
            records: []
          }
        })
      };
    });
    
    // Import after mocking
    const vehicleModule = await import('../services/vehicle.service.js');
    fetchVehicleByPlate = vehicleModule.fetchVehicleByPlate;
  });
  
  describe('Return Shape Contract', () => {
    
    it('should always return an object with "found" and "vehicle" properties', async () => {
      const result = await fetchVehicleByPlate('1234567');
      
      assert.ok(
        typeof result === 'object' && result !== null,
        'Result should be a non-null object'
      );
      
      assert.ok(
        'found' in result,
        'Result must have "found" property'
      );
      
      assert.ok(
        'vehicle' in result,
        'Result must have "vehicle" property'
      );
      
      // Only these two properties should exist
      const keys = Object.keys(result);
      assert.strictEqual(
        keys.length,
        2,
        'Result should have exactly 2 properties: found and vehicle'
      );
    });
    
    it('should have "found" as a boolean (never undefined)', async () => {
      const result = await fetchVehicleByPlate('1234567');
      
      assert.strictEqual(
        typeof result.found,
        'boolean',
        '❌ BUG: found should be boolean, not ' + typeof result.found
      );
      
      assert.notStrictEqual(
        result.found,
        undefined,
        '❌ BUG: found should NEVER be undefined'
      );
    });
    
    it('should have "vehicle" as an object (never undefined)', async () => {
      const result = await fetchVehicleByPlate('1234567');
      
      assert.ok(
        typeof result.vehicle === 'object',
        'vehicle should be an object'
      );
      
      assert.notStrictEqual(
        result.vehicle,
        undefined,
        '❌ BUG: vehicle should NEVER be undefined'
      );
    });
  });
  
  describe('Found Scenario', () => {
    
    it('should return { found: true, vehicle: DTO } when vehicle exists', async () => {
      const result = await fetchVehicleByPlate('1234567');
      
      assert.strictEqual(
        result.found,
        true,
        'found should be true when vehicle exists in database'
      );
      
      assert.ok(
        result.vehicle,
        'vehicle should be present'
      );
      
      assert.ok(
        result.vehicle.make,
        'vehicle should have make when found'
      );
      
      assert.strictEqual(
        result.vehicle.licenseNumber,
        '1234567',
        'vehicle should include the requested license number'
      );
    });
    
    it('should populate DTO fields when found', async () => {
      const result = await fetchVehicleByPlate('1234567');
      
      assert.strictEqual(result.found, true);
      
      const { vehicle } = result;
      
      // DTO should have all expected fields
      assert.ok('licenseNumber' in vehicle, 'DTO should have licenseNumber');
      assert.ok('make' in vehicle, 'DTO should have make');
      assert.ok('model' in vehicle, 'DTO should have model');
      assert.ok('year' in vehicle, 'DTO should have year');
      assert.ok('color' in vehicle, 'DTO should have color');
      assert.ok('vin' in vehicle, 'DTO should have vin');
      assert.ok('engine' in vehicle, 'DTO should have engine');
      
      // Fields should have non-null values when found
      assert.ok(vehicle.make, 'make should be populated when found');
      assert.ok(vehicle.model, 'model should be populated when found');
    });
  });
  
  describe('Not Found Scenario', () => {
    
    it('should return { found: false, vehicle: DTO } when vehicle does not exist', async () => {
      const result = await fetchVehicleByPlate('9999999');
      
      assert.strictEqual(
        result.found,
        false,
        'found should be false when vehicle does not exist'
      );
      
      assert.ok(
        result.vehicle,
        'vehicle should still be present (DTO with null fields)'
      );
      
      assert.strictEqual(
        result.vehicle.licenseNumber,
        '9999999',
        'vehicle should include the requested license number even when not found'
      );
    });
    
    it('should return DTO with null fields when not found', async () => {
      const result = await fetchVehicleByPlate('9999999');
      
      assert.strictEqual(result.found, false);
      
      const { vehicle } = result;
      
      // DTO should have all expected fields
      assert.ok('licenseNumber' in vehicle, 'DTO should have licenseNumber');
      assert.ok('make' in vehicle, 'DTO should have make');
      assert.ok('model' in vehicle, 'DTO should have model');
      assert.ok('year' in vehicle, 'DTO should have year');
      assert.ok('color' in vehicle, 'DTO should have color');
      assert.ok('vin' in vehicle, 'DTO should have vin');
      assert.ok('engine' in vehicle, 'DTO should have engine');
      
      // Fields should be null when not found
      assert.strictEqual(vehicle.make, null, 'make should be null when not found');
      assert.strictEqual(vehicle.model, null, 'model should be null when not found');
      assert.strictEqual(vehicle.year, null, 'year should be null when not found');
      assert.strictEqual(vehicle.color, null, 'color should be null when not found');
    });
  });
  
  describe('Usage Pattern Validation', () => {
    
    it('should support destructuring { found, vehicle }', async () => {
      const { found, vehicle } = await fetchVehicleByPlate('1234567');
      
      assert.strictEqual(typeof found, 'boolean');
      assert.ok(vehicle);
      assert.ok(vehicle.make);
    });
    
    it('should support if (!found) check', async () => {
      const { found } = await fetchVehicleByPlate('9999999');
      
      if (!found) {
        // This branch should execute
        assert.ok(true, 'Not found branch should execute');
      } else {
        assert.fail('Should have entered !found branch');
      }
    });
    
    it('should support if (found) check', async () => {
      const { found } = await fetchVehicleByPlate('1234567');
      
      if (found) {
        // This branch should execute
        assert.ok(true, 'Found branch should execute');
      } else {
        assert.fail('Should have entered found branch');
      }
    });
  });
  
  describe('Regression Prevention', () => {
    
    it('should never return undefined for found property', async () => {
      const results = [
        await fetchVehicleByPlate('1234567'),  // found
        await fetchVehicleByPlate('9999999')   // not found
      ];
      
      results.forEach((result, i) => {
        assert.notStrictEqual(
          result.found,
          undefined,
          `❌ REGRESSION: result[${i}].found is undefined (should be boolean)`
        );
      });
    });
    
    it('should never return undefined for vehicle property', async () => {
      const results = [
        await fetchVehicleByPlate('1234567'),  // found
        await fetchVehicleByPlate('9999999')   // not found
      ];
      
      results.forEach((result, i) => {
        assert.notStrictEqual(
          result.vehicle,
          undefined,
          `❌ REGRESSION: result[${i}].vehicle is undefined (should be DTO)`
        );
      });
    });
    
    it('should prevent branching on vehicleResult.data (wrong property)', async () => {
      const result = await fetchVehicleByPlate('1234567');
      
      // Old buggy code expected .data property
      assert.strictEqual(
        'data' in result,
        false,
        'Result should NOT have .data property (should use .vehicle)'
      );
      
      // Correct property should exist
      assert.ok(
        'vehicle' in result,
        'Result should have .vehicle property'
      );
    });
    
    it('should prevent branching on vehicleResult.source (wrong property)', async () => {
      const result = await fetchVehicleByPlate('1234567');
      
      // Old code expected .source property
      assert.strictEqual(
        'source' in result,
        false,
        'Result should NOT have .source property (not implemented yet)'
      );
    });
  });
  
  describe('Error Handling', () => {
    
    it('should throw error for invalid plate (too short)', async () => {
      await assert.rejects(
        async () => await fetchVehicleByPlate('123'),
        /Invalid license plate/,
        'Should throw error for plates shorter than 6 digits'
      );
    });
    
    it('should throw error for null plate', async () => {
      await assert.rejects(
        async () => await fetchVehicleByPlate(null),
        /Invalid license plate/,
        'Should throw error for null plate'
      );
    });
    
    it('should throw error for empty plate', async () => {
      await assert.rejects(
        async () => await fetchVehicleByPlate(''),
        /Invalid license plate/,
        'Should throw error for empty plate'
      );
    });
  });
});

