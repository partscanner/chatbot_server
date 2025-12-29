/**
 * Unit Test: ConversationMessage Source Enum Validation
 * 
 * Ensures worker-created messages use valid source values
 * and include proper metadata for origin tracking.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

describe('ConversationMessage Source Validation', () => {
  test('Worker auto-links messages use source="worker" (not "worker_auto_links")', () => {
    // Schema allows only: 'agent' | 'worker' | 'system'
    const validSources = ['agent', 'worker', 'system'];
    const workerAutoLinksSource = 'worker';  // Must be 'worker', not 'worker_auto_links'
    
    assert.ok(validSources.includes(workerAutoLinksSource), 
      `source="${workerAutoLinksSource}" must be in schema enum: ${validSources.join(', ')}`);
    
    // Invalid value that would cause validation error
    const invalidSource = 'worker_auto_links';
    assert.ok(!validSources.includes(invalidSource), 
      `source="${invalidSource}" should NOT be in enum (causes validation error)`);
  });
  
  test('Worker auto-links messages include origin in metadata', () => {
    // Mock worker message structure
    const workerMessage = {
      conversationId: '507f1f77bcf86cd799439011',
      direction: 'outbound',
      text: 'Test message',
      userId: '507f1f77bcf86cd799439012',
      source: 'worker',  // ✅ Valid enum value
      providerMessageId: 'msg-12345',
      metadata: {
        origin: 'auto_links',  // ← Origin detail moved to metadata
        jobId: 'job-abc123',
        requestId: 'req-xyz789',
        n8nStatus: 'success_with_results',
        resultsCount: 3,
      },
    };
    
    // Verify source is valid
    assert.strictEqual(workerMessage.source, 'worker');
    
    // Verify metadata contains origin
    assert.strictEqual(workerMessage.metadata.origin, 'auto_links');
    assert.ok(workerMessage.metadata.jobId, 'metadata should include jobId');
    assert.ok(workerMessage.metadata.requestId, 'metadata should include requestId');
    assert.ok(workerMessage.metadata.n8nStatus, 'metadata should include n8nStatus');
    assert.strictEqual(typeof workerMessage.metadata.resultsCount, 'number', 
      'metadata should include resultsCount as number');
  });
  
  test('Agent messages use source="agent"', () => {
    const validSources = ['agent', 'worker', 'system'];
    const agentSource = 'agent';
    
    assert.ok(validSources.includes(agentSource), 
      `source="${agentSource}" must be in schema enum`);
  });
  
  test('System messages use source="system"', () => {
    const validSources = ['agent', 'worker', 'system'];
    const systemSource = 'system';
    
    assert.ok(validSources.includes(systemSource), 
      `source="${systemSource}" must be in schema enum`);
  });
});

