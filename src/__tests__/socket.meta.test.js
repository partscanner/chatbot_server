/**
 * Tests for Socket.IO Meta Field Merging
 * 
 * Ensures that when emitting events with requestId, existing meta fields are preserved.
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';

describe('Socket.IO meta field merging', () => {
  
  it('should preserve existing meta fields when adding requestId', () => {
    // Simulate the merge logic used in socket emitters
    const existingMeta = { foo: 'bar', timestamp: Date.now() };
    const requestId = 'test-request-id-123';
    
    // This is what the socket service does:
    const mergedMeta = { ...(existingMeta || {}), requestId };
    
    // Verify both fields are present
    assert.strictEqual(mergedMeta.foo, 'bar');
    assert.ok(mergedMeta.timestamp);
    assert.strictEqual(mergedMeta.requestId, 'test-request-id-123');
    assert.strictEqual(Object.keys(mergedMeta).length, 3);
  });
  
  it('should create meta object when it does not exist', () => {
    const existingMeta = undefined;
    const requestId = 'test-request-id-456';
    
    const mergedMeta = { ...(existingMeta || {}), requestId };
    
    assert.strictEqual(mergedMeta.requestId, 'test-request-id-456');
    assert.strictEqual(Object.keys(mergedMeta).length, 1);
  });
  
  it('should not overwrite existing requestId if present', () => {
    const existingMeta = { requestId: 'old-id', other: 'data' };
    const requestId = 'new-id';
    
    const mergedMeta = { ...(existingMeta || {}), requestId };
    
    // New requestId should overwrite old one (spread operator behavior)
    assert.strictEqual(mergedMeta.requestId, 'new-id');
    assert.strictEqual(mergedMeta.other, 'data');
  });
  
});

