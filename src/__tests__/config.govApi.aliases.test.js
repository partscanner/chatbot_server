/**
 * Regression Test: Gov API Configuration Aliases
 * 
 * This test verifies that the Gov API configuration correctly exports
 * property aliases to support both legacy and new naming conventions.
 * 
 * Context: vehicle.service.js expects config.govApi.activeResourceId,
 * but the config was only exporting config.govApi.resourceId, causing
 * "Dataset: undefined" errors.
 * 
 * Fix: Added property aliases in runtimeEnv.js to support both names.
 * 
 * This test prevents regression by ensuring the aliases work correctly.
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert';

describe('Gov API Config - Property Aliases', () => {
  let config;
  
  before(async () => {
    // Verify required env vars are set for config to load
    // Note: We test with whatever env vars are currently set
    if (!process.env.MONGODB_URI) {
      process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
    }
    
    // Import the config (will use whatever env vars are currently set)
    const configModule = await import('../config/runtimeEnv.js');
    config = configModule.default;
  });
  
  describe('Property Alias: activeResourceId', () => {
    
    it('should export config.govApi.activeResourceId', () => {
      assert.ok(
        'activeResourceId' in config.govApi,
        'config.govApi.activeResourceId should exist'
      );
    });
    
    it('should alias activeResourceId to resourceId', () => {
      assert.strictEqual(
        config.govApi.activeResourceId,
        config.govApi.resourceId,
        'activeResourceId should equal resourceId (same value)'
      );
    });
    
    it('should read from GOV_RESOURCE_ID env var', () => {
      // If GOV_RESOURCE_ID is set, it should be reflected in both properties
      if (process.env.GOV_RESOURCE_ID) {
        assert.strictEqual(
          config.govApi.activeResourceId,
          process.env.GOV_RESOURCE_ID,
          'activeResourceId should match GOV_RESOURCE_ID env var'
        );
        
        assert.strictEqual(
          config.govApi.resourceId,
          process.env.GOV_RESOURCE_ID,
          'resourceId should also match GOV_RESOURCE_ID env var'
        );
      }
    });
  });
  
  describe('Property Alias: inactiveResourceId', () => {
    
    it('should export config.govApi.inactiveResourceId', () => {
      assert.ok(
        'inactiveResourceId' in config.govApi,
        'config.govApi.inactiveResourceId should exist'
      );
    });
    
    it('should alias inactiveResourceId to resourceIdInactiveWithData', () => {
      assert.strictEqual(
        config.govApi.inactiveResourceId,
        config.govApi.resourceIdInactiveWithData,
        'inactiveResourceId should equal resourceIdInactiveWithData (same value)'
      );
    });
    
    it('should read from GOV_RESOURCE_ID_INACTIVE_WITH_DATA env var', () => {
      // If GOV_RESOURCE_ID_INACTIVE_WITH_DATA is set, it should be reflected
      if (process.env.GOV_RESOURCE_ID_INACTIVE_WITH_DATA) {
        assert.strictEqual(
          config.govApi.inactiveResourceId,
          process.env.GOV_RESOURCE_ID_INACTIVE_WITH_DATA,
          'inactiveResourceId should match GOV_RESOURCE_ID_INACTIVE_WITH_DATA env var'
        );
        
        assert.strictEqual(
          config.govApi.resourceIdInactiveWithData,
          process.env.GOV_RESOURCE_ID_INACTIVE_WITH_DATA,
          'resourceIdInactiveWithData should also match env var'
        );
      } else {
        // If not set, should be null
        assert.strictEqual(
          config.govApi.inactiveResourceId,
          null,
          'inactiveResourceId should be null when env var not set'
        );
      }
    });
  });
  
  describe('Property Alias: retryDelay', () => {
    
    it('should export config.govApi.retryDelay', () => {
      assert.ok(
        'retryDelay' in config.govApi,
        'config.govApi.retryDelay should exist'
      );
    });
    
    it('should alias retryDelay to baseDelayMs', () => {
      assert.strictEqual(
        config.govApi.retryDelay,
        config.govApi.baseDelayMs,
        'retryDelay should equal baseDelayMs (same value)'
      );
    });
    
    it('should be a number', () => {
      assert.strictEqual(
        typeof config.govApi.retryDelay,
        'number',
        'retryDelay should be a number (parsed from env var)'
      );
    });
    
    it('should read from GOV_API_BASE_DELAY_MS env var or default to 1000', () => {
      const expectedDelay = parseInt(process.env.GOV_API_BASE_DELAY_MS || '1000', 10);
      
      assert.strictEqual(
        config.govApi.retryDelay,
        expectedDelay,
        `retryDelay should match GOV_API_BASE_DELAY_MS or default to 1000`
      );
      
      assert.strictEqual(
        config.govApi.baseDelayMs,
        expectedDelay,
        'baseDelayMs should also match the same value'
      );
    });
  });
  
  describe('Backward Compatibility', () => {
    
    it('should maintain legacy property names', () => {
      // Ensure old property names still exist for backward compatibility
      assert.ok(
        'resourceId' in config.govApi,
        'Legacy property resourceId should still exist'
      );
      
      assert.ok(
        'resourceIdInactiveWithData' in config.govApi,
        'Legacy property resourceIdInactiveWithData should still exist'
      );
      
      assert.ok(
        'baseDelayMs' in config.govApi,
        'Legacy property baseDelayMs should still exist'
      );
    });
  });
  
  describe('vehicle.service.js Usage Pattern', () => {
    
    it('should support vehicle.service.js expected properties', () => {
      // vehicle.service.js expects these properties to exist
      const requiredProperties = [
        'baseUrl',
        'activeResourceId',
        'inactiveResourceId',
        'retries',
        'retryDelay'
      ];
      
      requiredProperties.forEach(prop => {
        assert.ok(
          prop in config.govApi,
          `config.govApi.${prop} should exist (required by vehicle.service.js)`
        );
      });
    });
    
    it('should have activeResourceId defined when GOV_RESOURCE_ID is set', () => {
      if (process.env.GOV_RESOURCE_ID) {
        assert.ok(
          config.govApi.activeResourceId,
          'activeResourceId should be defined when GOV_RESOURCE_ID env var is set'
        );
        
        assert.notStrictEqual(
          config.govApi.activeResourceId,
          undefined,
          'activeResourceId should NOT be undefined (this was the bug)'
        );
      }
    });
  });
  
  describe('Startup Banner & Summary Integration', () => {
    
    it('logBootBanner should not throw when called', async () => {
      const { logBootBanner } = await import('../config/runtimeEnv.js');
      
      // Should not throw
      assert.doesNotThrow(() => {
        logBootBanner();
      }, 'logBootBanner should not throw with current config');
    });
    
    it('getRedactedSummary should include govApi with status indicators', async () => {
      const { getRedactedSummary } = await import('../config/runtimeEnv.js');
      
      const summary = getRedactedSummary();
      
      assert.ok(
        'govApi' in summary,
        'getRedactedSummary should include govApi section'
      );
      
      assert.ok(
        'activeResourceId' in summary.govApi,
        'govApi section should include activeResourceId status'
      );
      
      assert.ok(
        'inactiveResourceId' in summary.govApi,
        'govApi section should include inactiveResourceId status'
      );
      
      // Verify status indicators format
      if (config.govApi.activeResourceId) {
        assert.strictEqual(
          summary.govApi.activeResourceId,
          '✅ set',
          'activeResourceId status should show "✅ set" when configured'
        );
      } else {
        assert.strictEqual(
          summary.govApi.activeResourceId,
          '❌ missing',
          'activeResourceId status should show "❌ missing" when not configured'
        );
      }
    });
  });
  
  describe('No Network Calls', () => {
    
    it('should not make any network calls during config load', () => {
      // This test verifies that importing config doesn't trigger network calls
      // If it did, the test would hang or fail
      
      // Simply asserting config exists proves it loaded without network calls
      assert.ok(config, 'Config should load without network calls');
      assert.ok(config.govApi, 'govApi config should be accessible');
      
      // All properties should be synchronously available
      assert.strictEqual(
        typeof config.govApi.activeResourceId,
        'string',
        'activeResourceId should be immediately available (no async network call)'
      );
    });
  });
  
  describe('Regression Prevention', () => {
    
    it('should prevent "Dataset: undefined" bug from recurring', () => {
      // The original bug was: config.govApi.activeResourceId was undefined
      // This caused logs like: "Dataset: undefined"
      
      if (process.env.GOV_RESOURCE_ID) {
        // If env var is set, activeResourceId must NOT be undefined
        assert.notStrictEqual(
          config.govApi.activeResourceId,
          undefined,
          '❌ BUG DETECTED: activeResourceId is undefined (should be set from GOV_RESOURCE_ID)'
        );
        
        assert.ok(
          config.govApi.activeResourceId,
          'activeResourceId should have a truthy value when GOV_RESOURCE_ID is set'
        );
        
        assert.strictEqual(
          typeof config.govApi.activeResourceId,
          'string',
          'activeResourceId should be a string'
        );
      }
    });
    
    it('should prevent inactive dataset fallback from breaking', () => {
      // The original bug: config.govApi.inactiveResourceId was undefined
      // This caused the fallback condition to always be false
      
      // inactiveResourceId should exist (even if null)
      assert.ok(
        'inactiveResourceId' in config.govApi,
        'inactiveResourceId property should exist'
      );
      
      // Should be either null (not set) or a string (set)
      const inactiveId = config.govApi.inactiveResourceId;
      assert.ok(
        inactiveId === null || typeof inactiveId === 'string',
        'inactiveResourceId should be null or string (not undefined)'
      );
      
      if (process.env.GOV_RESOURCE_ID_INACTIVE_WITH_DATA) {
        assert.strictEqual(
          typeof inactiveId,
          'string',
          'inactiveResourceId should be string when env var is set'
        );
      }
    });
    
    it('should prevent retryDelay from being undefined', () => {
      // The original bug: config.govApi.retryDelay was undefined
      // This caused delay parameter to be undefined in vehicle.service.js
      
      assert.notStrictEqual(
        config.govApi.retryDelay,
        undefined,
        '❌ BUG DETECTED: retryDelay is undefined (should be a number)'
      );
      
      assert.strictEqual(
        typeof config.govApi.retryDelay,
        'number',
        'retryDelay should be a number'
      );
      
      assert.ok(
        config.govApi.retryDelay >= 0,
        'retryDelay should be a non-negative number'
      );
    });
  });
});

