/**
 * Smoke test: Pre-Handoff Service Module Loading
 * 
 * Ensures the preHandoff service can be imported without ESM errors.
 * This prevents regressions like "does not provide an export named X".
 */

describe('Pre-Handoff Service: Module Loading', () => {
  test('should import preHandoff service without errors', async () => {
    // This will throw if there are any ESM import errors
    const preHandoffModule = await import('../services/preHandoff.service.js');
    
    expect(preHandoffModule).toBeDefined();
    expect(preHandoffModule.executePreHandoff).toBeDefined();
    expect(typeof preHandoffModule.executePreHandoff).toBe('function');
  });
});

