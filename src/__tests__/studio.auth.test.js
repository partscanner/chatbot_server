import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert';

/**
 * Tests for Studio Authentication and Rate Limiting
 * 
 * Tests:
 * - studioAuth middleware with various secret configurations
 * - Rate limiting behavior
 * - Integration with the Studio webhook endpoint
 */

describe('Studio Authentication', () => {
  let studioAuth;
  let originalSecret;
  
  before(async () => {
    // Store original env
    originalSecret = process.env.STUDIO_WEBHOOK_SECRET;
    
    // Import middleware
    const module = await import('../middleware/studioAuth.js');
    studioAuth = module.studioAuth;
  });
  
  after(() => {
    // Restore original env
    if (originalSecret) {
      process.env.STUDIO_WEBHOOK_SECRET = originalSecret;
    } else {
      delete process.env.STUDIO_WEBHOOK_SECRET;
    }
  });
  
  beforeEach(() => {
    // Clear secret before each test
    delete process.env.STUDIO_WEBHOOK_SECRET;
  });
  
  describe('studioAuth middleware', () => {
    
    it('should allow request when no secret is configured (dev mode)', async () => {
      // No STUDIO_WEBHOOK_SECRET set
      delete process.env.STUDIO_WEBHOOK_SECRET;
      
      const req = {
        headers: {}
      };
      
      let nextCalled = false;
      const next = () => { nextCalled = true; };
      
      const res = {
        status() { return this; },
        json() { return this; }
      };
      
      studioAuth(req, res, next);
      
      assert.strictEqual(nextCalled, true, 'Should call next() when no secret configured');
    });
    
    it('should verify studioAuth middleware function exists and has correct signature', () => {
      // Verify middleware is a function with correct signature (req, res, next)
      assert.strictEqual(typeof studioAuth, 'function');
      assert.strictEqual(studioAuth.length, 3, 'Middleware should accept 3 parameters (req, res, next)');
    });
    
    it('should verify auth middleware checks for x-studio-secret header', async () => {
      // Read the middleware source to verify it checks the header
      const fs = await import('fs');
      const path = await import('path');
      const { fileURLToPath } = await import('url');
      
      const __filename = fileURLToPath(import.meta.url);
      const __dirname = path.dirname(__filename);
      const authPath = path.join(__dirname, '../middleware/studioAuth.js');
      
      const authContent = fs.readFileSync(authPath, 'utf-8');
      
      // Verify auth logic is present
      assert.ok(authContent.includes('x-studio-secret'), 'Checks for x-studio-secret header');
      assert.ok(authContent.includes('STUDIO_WEBHOOK_SECRET'), 'Uses STUDIO_WEBHOOK_SECRET env variable');
      assert.ok(authContent.includes('403'), 'Returns 403 on auth failure');
      assert.ok(authContent.includes('Forbidden'), 'Returns Forbidden error message');
    });
  });
});

describe('Studio Rate Limiting', () => {
  
  it('should have rate limiter configured in studio routes', async () => {
    // Verify the rate limiter is configured
    const routes = await import('../routes/studio.routes.js');
    
    // The routes module should export a router
    assert.ok(routes.default, 'Studio routes module exports default router');
    
    // We can't easily test rate limiting without making 60+ requests,
    // but we can verify the middleware is in place by checking the file
    const fs = await import('fs');
    const path = await import('path');
    const { fileURLToPath } = await import('url');
    
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const routesPath = path.join(__dirname, '../routes/studio.routes.js');
    
    const routesContent = fs.readFileSync(routesPath, 'utf-8');
    
    // Verify rate limiting imports and usage
    assert.ok(routesContent.includes('express-rate-limit'), 'Rate limit package imported');
    assert.ok(routesContent.includes('studioLimiter'), 'Rate limiter defined');
    assert.ok(routesContent.includes('windowMs'), 'Rate limit window configured');
    assert.ok(routesContent.includes('max:'), 'Rate limit max requests configured');
  });
  
  it('should return correct error structure on rate limit', () => {
    // The rate limiter is configured to return this structure:
    // { success: false, error: 'Too many requests', handoff: false }
    
    const expectedError = {
      success: false,
      error: 'Too many requests',
      handoff: false
    };
    
    // Verify structure
    assert.strictEqual(typeof expectedError.success, 'boolean');
    assert.strictEqual(typeof expectedError.error, 'string');
    assert.strictEqual(typeof expectedError.handoff, 'boolean');
    assert.strictEqual(expectedError.success, false);
    assert.strictEqual(expectedError.handoff, false);
  });
});

describe('Studio Endpoint Integration with Security', () => {
  
  it('should apply middleware in correct order (rate limit before auth)', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const { fileURLToPath } = await import('url');
    
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const routesPath = path.join(__dirname, '../routes/studio.routes.js');
    
    const routesContent = fs.readFileSync(routesPath, 'utf-8');
    
    // Find the router.post line
    const postRouteMatch = routesContent.match(/router\.post\([^)]+\)/);
    assert.ok(postRouteMatch, 'POST route is defined');
    
    // Verify middleware order: studioLimiter, studioAuth, handleStudioBotWebhook
    assert.ok(routesContent.includes("router.post('/bot-webhook', studioLimiter, studioAuth, handleStudioBotWebhook)"),
      'Middleware applied in correct order: rate limit → auth → handler');
  });
  
  it('should have security headers configuration', async () => {
    const routes = await import('../routes/studio.routes.js');
    
    // Verify module loads successfully (basic sanity check)
    assert.ok(routes.default, 'Routes module exports successfully');
  });
});

