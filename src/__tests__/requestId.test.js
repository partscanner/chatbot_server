/**
 * Tests for Request ID Utilities
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { 
  generateRequestId, 
  shortId, 
  getOrCreateRequestId, 
  isValidRequestId 
} from '../utils/requestId.js';

describe('requestId utilities', () => {
  
  describe('generateRequestId', () => {
    it('should generate a valid UUIDv4', () => {
      const id = generateRequestId();
      assert.ok(id);
      assert.strictEqual(typeof id, 'string');
      assert.ok(isValidRequestId(id));
    });
    
    it('should generate unique IDs', () => {
      const id1 = generateRequestId();
      const id2 = generateRequestId();
      assert.notStrictEqual(id1, id2);
    });
  });
  
  describe('shortId', () => {
    it('should return first 8 characters', () => {
      const fullId = '12345678-1234-4567-8901-123456789012';
      const short = shortId(fullId);
      assert.strictEqual(short, '12345678');
    });
    
    it('should handle short strings gracefully', () => {
      const short = shortId('abc');
      assert.strictEqual(short, 'abc');
    });
    
    it('should handle null/undefined', () => {
      assert.strictEqual(shortId(null), '????????');
      assert.strictEqual(shortId(undefined), '????????');
    });
    
    it('should handle non-string input', () => {
      assert.strictEqual(shortId(123), '????????');
      assert.strictEqual(shortId({}), '????????');
    });
  });
  
  describe('getOrCreateRequestId', () => {
    it('should use existing X-Request-ID header', () => {
      const existingId = '11111111-2222-4333-8444-555555555555';
      const req = {
        headers: {
          'x-request-id': existingId
        }
      };
      
      const id = getOrCreateRequestId(req);
      assert.strictEqual(id, existingId);
    });
    
    it('should use existing X-Request-ID header (uppercase)', () => {
      const existingId = '11111111-2222-4333-8444-555555555555';
      const req = {
        headers: {
          'X-Request-ID': existingId
        }
      };
      
      const id = getOrCreateRequestId(req);
      assert.strictEqual(id, existingId);
    });
    
    it('should trim whitespace from existing ID', () => {
      const existingId = '  11111111-2222-4333-8444-555555555555  ';
      const req = {
        headers: {
          'x-request-id': existingId
        }
      };
      
      const id = getOrCreateRequestId(req);
      assert.strictEqual(id, '11111111-2222-4333-8444-555555555555');
    });
    
    it('should generate new ID if header is empty', () => {
      const req = {
        headers: {
          'x-request-id': ''
        }
      };
      
      const id = getOrCreateRequestId(req);
      assert.ok(id);
      assert.ok(isValidRequestId(id));
    });
    
    it('should generate new ID if header is missing', () => {
      const req = {
        headers: {}
      };
      
      const id = getOrCreateRequestId(req);
      assert.ok(id);
      assert.ok(isValidRequestId(id));
    });
  });
  
  describe('isValidRequestId', () => {
    it('should validate correct UUIDv4', () => {
      const validId = '12345678-1234-4567-8901-123456789012';
      assert.ok(isValidRequestId(validId));
    });
    
    it('should reject invalid formats', () => {
      assert.ok(!isValidRequestId('not-a-uuid'));
      assert.ok(!isValidRequestId('12345678'));
      assert.ok(!isValidRequestId(''));
      assert.ok(!isValidRequestId(null));
      assert.ok(!isValidRequestId(undefined));
    });
    
    it('should reject UUIDv1 (version 1)', () => {
      const uuidv1 = '12345678-1234-1567-8901-123456789012';
      assert.ok(!isValidRequestId(uuidv1));
    });
    
    it('should accept UUIDv4 (version 4)', () => {
      const uuidv4 = '12345678-1234-4567-8901-123456789012';
      assert.ok(isValidRequestId(uuidv4));
    });
  });
  
});

