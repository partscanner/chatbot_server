/**
 * Unit Test: Vehicle Normalization for AutoLinksRequest
 * 
 * Tests that vehicle.make is correctly mapped to vehicle.manufacturer
 * for AutoLinksRequest creation.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

// Mock helper function (extracted from studio.conversation.service.js for testing)
function normalizeVehicleForEnqueue(vehicle, fallbackPlate = '') {
  // Normalize year to string (handle both string and number inputs)
  let yearStr = '';
  if (vehicle.year) {
    yearStr = typeof vehicle.year === 'number' 
      ? String(vehicle.year) 
      : String(vehicle.year).trim();
  }
  
  const normalized = {
    plate: vehicle.plate || fallbackPlate || '',
    manufacturer: vehicle.manufacturer || vehicle.make || '',
    year: yearStr,
    model: vehicle.model || '',
    color: vehicle.color || '',
    kinui_mishari: vehicle.kinui_mishari || ''
  };
  
  return normalized;
}

describe('Vehicle Normalization for AutoLinksRequest', () => {
  test('Maps vehicle.make to vehicle.manufacturer when manufacturer missing', () => {
    const rawVehicle = {
      make: 'קיה',
      model: 'SPORTAGE',
      year: '2017',
      plate: '1234567'
    };
    
    const normalized = normalizeVehicleForEnqueue(rawVehicle);
    
    assert.strictEqual(normalized.manufacturer, 'קיה', 'Should map make to manufacturer');
    assert.strictEqual(normalized.model, 'SPORTAGE');
    assert.strictEqual(normalized.year, '2017');
    assert.strictEqual(normalized.plate, '1234567');
  });
  
  test('Prefers vehicle.manufacturer over vehicle.make when both present', () => {
    const rawVehicle = {
      manufacturer: 'Kia',
      make: 'KIA MOTORS',
      model: 'SPORTAGE',
      year: '2017'
    };
    
    const normalized = normalizeVehicleForEnqueue(rawVehicle);
    
    assert.strictEqual(normalized.manufacturer, 'Kia', 'Should prefer manufacturer over make');
  });
  
  test('Uses fallbackPlate when vehicle.plate missing', () => {
    const rawVehicle = {
      make: 'Toyota',
      model: 'Corolla',
      year: '2015'
      // No plate
    };
    
    const normalized = normalizeVehicleForEnqueue(rawVehicle, '9876543');
    
    assert.strictEqual(normalized.plate, '9876543', 'Should use fallbackPlate');
    assert.strictEqual(normalized.manufacturer, 'Toyota');
  });
  
  test('Handles empty vehicle object with fallbacks', () => {
    const rawVehicle = {};
    
    const normalized = normalizeVehicleForEnqueue(rawVehicle, '1111111');
    
    assert.strictEqual(normalized.plate, '1111111', 'Should use fallbackPlate');
    assert.strictEqual(normalized.manufacturer, '', 'Should be empty string');
    assert.strictEqual(normalized.year, '', 'Should be empty string');
    assert.strictEqual(normalized.model, '', 'Should be empty string');
  });
  
  test('Returns empty manufacturer when both make and manufacturer missing', () => {
    const rawVehicle = {
      model: 'Unknown',
      year: '2020',
      plate: '5555555'
    };
    
    const normalized = normalizeVehicleForEnqueue(rawVehicle);
    
    assert.strictEqual(normalized.manufacturer, '', 'Should be empty when both missing');
    assert.strictEqual(normalized.plate, '5555555');
  });
  
  test('Preserves additional fields like kinui_mishari and color', () => {
    const rawVehicle = {
      make: 'Honda',
      model: 'Civic',
      year: '2018',
      plate: '7777777',
      color: 'Blue',
      kinui_mishari: 'Civic LX'
    };
    
    const normalized = normalizeVehicleForEnqueue(rawVehicle);
    
    assert.strictEqual(normalized.manufacturer, 'Honda');
    assert.strictEqual(normalized.color, 'Blue');
    assert.strictEqual(normalized.kinui_mishari, 'Civic LX');
  });
  
  test('Converts year from number to string (payload validator requires string)', () => {
    const rawVehicle = {
      make: 'קיה',
      model: 'SPORTAGE',
      year: 2017,  // ← NUMBER input
      plate: '1234567'
    };
    
    const normalized = normalizeVehicleForEnqueue(rawVehicle);
    
    assert.strictEqual(normalized.year, '2017', 'Should convert number to string');
    assert.strictEqual(typeof normalized.year, 'string', 'year must be string type');
  });
  
  test('Handles year as string (already correct format)', () => {
    const rawVehicle = {
      make: 'Toyota',
      model: 'Corolla',
      year: '2015',  // ← STRING input
      plate: '9876543'
    };
    
    const normalized = normalizeVehicleForEnqueue(rawVehicle);
    
    assert.strictEqual(normalized.year, '2015');
    assert.strictEqual(typeof normalized.year, 'string');
  });
  
  test('Handles missing year (returns empty string)', () => {
    const rawVehicle = {
      make: 'BMW',
      model: 'X5',
      // No year
      plate: '5555555'
    };
    
    const normalized = normalizeVehicleForEnqueue(rawVehicle);
    
    assert.strictEqual(normalized.year, '', 'Should be empty string when year missing');
    assert.strictEqual(typeof normalized.year, 'string', 'year must always be string type');
  });
});

